"""Offline companion to tests.verify_platform. Rebuild financial summaries privately."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]


def audit(site, base, icr, peers, review, output):
    node = shutil.which('node')
    if not node or not __debug__:
        raise RuntimeError('Use Node 24 and enable Python assertions.')
    sources = [p.resolve(strict=True) for p in [site, base, icr, peers, review]]
    site, base, icr, peers, review = sources
    if output.exists() or output.is_symlink():
        raise FileExistsError('Use a new private audit directory')
    out = output.resolve()
    if any(out.is_relative_to(path) for path in [ROOT, *sources]):
        raise ValueError('Keep audit outputs outside repository and source trees')
    verified = json.loads((base / 'verified.json').read_bytes())
    if verified['release'] != 'hospitals-20261212T234725+0000':
        raise ValueError('Review the updated Atlas release before rebuilding')
    current = {p.name for p in (ROOT / 'intelligence').iterdir()
               if p.suffix in {'.html', '.css', '.js', '.json'}}
    if current != verified['ui'].keys():
        raise ValueError('Re-run base verification for the complete Intelligence directory')
    for name, digest in verified['ui'].items():
        path = ROOT / 'intelligence' / name
        if path.parent != ROOT / 'intelligence' or hashlib.sha256(path.read_bytes()).hexdigest() != digest:
            raise ValueError('Re-run base verification for the present assets')
    out.mkdir(parents=True)
    lake = base / 'warehouse/atlas.duckdb'
    overlay = base / 'overlay'
    env = {k: v for k, v in os.environ.items() if not k.startswith('ATLAS_')}
    env.update(ATLAS_BASE_RELEASE=str(site), ATLAS_OVERLAY=str(overlay),
               ATLAS_ACCOUNTS_REPORTS=str(icr / '2024-reports.zip'), ATLAS_ANNUAL_ICR=str(icr),
               ATLAS_UNROUNDED_PANEL=str(out / 'unrounded.json'))
    ran, artifacts = [], {}
    py = [sys.executable, '-B', '-m']

    def step(name, *cmd):
        print('Checking', name, flush=True)
        with (out / (name+'.log')).open('xb') as stream:
            subprocess.run(cmd, cwd=ROOT, env=env, stdout=stream, stderr=subprocess.STDOUT, check=True)
        ran.append(name)

    def build(key, module, *args):
        path = out / (key+'.json')
        step(key, *py, 'census_explorer.'+module, lake, *args, path)
        got = path.read_bytes()
        expected = (ROOT / 'intelligence' / path.name).read_bytes().replace(b'\r\n', b'\n')
        if got != expected:
            raise ValueError(key+' output has changed. Review before release.')
        artifacts[key] = hashlib.sha256(got).hexdigest()

    payers = out / 'unrounded.json'
    build('accounts', 'accounts', icr)
    build('history', 'annual_accounts', icr)
    build('funding', 'funding', icr)
    step('support', *py, 'tests.check_support', icr)
    build('benchmarks', 'price_benchmark', peers, icr)
    step('payment_check', *py, 'tests.verify_prices', out/'benchmarks.json', peers, icr, review)
    build('contracts', 'contracts', peers, icr)
    step('contract_check', *py, 'tests.verify_contracts', peers, icr)
    step('payer_inputs', *py, 'census_explorer.payer_revenue', lake, icr, payers)
    build('evidence', 'evidence', payers)
    build('quality', 'payer_quality', icr, out / 'history.json')
    step('operating', *py, 'tests.verify_operating', payers)
    step('unit', *py, 'unittest', 'tests.test_access_context', 'tests.test_accounts',
         'tests.test_funding', 'tests.test_price_benchmark', 'tests.test_evidence',
         'tests.test_annual_accounts', 'tests.test_contracts', 'tests.test_payer_quality')
    step('views', node, 'tests/verify_financial.cjs', site, overlay)
    step('prices', node, '--test', 'tests/verify_benchmarks.cjs')
    step('ledgers', node, 'tests/verify_funding.cjs')
    step('markets', node, 'tests/js/hospital-intel-market-expansion.test.js',
         '--verify-release', site, overlay)
    with (out/'financial.json').open('x') as f:
        json.dump(dict(verified=datetime.now(timezone.utc).isoformat(), steps=ran,
                       summaries=artifacts, release=verified['release'],
                       exclusions=['Prior NYC extraction used', 'Census DAT retrieval separate']),
                  f, indent=2)
    print('Financial rebuild verified against the selected release. No publication.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('site', 'base', 'icr', 'peers', 'review', 'output'):
        parser.add_argument('--'+name, type=Path, required=True)
    audit(**vars(parser.parse_args()))
