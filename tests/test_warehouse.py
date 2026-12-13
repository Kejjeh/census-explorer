"""No network, no source checkout or database package required for the core checks."""
import importlib.util
import json
import tempfile
import unittest
from collections import Counter
from pathlib import Path

from census_explorer import warehouse as w


class WarehouseTests(unittest.TestCase):
    def test_missing_and_zero_are_distinct(self):
        self.assertIsNone(w.numeric("Not Available"))
        self.assertIsNone(w.numeric(" "))
        self.assertEqual(w.checked_integer("0"), 0)
        for value in ("NaN", "Infinity", "-1", "13.04"):
            with self.assertRaises(ValueError):
                w.checked_integer(value)

    def test_artifact_digest_and_independent_pin(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "data/hospitals"
            path.mkdir(parents=True)
            asset = path / "part.json"
            asset.write_bytes(b"[]")
            pin = w.digest(asset)
            release = w.Release.__new__(w.Release)
            release.site, release.sources = Path(temp), {}
            release.files = {"data/hospitals/part.json": pin}
            self.assertEqual(release.read("ok", "part.json", pin), [])
            asset.write_bytes(b"[1]")
            with self.assertRaisesRegex(ValueError, "Artifact hash"):
                release.read("damaged", "part.json", pin)
            release.files["data/hospitals/part.json"] = w.digest(asset)
            with self.assertRaisesRegex(ValueError, "Digest index"):
                release.read("repinned", "part.json", pin)

    def test_new_output_only(self):
        with tempfile.TemporaryDirectory() as temp:
            with self.assertRaisesRegex(ValueError, "fresh"):
                w.build(temp, temp)
            with self.assertRaisesRegex(ValueError, "reviewed inputs"):
                w.build(temp, Path(temp)/"out")

    def test_certificate_duplicates_and_disputes(self):
        sample = ["0100000H", "A", "report", "150", "100", "123", "-23", "", "5", "Verified filing"]
        only = list(w.verified_finance([sample], "2024", Counter()))[0]
        self.assertEqual(only[0], "0100000H")
        self.assertEqual(only[-1], -.23)
        self.assertIsNone(only[-3])
        second = sample.copy()
        second[0], second[-1] = "1234567H", "Disputed certificate"
        counts = Counter()
        self.assertEqual(list(w.verified_finance([sample, sample, second], "2024", counts)), [])
        self.assertEqual(sum(counts.values()), 3)
        sample[6] = "23"
        with self.assertRaisesRegex(ValueError, "ICR arithmetic"):
            list(w.verified_finance([sample], "2024", Counter()))

    def test_suppression_and_complement(self):
        self.assertEqual(w.suppress([0, 11, 107, None]), set())
        self.assertEqual(w.suppress([1, 11, 0, 45, None]), {0, 1})
        self.assertEqual(w.suppress([2, 7, 20]), {0, 1, 2})
        self.assertEqual(w.suppress([4, 7, 20]), {0, 1})

    def test_exhibit_32_units_and_source_blanks(self):
        def service(label, n, unit="Discharges"):
            return ["a", "Filer", "Acute · " + unit + " · " + label, n, 100, n, "", "", "", "%",
                    "", "", "", "Verified filing", "", ""]

        sample = [service("a", 5), service("b", 15), service("c", 80), service("d", None)]
        results = list(w.services(sample, 2024, {"a"}, Counter()))
        self.assertEqual([r[-1] for r in results], ["withheld", "withheld", "reported", "unreported"])
        self.assertEqual([r[5] for r in results], [None, None, 80, None])
        self.assertEqual(results[2][-2], .8)
        sample = [service("a", None, "Patient Days")]
        self.assertEqual(list(w.services(sample, 2024, {"a"}, Counter()))[0][3], "days")
        sample = [service("a", 101)]
        sample[0][3] = None
        self.assertEqual(list(w.services(sample, 2024, {"a"}, Counter()))[0][5:8], (None, None, None))
        self.assertEqual(list(w.services([service("a", 50)], 2024, {"a"}, Counter()))[0][7], None)

    def test_clinical_quarantine_and_unlinked_flags(self):
        def make(pfi, code, count):
            return [pfi, "name", code, "label", count]

        sample = [make("1", "X", 17), make("1", "X", 16), make("2", "A", 11),
                  make("3", "A", 7), make("3", "B", 18), make("3", "C", 52)]
        counts = Counter()
        obs = list(w.clinical_rows(sample, "CCSR", "2024", {"3"}, counts))
        self.assertEqual([(r[1], r[6], r[-1]) for r in obs], [("2", 11, False), ("3", 52, True)])
        self.assertEqual(counts["missing or duplicate clinical key"], 2)
        self.assertEqual(counts["withheld clinical cell"], 2)


@unittest.skipUnless(importlib.util.find_spec("duckdb"), "Optional analytical dependency")
class WarehouseSQLTests(unittest.TestCase):
    def test_optional_cms_history(self):
        with tempfile.TemporaryDirectory() as temp, w.duck().connect(":memory:") as db:
            folder = Path(temp)
            path = folder / "cms_reports.parquet"
            sql = """SELECT 2024::SMALLINT AS vintage_year, '2' report_id,'000001' ccn,
                DATE '2024-01-01' fiscal_start, DATE '2024-12-31' fiscal_end,366 period_days,
                DATE '2026-10-01' publisher_modified, 9 npr, 8 expense, 1 income, 1 medicaid,
                2 cash, 4 current_assets, 2 current_liabilities, 2 salary, 1 fte, 5 assets, 3 liabilities,
                'https://example.com/data' url, repeat('a',64) source_sha256"""
            db.execute(f"COPY ({sql}) TO ? (FORMAT PARQUET)", [str(path)])
            manifest = {"files": {path.name: w.digest(path)},
                        "sources": {"2024": {"url": "https://example.com/data", "sha256": "a"*64}}}
            (folder/"manifest.json").write_text(json.dumps(manifest), encoding="utf8")
            w.import_history(db, folder)
            self.assertEqual(db.execute("SELECT ccn,period_days FROM cms_history").fetchone(), ("000001",366))
            path.write_bytes(b"broken")
            with self.assertRaisesRegex(ValueError, "Parquet digest"):
                w.import_history(db, folder)

    def test_native_schema_and_roundtrip(self):
        with tempfile.TemporaryDirectory() as temp, w.duck().connect(":memory:") as db:
            for name, ddl in w.SCHEMAS.items():
                db.execute(f"CREATE TABLE {name} ({ddl})")
            db.execute("INSERT INTO sparcs VALUES ('012',2024,'All',33,'reported','source')")
            import duckdb
            with self.assertRaises(duckdb.ConstraintException):
                db.execute("INSERT INTO sparcs VALUES ('012',2024,'All',35,'reported','source')")
            with self.assertRaises(duckdb.ConstraintException):
                db.execute("INSERT INTO sparcs VALUES ('012',2024,'Other',3,'reported','source')")
            manifest = w.export_tables(db, Path(temp), ["sparcs"])
            self.assertEqual(manifest["sparcs"]["rows"], 1)
            self.assertEqual(manifest["sparcs"]["columns"]["pfi"], "VARCHAR")
