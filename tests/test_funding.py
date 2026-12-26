"""Synthetic withholding and release invariants. No network access."""
import json
from pathlib import Path
import unittest

from census_explorer.funding import fields, summarize


class FundingTests(unittest.TestCase):
    def setUp(self):
        self.cells = {
            36: {200: 500, 249: 90, 290: 100, 300: 400, 289: 10, 366: 110,
                 230: -15, 357: -10, 231: 5},
            37: {90: 120, 191: 25, 192: 15, 193: 40},
            4930: {51: 17}
        }

    def test_distinct_positions(self):
        # Receipt differs, grant subtotal may overlap VAP, assessment reduces net.
        self.assertEqual(summarize(self.cells, 2024, 400, 500),
                         [2024, 15, 10, 17, {90: 120, 193: 40, 231: -5}])
        self.assertTrue(summarize(self.cells, 2024, 401, 501)[4]["scope"])
        self.cells[36].update({230: 3, 366: 92})
        self.assertEqual(summarize(self.cells, 2024, 400, 500)[1], -3)

    def test_sparse_and_obsolete(self):
        del self.cells[36][357]
        self.cells[36][366] = 100
        self.cells[37][190] = 123
        self.cells[4930] = {}
        row = summarize(self.cells, 2012, 400, 500)
        self.assertEqual(row[2:4], [None, None])
        self.assertNotIn(193, row[4])
        self.assertNotIn(190, summarize(self.cells, 2024, 400, 500)[4])
        with self.assertRaises(ValueError):
            summarize(self.cells, 2015, 400, 500)

    def test_reject_inconsistent_totals(self):
        for group, line in [(36, 200), (36, 249), (36, 290), (36, 300), (36, 357), (37, 191)]:
            self.cells[group][line] += 1
            with self.assertRaises(ValueError):
                summarize(self.cells, 2024, 400, 500)
            self.cells[group][line] -= 1

    def test_reject_wrong_identity_or_ambiguous_cells(self):
        valid = b"7000014,2024,36,230,-100,null\n"
        self.assertEqual(fields(valid, "7000014", 2024)[36], {230: -100})
        for raw in [valid * 2, valid.replace(b"2024", b"2019"), valid.replace(b"-100", b"3.14")]:
            with self.assertRaises(ValueError):
                fields(raw, "7000014", 2024)

    def test_release(self):
        file = Path(__file__).resolve().parents[1] / "intelligence" / "funding.json"
        pack = json.loads(file.read_bytes())
        self.assertEqual(pack["version"], 1)
        all_rows = [r for rows in pack["history"].values() for r in rows]
        self.assertEqual(len(all_rows), 1883)
        self.assertEqual(sum(r[0] == 2024 for r in all_rows), 127)
        self.assertEqual(sum("scope" in r[4] for r in all_rows), 26)
        self.assertFalse(any("370" in r[4] for r in all_rows))
        for rows in pack["history"].values():
            self.assertEqual([r[0] for r in rows], sorted(set(r[0] for r in rows)))
        self.assertEqual(pack["history"]["7000014H"][-1][1:4], [12078330, 10419415, 12078330])
