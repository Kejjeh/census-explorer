import unittest
from census_explorer.access_context import NY, extract, proportion


class AccessTests(unittest.TestCase):
    def test_denominators(self):
        self.assertEqual(proportion(1000, 500, 8, 5), ([50.0, 0.3], False))
        self.assertEqual(proportion(1000, 500, 8, 3), ([50.0, 0.5], True))
        for v in [(0, 0, 1, 1), (10, 12, 2, 1), (10, 3, -1, 1)]:
            with self.assertRaises(ValueError):
                proportion(*v)

    def test_counties(self):
        rows = ['GEO_ID|B17001_E001|B17001_M001|B17001_E002|B17001_M002']
        rows += [f'0500000US{fips}|1000|8|500|5' for fips in sorted(NY)]
        self.assertEqual(len(extract(rows, 'B17001')[0]), 62)
        for bad in (rows[:-1], rows + rows[-1:]):
            with self.assertRaises(ValueError):
                extract(bad, 'B17001')
