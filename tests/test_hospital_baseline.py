import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from census_explorer import hospital_baseline as baseline
from census_explorer import hospital_preview as preview

NODE = shutil.which('node') or shutil.which('nodejs')
RELEASE_MARKER = 'process.env.ATLAS_'


def tree_entry(path, content):
    prefix = f"blob {len(content)}\0".encode()
    oid = hashlib.sha1(prefix + content).hexdigest()
    return f"100644 blob {oid}\t{path}\0".encode()


class BaselineTests(unittest.TestCase):
    def test_full_inventory_includes_undigested_files(self):
        with TemporaryDirectory() as directory:
            site = Path(directory)
            (site / "data").mkdir()
            manifest = b'{"files":{}}'
            (site / "data/digests.json").write_bytes(manifest)
            page = site / "a page.html"
            page.write_bytes(b"abc")
            tree = tree_entry("a page.html", b"abc") + tree_entry("data/digests.json", manifest)
            with patch.object(baseline, "git", return_value=tree):
                baseline.verify_tree(site, "fixture")
                page.write_bytes(b"abd")
                with self.assertRaisesRegex(ValueError, "Wrong Git blob"):
                    baseline.verify_tree(site, "fixture")
                page.unlink()
                with self.assertRaisesRegex(ValueError, "inventory"):
                    baseline.verify_tree(site, "fixture")
                page.write_bytes(b"abc")
                (site / "extra").touch()
                with self.assertRaisesRegex(ValueError, "inventory"):
                    baseline.verify_tree(site, "fixture")

    def test_sha256_is_checked_even_when_git_agrees(self):
        with TemporaryDirectory() as directory:
            site = Path(directory)
            (site / "data").mkdir()
            manifest = b'{"files":{"index.html":"wrong"}}'
            (site / "data/digests.json").write_bytes(manifest)
            (site / "index.html").write_bytes(b"abc")
            tree = tree_entry("index.html", b"abc") + tree_entry("data/digests.json", manifest)
            with patch.object(baseline, "git", return_value=tree):
                with self.assertRaisesRegex(ValueError, "SHA-256"):
                    baseline.verify_tree(site, "fixture")

    def test_report_controls_and_nulls(self):
        rows = [dict(id=str(i), ccn="test", npr=None) for i in range(187)]
        pin = dict(sha256=baseline.HCRIS)
        seed = dict(sources=dict(hcris=dict(input=pin)), fields=["npr"], reports={"test": rows})

        def recover():
            return baseline.recover_reports(b'id="records">' + json.dumps(seed).encode() + b'</script>')

        self.assertIsNone(recover()["reports"]["1"]["npr"])
        rows[-1]["ccn"] = "mismatch"
        with self.assertRaisesRegex(ValueError, "identity"):
            recover()
        rows[-1] = rows[0]
        with self.assertRaisesRegex(ValueError, "identity"):
            recover()
        rows.pop()
        with self.assertRaisesRegex(ValueError, "Incomplete"):
            recover()
        pin["sha256"] = "wrong"
        with self.assertRaisesRegex(ValueError, "vintage"):
            recover()

    def test_cms_null_identity_and_digest(self):
        header = "rpt_rec_num,Provider CCN,Hospital Name,Fiscal Year Begin Date,Fiscal Year End Date,State Code,X"
        raw = (header + "".join(f"\n{i},001,Example,A,B,NY," for i in range(187))).encode()
        pin = dict(sha256=hashlib.sha256(raw).hexdigest(), bytes=len(raw))
        rows = [dict(id=str(i), ccn="001", name="Example", start="A", end="B", x=None)
                for i in range(187)]
        seed = dict(sources=dict(hcris=dict(input=pin)), fields={"x": "X"}, reports={"001": rows})

        def html():
            return b'id="records">' + json.dumps(seed).encode() + b'</script>'

        with patch.object(baseline, "HCRIS", pin["sha256"]), patch("builtins.print"):
            baseline.check_cms(raw, html())
            with self.assertRaisesRegex(ValueError, "download"):
                baseline.check_cms(raw[:-1] + b"1", html())
            rows[0]["x"] = 0
            with self.assertRaisesRegex(ValueError, "mismatch 0 x"):
                baseline.check_cms(raw, html())


def pinned_pages():
    """True when this clone holds the pinned Pages commit. Never fetches it."""
    try:
        preview.git(preview.ROOT, 'cat-file', '-e', preview.PAGES + '^{commit}')
        return True
    except (OSError, subprocess.CalledProcessError):
        return False


@unittest.skipUnless(NODE, 'Node not installed')
@unittest.skipUnless(pinned_pages(), 'Needs the pinned Pages commit from a full clone')
class ReleaseDataChecks(unittest.TestCase):
    """Checks that need the reviewed release tables.

    The ordinary suite leaves these out, because it runs without release data. They live
    here because the "Hospital source replay" job has the full history and runs this module.
    """

    @classmethod
    def setUpClass(cls):
        tmp = TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        cls.site = Path(tmp.name) / 'stage'
        # Staging takes the current intelligence files, and runs verify_financial.cjs on them.
        done = subprocess.run([sys.executable, '-B', '-m', 'census_explorer.hospital_preview',
                               '--out', str(cls.site)], cwd=preview.ROOT, timeout=300,
                              stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                              encoding='utf-8', errors='replace')
        if done.returncode:
            raise AssertionError(done.stdout)

    def node(self, *args):
        env = dict(os.environ)
        for name in ('BASE_RELEASE', 'OVERLAY', 'SCENARIO_SITE', 'SCENARIO_OVERLAY'):
            env['ATLAS_' + name] = str(self.site)
        run = subprocess.run([NODE, *map(str, args)], cwd=preview.ROOT, env=env, timeout=300,
                             stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                             encoding='utf-8', errors='replace')
        self.assertEqual(run.returncode, 0, run.stdout)
        return run.stdout

    def test_browser_suites_on_release_tables(self):
        suites = [p for p in sorted((preview.ROOT / 'tests/js').glob('hospital*.test.js'))
                  if RELEASE_MARKER in p.read_text('utf8')]
        self.assertGreaterEqual(len(suites), 3)
        self.node('--test', '--test-reporter=tap', *suites)

    def test_payer_and_financial_views(self):
        for script in ('verify_payer_ui.cjs', 'atlas_intelligence.cjs', 'atlas_filings.cjs',
                       'atlas_state_record.cjs', 'atlas_medicare.cjs', 'comparison_links.cjs'):
            with self.subTest(script):
                self.node('tests/' + script, self.site, self.site)

    def test_funding_and_price_benchmarks(self):
        self.node('tests/verify_funding.cjs')
        self.node('--test', '--test-reporter=tap', 'tests/verify_benchmarks.cjs')
