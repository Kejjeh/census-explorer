import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from census_explorer import hospital_baseline as baseline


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
