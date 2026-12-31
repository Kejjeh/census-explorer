"""Stage the hospital site from the repository without publishing or reading private data."""
import argparse
from datetime import datetime, timezone
import json
import os
import re
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from . import state_update
from .atlas_pages import dashboard, hfis, linked_pages, records, records_block, renamed

ROOT = Path(__file__).resolve().parents[1]
PAGES = 'f14778b0fc83c0294f7f52538ded038a501c2909'
# The four comparison pages load shared scripts and styles from the site root.
LEGACY = ['hospital-compare.css', 'hospital-compare.js', 'hospital-data.js', 'hospital-peers.css',
          'hospital-peers.js', 'hospital-scorecard.js', 'hospital-systems.css', 'hospital-systems.js',
          'hospital-visuals.js']
PUBLIC = ['atlas.html', 'data/hospitals', 'data/geography/county.json',
          'hospital-compare.html', 'hospital-systems.html', 'hospital-peers.html',
          'hospital-scorecard.html', 'hospitals', 'hospitals.js', *LEGACY]
# Published files with no source here that show the site's name. Line endings stay as published.
NAMED = ['hospital-peers.html', 'hospitals/index.html', 'hospitals.js']
# Links to the Census Explorer home are expected to be absent from this hospital-only preview.
OMITTED = {'', './', '../', 'index.html', '../index.html'}
REFERENCE = re.compile(r'(?:src|href)="([^"]+)"')


def missing_references(dest):
    """Local src/href targets in staged HTML that do not exist, as (page, target) pairs."""
    missing = []
    for page in sorted(dest.rglob('*.html')):
        for target in REFERENCE.findall(page.read_text('utf8')):
            target = target.split('#')[0].split('?')[0]
            if (target in OMITTED or '${' in target or "'+" in target or ':' in target
                    or target.startswith(('/', '//'))):
                continue
            resolved = (page.parent/target).resolve()
            if target.endswith('/'):
                resolved = resolved/'index.html'
            if not resolved.is_relative_to(dest.resolve()) or not resolved.exists():
                missing.append((str(page.relative_to(dest)), target))
    return missing


def git(repo, *args):
    return subprocess.check_output(['git', '-C', str(repo), '-c', 'core.autocrlf=false', *args],
                                   env={**os.environ, 'GIT_NO_LAZY_FETCH':'1'})


def update_directory(dest, state):
    """Put the pinned state download into the staged registry and certification files."""
    folder = dest/'data/hospitals'
    code, day = git(ROOT, 'show', '-s', '--format=%H %cI', 'HEAD').decode().split()
    day = datetime.fromisoformat(day).astimezone(timezone.utc).isoformat()
    files = state_update.update(json.loads((folder/'registry.json').read_bytes()),
                                json.loads((dest/'data/geography/county.json').read_bytes()), state, code, day)
    for name, content in zip(('registry.json', 'certification.json'), files):
        (folder/name).write_bytes(json.dumps(content, separators=(',', ':')).encode())


def stage(repo, out, fetch=False, state=None, pages=PAGES):
    if out.exists():
        raise FileExistsError(f'Choose a new destination, {out} already exists')
    if fetch:
        git(repo, 'fetch', '--no-tags', '--depth=1', 'origin', pages)
    try:
        git(repo, 'cat-file', '-e', pages+'^{commit}')
    except subprocess.CalledProcessError:
        raise SystemExit('Missing reviewed Pages commit. Run again with --fetch.') from None
    out.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=out.parent) as tmp:
        archive = Path(tmp)/'pages.zip'
        dest = Path(tmp)/'public'
        git(repo, 'archive', '--format=zip', '--output='+str(archive), pages, '--', *PUBLIC)
        with ZipFile(archive) as z:
            z.extractall(dest)
        # Explicitly copy tracked browser assets only, taking current worktree edits.
        paths = git(ROOT, 'ls-files', '-z', '--', 'models', 'intelligence')
        for name in paths.decode().split('\0'):
            if not name:
                continue
            source = ROOT/name
            if (source.suffix not in {'.js','.css','.json','.html'} or source.is_symlink()
                    or not source.resolve().is_relative_to(ROOT)):
                raise ValueError('Unexpected browser asset '+name)
            target = dest/name
            target.parent.mkdir(exist_ok=True, parents=True)
            target.write_bytes(source.read_bytes().replace(b'\r\n', b'\n'))
        if state:
            update_directory(dest, state)
        # Published records, current Atlas code. The records block must stay byte-identical,
        # because the Intelligence app pins its hash.
        atlas = dest/'atlas.html'
        published = atlas.read_text('utf8')
        seed = records(published)
        page = dashboard(ROOT/'web', seed, hfis(dest/'data/hospitals', seed))
        if records_block(page) != records_block(published):
            raise ValueError('Atlas records changed while staging')
        atlas.write_bytes(page.encode())
        for name, text in linked_pages(ROOT/'web', dest).items():
            (dest/name).write_bytes(text.replace('\r\n', '\n').encode())
        for name in NAMED:
            (dest/name).write_bytes(renamed((dest/name).read_bytes().decode()).encode())
        for name in ('atlas.html','models/index.html','intelligence/index.html',
                     'intelligence/ledger.html','intelligence/five-year.html'):
            if not (dest/name).is_file():
                raise ValueError('Missing '+name)
        gaps = missing_references(dest)
        if gaps:
            raise ValueError('Staged pages reference missing files: '+', '.join(f'{a} -> {b}' for a, b in gaps[:10]))
        subprocess.run(['node', str(ROOT/'tests/verify_financial.cjs'), str(dest), str(dest)],
                       check=True, cwd=dest)
        dest.rename(out)
    print('Staged', out, 'from', pages)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--pages-repo',type=Path,default=ROOT)
    parser.add_argument('--out',type=Path,default=ROOT/'artifacts/hospital-preview')
    parser.add_argument('--fetch',action='store_true',help='Explicitly fetch pinned public commit from origin')
    parser.add_argument('--state',type=Path,help='State download pinned in config/state_retrieval.json')
    opts = parser.parse_args()
    stage(opts.pages_repo.resolve(),opts.out.resolve(),opts.fetch,opts.state)
