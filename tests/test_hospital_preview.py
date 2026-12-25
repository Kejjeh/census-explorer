"""Regression tests for the staged hospital preview (compare, peers, scorecard and systems pages)."""
from pathlib import Path
import hashlib
import re
import tempfile
import unittest

from census_explorer import hospital_preview as hp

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
            # These pages run workbench code. Their HTML only gains one script tag, and the systems page a digest.
            rebuilt = [f'hospital-{page}.{kind}' for page in ('compare', 'scorecard', 'systems') for kind in ('html', 'js')]
            for name in PAGES+hp.LEGACY:
                published = hp.git(hp.ROOT, 'show', hp.PAGES+':'+name)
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
