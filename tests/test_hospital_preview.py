"""Regression tests for the staged hospital preview (compare, peers, scorecard and systems pages)."""
from pathlib import Path
import hashlib
import re
import tempfile
import unittest
from unittest.mock import patch

from census_explorer import hospital_preview as hp
from census_explorer.atlas_pages import linked_pages, renamed

PAGES = ['hospital-compare.html', 'hospital-peers.html', 'hospital-scorecard.html', 'hospital-systems.html']


def pinned_available():
    try:
        hp.git(hp.ROOT, 'cat-file', '-e', hp.PAGES+'^{commit}')
        return True
    except Exception:
        return False


class References(unittest.TestCase):
    def test_missing_asset_is_reported(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root/'hospitals').mkdir()
            (root/'hospitals/index.html').write_text('<a href="../">Census home</a><script src="home.js"></script>')
            (root/'hospitals/home.js').write_text('')
            (root/'hospital-compare.html').write_text(
                '<link href="hospital-compare.css"><script src="hospital-compare.js"></script>'
                '<a href="hospitals/">x</a><a href="./">home</a><a href="https://example.org/">ext</a>'
                '<a href="${legacy(\'x\')}">t</a>')
            (root/'hospital-compare.css').write_text('')
            self.assertEqual(hp.missing_references(root), [('hospital-compare.html', 'hospital-compare.js')])
            (root/'hospital-compare.js').write_text('')
            self.assertEqual(hp.missing_references(root), [])


class LinkedPages(unittest.TestCase):
    def test_pages_already_on_the_live_site_come_out_the_same(self):
        meta = '<meta name="comparison-digest" content="'+'a'*64+'">'
        script = '<script defer src="hospital-data.js"></script>'
        with tempfile.TemporaryDirectory() as tmp:
            site = Path(tmp)
            for name in ('hospital-compare', 'hospital-scorecard', 'hospital-systems'):
                head = meta if name == 'hospital-compare' else ''
                (site/(name+'.html')).write_text(head+'<title>x</title>'+script)
            first = linked_pages(hp.ROOT/'web', site)
            self.assertEqual(first['hospital-systems.html'],
                             meta+'<title>x</title><script defer src="intelligence/links.js"></script>'+script)
            for name, text in first.items():
                (site/name).write_text(text, encoding='utf8')
            self.assertEqual(linked_pages(hp.ROOT/'web', site), first)


class SiteName(unittest.TestCase):
    def test_earlier_name_is_replaced_once(self):
        old = ('<title>New York Hospital Atlas</title><h1>New York <br>Hospital Atlas</h1><a href="atlas.html">'
               'Hospital Atlas home</a><p>Every New York hospital</p>')
        new = ('<title>Inside New York Hospitals</title><h1>Inside New York <br>Hospitals</h1><a href="atlas.html">'
               'Inside New York Hospitals home</a><p>Every New York hospital</p>')
        self.assertEqual(renamed(old), new)
        self.assertEqual(renamed(new), new)

    def test_no_source_page_shows_the_earlier_name(self):
        for path in hp.git(hp.ROOT, 'ls-files', '-z', '--', 'web', 'intelligence', 'models').decode().split('\0'):
            if path:
                text = re.sub(r'(?m)^\s*//.*$', '', (hp.ROOT/path).read_text('utf8'))
                self.assertIsNone(re.search(r'\bAtlas\b|hospital atlas', text), path)


class ModelAssets(unittest.TestCase):
    def test_model_lab_stamps_match_the_files(self):
        # Model Lab stamps are the first eight digits of the Git blob ID. An old one serves a cached script.
        html = (hp.ROOT/'models/index.html').read_text('utf8')
        for name in ('app.js', 'style.css'):
            raw = (hp.ROOT/'models'/name).read_bytes().replace(b'\r\n', b'\n')
            self.assertIn(name+'?v='+hashlib.sha1(b'blob %d\0' % len(raw)+raw).hexdigest()[:8], html)


class BuildTime(unittest.TestCase):
    def test_directory_build_time_is_utc(self):
        # A merge made on GitHub carries the author's own offset.
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp)
            for name in ('data/hospitals/registry.json', 'data/geography/county.json'):
                (dest/name).parent.mkdir(parents=True, exist_ok=True)
                (dest/name).write_text('{}')
            with patch.object(hp, 'git', return_value=b'abc 2026-12-25T17:18:37-05:00\n'), \
                    patch.object(hp.state_update, 'update', return_value=({}, {})) as update:
                hp.update_directory(dest, 'download')
        self.assertEqual(update.call_args.args[-2:], ('abc', '2026-12-25T22:18:37+00:00'))


@unittest.skipUnless(pinned_available(), 'Needs the pinned Pages commit from a normal clone')
class PinnedPreview(unittest.TestCase):
    def test_every_page_asset_is_staged(self):
        # Before the fix the four pages loaded nine root scripts and styles that were never copied.
        public = set(hp.PUBLIC)
        for page in PAGES:
            html = hp.git(hp.ROOT, 'show', hp.PAGES+':'+page).decode('utf8')
            for target in re.findall(r'(?:src|href)="([^"#:]+)"', html):
                if target in hp.OMITTED or target.endswith('/') or target.endswith('.html'):
                    continue
                self.assertIn(target, public, page)

    def test_staged_preview_matches_published_bytes(self):
        with tempfile.TemporaryDirectory(dir=hp.ROOT/'artifacts' if (hp.ROOT/'artifacts').is_dir() else None) as tmp:
            out = Path(tmp)/'stage'
            hp.stage(hp.ROOT, out)
            self.assertEqual(hp.missing_references(out), [])
            for path in out.rglob('*'):
                if path.suffix in {'.html', '.js'}:
                    self.assertNotIn(b'hospital atlas', path.read_bytes().lower(), path.name)
            # These pages run workbench code. Their HTML only gains one script tag, and the systems page a digest.
            rebuilt = [f'hospital-{page}.{kind}' for page in ('compare', 'scorecard', 'systems') for kind in ('html', 'js')]
            for name in PAGES+hp.LEGACY+['hospitals/index.html', 'hospitals.js']:
                published = renamed(hp.git(hp.ROOT, 'show', hp.PAGES+':'+name).decode()).encode()
                staged = (out/name).read_bytes()
                if name not in rebuilt:
                    self.assertEqual(staged, published, name)
                elif name.endswith('.js'):
                    self.assertEqual(staged, (hp.ROOT/'web'/name).read_bytes().replace(b'\r\n', b'\n'), name)
                else:
                    tag = b'<script defer src="intelligence/links.js"></script>'
                    self.assertEqual(staged.count(tag), 1, name)
                    if name == 'hospital-systems.html':
                        digest = b'<meta name="comparison-digest" content="' + hashlib.sha256(
                            (out/'data/hospitals/compare/index.json').read_bytes()).hexdigest().encode() + b'">'
                        self.assertEqual(staged.count(digest), 1, name)
                        staged = staged.replace(digest, b'')
                    self.assertEqual(staged.replace(tag, b''), published.replace(b'\r\n', b'\n'), name)
