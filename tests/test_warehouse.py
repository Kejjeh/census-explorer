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
    def cms_fixture(self, db, folder):
        from census_explorer import cms_history as cms

        catalog = json.loads(cms.SOURCES.read_bytes())
        available = catalog.pop("sources")
        entry = {**available["2024"], **cms.REVIEWED_2024, "rows": 1, "ccn_count": 1,
                 "national_rows": 6109, "bytes": 4153389, "multiple_report_ccns": 0, "irregular_periods": 0,
                 "ending_outside_vintage": 0, "populated": {k: 1 for k in cms.MEASURES}}
        path = folder / "cms_reports.parquet"
        measures = ",".join(f"1::DECIMAL(24,4) AS {k}" for k in cms.MEASURES)
        sql = f"""SELECT 2024::SMALLINT AS vintage_year, '2' report_id, '000001' ccn,
            'Test Hospital' provider_name, DATE '2024-01-01' fiscal_start, DATE '2024-12-31' fiscal_end,
            366 period_days, false irregular_period, DATE '{entry["publisher_modified"]}' publisher_modified,
            '{entry["url"]}' url, '{entry["sha256"]}' source_sha256, {measures}"""
        db.execute(f"COPY ({sql}) TO ? (FORMAT PARQUET)", [str(path)])
        db.execute(f'CREATE TABLE cms_fy24 ({w.SCHEMAS["cms_fy24"]})')
        db.execute("""INSERT INTO cms_fy24 (report_id,ccn,fiscal_start,fiscal_end,npr,income)
                    VALUES ('2','000001','2024-01-01','2024-12-31',1,1)""")
        return {"files": {path.name: w.digest(path)}, "catalog": catalog, "columns": cms.MEASURES,
                "sources": {"2024": entry}, "omitted_editions": sorted(set(available) - {"2024"}),
                "transform_sha256": w.digest(Path(cms.__file__)), "rows": 1}

    def test_optional_cms_history(self):
        with tempfile.TemporaryDirectory() as temp, w.duck().connect(":memory:") as db:
            folder = Path(temp)
            manifest = self.cms_fixture(db, folder)
            (folder/"manifest.json").write_text(json.dumps(manifest), encoding="utf8")
            result = w.import_history(db, folder)
            self.assertEqual(result["rows"], 1)
            self.assertEqual(len(db.execute("DESCRIBE cms_history").fetchall()), 26)
            self.assertEqual(db.execute("""SELECT ccn,period_days,provider_name,irregular_period,service_income,
                temporary_investments,depreciation,uncompensated_care FROM cms_history""").fetchone(),
                ("000001", 366, "Test Hospital", False, 1, 1, 1, 1))
            (folder/"cms_reports.parquet").write_bytes(b"broken")
            with self.assertRaisesRegex(ValueError, "Parquet digest"):
                w.import_history(db, folder)

    def test_cms_metadata_faults(self):
        from census_explorer import cms_history as cms

        with tempfile.TemporaryDirectory() as temp, w.duck().connect(":memory:") as db:
            folder = Path(temp)
            manifest = self.cms_fixture(db, folder)
            path = folder/"manifest.json"
            entry = manifest["sources"]["2024"]
            for field, value, error in [
                ("rows", 888, "coverage"), ("ccn_count", 12, "coverage"), ("populated", {}, "coverage"),
                ("national_rows", 7000, "national"), ("bytes", 100000, "national"),
                ("retrieved_utc", "2077-01-01T00:00:00+00:00", "timestamp"),
                ("retrieved_utc", "2020-01-01T00:00:00+00:00", "timestamp"),
                ("retrieved_utc", "2026-12-01T00:00:00", "timestamp"),
                ("identifier", "changed", "source"), ("sha256", "a"*64, "digest"),
            ]:
                with self.subTest(field=field, value=value):
                    db.execute("DROP TABLE IF EXISTS cms_history")
                    altered = {**manifest, "sources": {"2024": {**entry, field: value}}}
                    path.write_text(json.dumps(altered), encoding="utf8")
                    with self.assertRaisesRegex(ValueError, error):
                        w.import_history(db, folder)
            path.write_text(json.dumps({**manifest, "rows": 2}), encoding="utf8")
            with self.assertRaisesRegex(ValueError, "report count"):
                w.import_history(db, folder)
            path.write_text('{"sources": {}, "sources": {}}', encoding="utf8")
            with self.assertRaisesRegex(ValueError, "Duplicate JSON"):
                w.import_history(db, folder)
            desc = json.loads(cms.SOURCES.read_bytes())["sources"]["2023"]
            manifest["sources"]["2023"] = {**entry, **desc}
            manifest["omitted_editions"].remove("2023")
            path.write_text(json.dumps(manifest), encoding="utf8")
            with self.assertRaisesRegex(ValueError, "Duplicate or invalid"):
                w.import_history(db, folder)

    def test_cms_altered_parquet_rows(self):
        with tempfile.TemporaryDirectory() as temp, w.duck().connect(":memory:") as db:
            folder = Path(temp)
            path = folder / "cms_reports.parquet"
            manifest = self.cms_fixture(db, folder)
            db.execute("CREATE TABLE panel AS SELECT * FROM read_parquet(?)", [str(path)])
            for query, rows, error in [
                ("SELECT * FROM panel UNION ALL SELECT * FROM panel", 2, "unique identity"),
                ("SELECT * REPLACE ('a' AS report_id) FROM panel", 1, "dates or ID"),
                ("SELECT * REPLACE (true AS irregular_period) FROM panel", 1, "dates or ID"),
                ("SELECT * REPLACE ('other' AS url) FROM panel", 1, "source mismatch"),
                ("SELECT * EXCLUDE (provider_name) FROM panel", 1, "schema mismatch"),
            ]:
                with self.subTest(query=query), tempfile.TemporaryDirectory() as tmp:
                    candidate = Path(tmp)
                    altered = candidate / path.name
                    db.execute("DROP TABLE IF EXISTS cms_history")
                    db.execute(f"COPY ({query}) TO ? (FORMAT PARQUET)", [str(altered)])
                    manifest.update(rows=rows, files={path.name: w.digest(altered)})
                    (candidate/"manifest.json").write_text(json.dumps(manifest), encoding="utf8")
                    with self.assertRaisesRegex(ValueError, error):
                        w.import_history(db, candidate)

    def test_cms_reconcile_every_report_and_nullable_measure(self):
        for field in ("report_id", "ccn", "fiscal_start", "fiscal_end", "npr", "income"):
            with self.subTest(field=field), tempfile.TemporaryDirectory() as temp, w.duck().connect(":memory:") as db:
                folder = Path(temp)
                manifest = self.cms_fixture(db, folder)
                (folder/"manifest.json").write_text(json.dumps(manifest), encoding="utf8")
                if field == "report_id":
                    db.execute("UPDATE cms_fy24 SET report_id='3'")
                else:
                    db.execute(f"UPDATE cms_fy24 SET {field}=NULL")
                with self.assertRaisesRegex(ValueError, "disagree"):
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
