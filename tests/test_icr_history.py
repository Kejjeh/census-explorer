"""Offline, synthetic fixtures for audited annual identifiers."""
import csv
import io
import unittest
import zipfile
from contextlib import ExitStack

from census_explorer import icr_history as icr


def archive(files):
    data = io.BytesIO()
    with zipfile.ZipFile(data, "w") as out:
        for name, rows in files.items():
            text = io.StringIO()
            csv.writer(text).writerows(rows)
            out.writestr(name, text.getvalue().encode("cp1252"))
    return zipfile.ZipFile(data)


class AnnualReportTests(unittest.TestCase):
    def parse(self, year="2011", cover="0123000C", ccn="001234", extra=None, dictionary=None):
        provider = icr.OLD_PROVIDER if year == "2010" else icr.PROVIDER
        labels = [(*key, *desc) for key, desc in icr.DESCRIPTIONS.items()]
        rows = [("0123000", year, *icr.COVER, "null", cover),
                ("0123000", year, *provider, *(("null", ccn) if year == "2010" else (ccn, "null"))),
                ("0123000", year, "340", "400", "123456", "null")]
        path = f"{year}_0123000_ICR_Audited.csv"
        files = {path: rows + (extra or []), "Hospital_Names.csv": [
            ("0123000", "First alias"), ("0123000", "Second alias"), ("0000123", "Index only")],
            f"{year}_Statewide_ICR_Audited.csv": rows}
        with ExitStack() as stack:
            return icr.annual_reports(year, stack.enter_context(archive(files)), stack.enter_context(
                archive({"part.csv": labels if dictionary is None else dictionary})))

    def test_legacy_and_numeric_hospital_fields_and_aliases(self):
        for year in ("2010", "2011"):
            with self.subTest(year=year):
                rows, unused = self.parse(year)
                self.assertEqual(len(rows), 1)
                self.assertEqual(rows[0]["ccn"], "001234")
                self.assertEqual(rows[0]["certificate"], "0123000C")
                self.assertEqual(rows[0]["names"], ["First alias", "Second alias"])
                self.assertEqual(rows[0]["issues"], [])
                self.assertEqual(unused, {"0000123": ["Index only"]})

    def test_conflicting_cover_or_provider_is_never_verified(self):
        for opts in (dict(cover="0123999H"), dict(ccn="null"),
                     dict(extra=[("0123000", "2011", "690", "1", "null", "000000")]),
                     dict(extra=[("0123000", "2011", "340", "300", "123456", "null")])):
            with self.subTest(opts=opts):
                rows, _ = self.parse(**opts)
                self.assertTrue(rows[0]["issues"])
                self.assertIn("observed_fields", rows[0])

    def test_wrong_dictionary_or_cross_year_evidence_fails(self):
        with self.assertRaisesRegex(ValueError, "Missing identification"):
            self.parse(dictionary=[])
        with self.assertRaisesRegex(ValueError, "Wrong year"):
            self.parse(extra=[("0123000", "2012", "340", "300", "000099", "null")])
