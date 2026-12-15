"""Stage the hospital site from the repository without publishing or reading private data."""
import argparse
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
PAGES = 'f14778b0fc83c0294f7f52538ded038a501c2909'
PUBLIC = ['atlas.html', 'data/hospitals', 'data/geography/county.json',
          'hospital-compare.html', 'hospital-systems.html', 'hospital-peers.html',
          'hospital-scorecard.html', 'hospitals']


def git(repo, *args):
    return subprocess.check_output(['git', '-C', str(repo), '-c', 'core.autocrlf=false', *args],
                                   env={**os.environ, 'GIT_NO_LAZY_FETCH':'1'})


def stage(repo, out, fetch=False):
    if out.exists():
        raise FileExistsError(f'Choose a new destination, {out} already exists')
    if fetch:
        git(repo, 'fetch', '--no-tags', '--depth=1', 'origin', PAGES)
    try:
        git(repo, 'cat-file', '-e', PAGES+'^{commit}')
    except subprocess.CalledProcessError:
        raise SystemExit('Missing reviewed Pages commit. Run again with --fetch.') from None
    out.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=out.parent) as tmp:
        archive = Path(tmp)/'pages.zip'
        dest = Path(tmp)/'public'
        git(repo, 'archive', '--format=zip', '--output='+str(archive), PAGES, '--', *PUBLIC)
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
        for name in ('atlas.html','models/index.html','intelligence/index.html',
                     'intelligence/ledger.html','intelligence/five-year.html'):
            if not (dest/name).is_file():
                raise ValueError('Missing '+name)
        subprocess.run(['node', str(ROOT/'tests/verify_financial.cjs'), str(dest), str(dest)],
                       check=True, cwd=dest)
        dest.rename(out)
    print('Staged', out, 'from', PAGES)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--pages-repo',type=Path,default=ROOT)
    parser.add_argument('--out',type=Path,default=ROOT/'artifacts/hospital-preview')
    parser.add_argument('--fetch',action='store_true',help='Explicitly fetch pinned public commit from origin')
    opts = parser.parse_args()
    stage(opts.pages_repo.resolve(),opts.out.resolve(),opts.fetch)
