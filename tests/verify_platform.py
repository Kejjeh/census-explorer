"""Rebuild and verify one private release, without network, downloads or publishing."""
import argparse
from datetime import datetime, timezone
import hashlib
from importlib.metadata import version
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def verify(site, hcris, out, inputs=None, pins=None):
    if (inputs is None) != (pins is None):
        raise ValueError('Provide both the annual input directory and the reviewed pins')
    if out.exists() or out.is_symlink():
        raise FileExistsError('Use a new private audit directory')
    site, hcris, out = site.resolve(strict=True), hcris.resolve(strict=True), out.resolve()
    extra = ['--hcris', hcris]
    if inputs is not None:
        inputs, pins = inputs.resolve(strict=True), pins.resolve(strict=True)
        if '2024' in json.loads(pins.read_bytes()):
            if sha(inputs / 'CostReport_2024_Final.csv') != sha(hcris):
                raise ValueError('CMS history and Atlas reference different FY2024 inputs')
            extra = []
        extra.extend(['--inputs', inputs, '--pins', pins])
    if any(out.is_relative_to(d) for d in (site, ROOT, inputs) if d is not None):
        raise ValueError('Write audit products outside source and release directories')
    node = shutil.which('node') or shutil.which('nodejs')
    if node is None:
        raise RuntimeError('Install Node 24 before running the release audit')
    packages = {k: version(k) for k in ('duckdb', 'numpy', 'scipy', 'pyarrow')}
    for line in (ROOT / 'requirements-analytics.txt').read_text().splitlines():
        if line.strip() and not line.startswith('#'):
            name, expected = line.split('==')
            if packages.get(name) != expected:
                raise RuntimeError(f'Install the pinned version of {name}')
    env = {k: v for k, v in os.environ.items() if not k.startswith('ATLAS_')}
    env.update(PYTHONUTF8='1', PYTHONDONTWRITEBYTECODE='1')
    out.mkdir(parents=True, exist_ok=False)
    runs = []

    def step(name, *cmd):
        print('Checking', name, flush=True)
        log = out / (name + '.log')
        with log.open('xb') as stream:
            result = subprocess.run(cmd, cwd=ROOT, stdout=stream, stderr=subprocess.STDOUT, env=env)
        if result.returncode:
            raise RuntimeError(f'{name} failed, see {log}')
        runs.append({'step': name, 'log_sha256': sha(log)})

    py = (sys.executable, '-B', '-m')
    cms, lake, overlay = out / 'cms', out / 'warehouse', out / 'overlay'
    dashboard, report = out / 'standalone.html', out / 'metrics.json'
    step('unit', *py, 'unittest', 'tests.test_cms_acquire', 'tests.test_cms_history',
         'tests.test_warehouse', 'tests.test_atlas', 'tests.test_intelligence', 'tests.test_commercial_mix',
         'tests.test_payer_revenue')
    step('cms', *py, 'census_explorer.cms_history', *extra, '--out', cms)
    step('warehouse', *py, 'census_explorer.warehouse', '--site', site, '--cms-history', cms, '--out', lake)
    step('commercial', *py, 'census_explorer.commercial_mix', lake / 'atlas.duckdb')
    step('standalone', *py, 'census_explorer.atlas', '--site', site, '--hcris', hcris, '--out', dashboard)
    step('pages', *py, 'census_explorer.atlas_pages', '--site', site, '--hcris', hcris, '--out', overlay)
    env.update(ATLAS_BASE_RELEASE=str(site), ATLAS_OVERLAY=str(overlay),
               ATLAS_SCENARIO_SITE=str(site), ATLAS_SCENARIO_OVERLAY=str(overlay))
    step('browser', node, '--test', *sorted((ROOT / 'tests/js').glob('hospital*.test.js')))
    step('payer_ui', node, 'tests/verify_payer_ui.cjs', site, overlay)
    step('profiles', node, 'tests/atlas_intelligence.cjs', site, overlay, report)
    step('independent', *py, 'tests.verify_intelligence', lake, report)
    step('models', node, 'tests/atlas_models.cjs', site)
    step('overlay', node, 'tests/atlas_pages.cjs', site, overlay)
    step('release', node, 'tests/atlas_release.cjs', dashboard, site)
    manifest = json.loads((lake / 'manifest.json').read_bytes())
    record = dict(verified_utc=datetime.now(timezone.utc).isoformat(), release=manifest['release'],
                  python=sys.version.split()[0], packages=packages, steps=runs,
                  node=subprocess.check_output([node, '--version'], text=True).strip(),
                  cms_editions=sorted(json.loads((cms / 'manifest.json').read_bytes())['sources']),
                  checks=manifest['checks'], metrics_sha256=sha(report),
                  warehouse_manifest_sha256=sha(lake / 'manifest.json'),
                  cms_manifest_sha256=sha(cms / 'manifest.json'),
                  ui={p.name: sha(p) for p in sorted((ROOT / 'intelligence').iterdir())
                      if p.suffix in {'.html', '.css', '.js', '.json'}})
    with (out / 'verified.json').open('x', encoding='utf8') as stream:
        json.dump(record, stream, indent=2, sort_keys=True)
    print('Offline checks passed. Inspect verified.json and the logs. No publication performed.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    for flag in ('site', 'hcris', 'out', 'inputs', 'pins'):
        parser.add_argument('--' + flag, type=Path, required=flag in ('site', 'hcris', 'out'))
    verify(**vars(parser.parse_args()))
