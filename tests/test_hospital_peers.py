import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from types import SimpleNamespace

from census_explorer.hospital_peers import pack, pfi, number, Publisher, reconciled_counts
from census_explorer.hospital_hai_report import alias_key, report_directory


class HospitalPeerTests(unittest.TestCase):
    def test_source_identifiers_and_missing_values(self):
        self.assertEqual(pfi("00019"), "19")
        self.assertEqual(pfi("0"), "")
        self.assertEqual(pfi("Statewide"), "")
        self.assertEqual(pfi("0019A"), "")
        self.assertIsNone(number(""))
        self.assertIsNone(number("nan"))
        self.assertEqual(number("0"), 0)

    def test_large_table_round_trip_keeps_zero_blank_and_identifier(self):
        records = [["00100","Hospital at location A",i%5,"" if i%2 else 0] for i in range(3500)]
        packed = pack(records, ["Code","Name","Cases","Value"])
        self.assertIsInstance(packed, dict)
        decoded = [[packed["dicts"][str(i)][x] if str(i) in packed["dicts"] else x
                    for i,x in enumerate(row)] for row in packed["rows"]]
        self.assertEqual(decoded, records)

    def test_periods_have_distinct_stable_digests(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            p=Publisher(root,{"sites":[],"cms_entities":[]},{},{})
            p.publish("test","Source","PFI","note",["ID"],{"2020":[["01"]],"2021":[["02"]]},url="https://example.org")
            for part in p.index["test"]["periods"].values():
                file=root/part["file"]
                self.assertEqual(hashlib.sha256(file.read_bytes()).hexdigest(), part["sha256"])
                self.assertEqual(len(json.loads(file.read_bytes())), part["rows"])


    def test_payer_denominator_requires_reported_nonnegative_integral_crossfoot(self):
        self.assertTrue(reconciled_counts(12, [0.0, 3.0, 9.0]))
        for total, counts in [(None, []), (0, [0.0]), (12, [3.0, 8.0]), (12, [None, 12.0]),
                              (12, [-1.0, 13.0]), (12, [1.5, 10.5])]:
            with self.subTest(total=total, counts=counts):
                self.assertFalse(reconciled_counts(total, counts))

    def test_hai_directory_keeps_distinct_report_units_with_shared_pfi(self):
        header = ["County", "PFI", "CMS ID", "Hospital name", "Hospital name in the report"]
        rows = [["Albany", "0001", "330000", "Published hospital", "Site-A"],
                [None, None, None, "continued", None],
                [None, "0001", "330000", "Published hospital", "Site B"]]
        rows += [[None, str(i), "330000", "Hospital", f"Site {i}"] for i in range(2, 159)]
        page = SimpleNamespace(page_number=97, extract_table=lambda: [header, *rows])
        pdf = SimpleNamespace(pages=[None]*96 + [page])
        aliases = report_directory(pdf)
        self.assertEqual(aliases[alias_key("S ite A")]["name"], "Published hospital continued")
        self.assertEqual(aliases[alias_key("Site-B")]["pfi"], "1")
        rows[2][-1] = "SITE A"
        with self.assertRaisesRegex(ValueError, "repeated HAI"):
            report_directory(pdf)
