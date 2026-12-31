"""Regression tests for site-to-filing links (Mount Sinai Brooklyn and statewide crosswalk)."""
import copy
import csv
import json
import unittest

from census_explorer import financial_links as fl
from census_explorer import medicare_links
from census_explorer.five_year import make_rows


def pinned_available():
    try:
        fl.git(fl.ROOT, 'cat-file', '-e', fl.PAGES+'^{commit}')
        return True
    except Exception:
        return False


def committed():
    with fl.TABLE.open(encoding='utf8', newline='') as f:
        return list(csv.DictReader(f))


class CommittedReview(unittest.TestCase):
    """Runs on any checkout, including a shallow CI clone."""

    def setUp(self):
        self.rows = {(r['pfi'], int(r['year'])): r for r in committed()}

    def test_mount_sinai_brooklyn_never_gets_beth_israel(self):
        for year in fl.YEARS:
            r = self.rows['1324', year]
            self.assertEqual(r['certificate'], '7002002H')
            self.assertEqual(r['status'], 'withheld: separate filing')
            self.assertEqual(r['other_filing'], '7001041H')
        self.assertIn(self.rows['1324', 2024]['filer'], {'MOUNT SINAI BETH ISRAEL'})

    def test_no_site_covered_by_beth_israel(self):
        covered = [r for r in self.rows.values() if r['certificate'] == '7002002H' and r['status'] == 'covered']
        self.assertEqual(covered, [])

    def test_2024_substitutions_withheld(self):
        full = {'208', '704', '708', '779', '885', '896', '989', '1324', '15437', '15684', '15897'}
        self.assertEqual({p for (p, y), r in self.rows.items() if y == 2024 and r['status'].startswith('withheld')}, full)

    def test_scope_labels(self):
        self.assertEqual(self.rows['925', 2024]['scope'], 'campus')      # St Charles withheld, Good Samaritan alone
        self.assertEqual(self.rows['379', 2024]['scope'], 'campus')      # Carthage, not Claxton-Hepburn
        self.assertEqual(self.rows['1306', 2024]['scope'], 'consolidated')
        self.assertEqual(self.rows['1306', 2022]['status'], 'withheld: separate filing')
        for r in self.rows.values():
            self.assertEqual(r['status'] == 'covered', bool(r['scope']))
            if r['scope']:
                self.assertEqual(r['scope'] == 'campus', r['covered_sites'] == '1')

    def test_browser_table_matches(self):
        text = fl.BROWSER.read_text('utf8')
        table = json.loads(text.split(' const table=', 1)[1].split(';\n', 1)[0])
        expect = {}
        for (p, y), r in self.rows.items():
            if r['status'].startswith('withheld'):
                expect.setdefault(p, []).append(y)
        self.assertEqual(table['years'], {p: sorted(v) for p, v in expect.items()})

    def test_browser_site_counts_are_per_filing_year(self):
        # Each covered certificate-year carries its own count of covered current sites.
        text = fl.BROWSER.read_text('utf8')
        table = json.loads(text.split(' const table=', 1)[1].split(';\n', 1)[0])
        expect = {}
        for (p, y), r in self.rows.items():
            if r['status'] == 'covered':
                expect.setdefault(r['certificate'], {})[str(y)] = int(r['covered_sites'])
        self.assertEqual(table['sites'], expect)
        self.assertEqual(table['sites']['5151001H']['2015'], 1)     # Stony Brook alone
        self.assertEqual(table['sites']['5151001H']['2024'], 3)
        self.assertEqual(table['sites']['0701000H']['2019'], 1)     # Arnot Ogden; St Joseph's filed separately
        self.assertEqual(table['sites']['0701000H']['2024'], 2)

    def test_current_count_misstates_history(self):
        # Codex's 15 Dec review (#9 at 1a65af6): the 2024 count differs from the year's own count in
        # 281 covered site-years, 35 sites and 21 certificates; 127 flip between one and several sites.
        # The app now labels each year from its own count. This pins the size of what it would misstate.
        now = {}
        for (p, y), r in self.rows.items():
            if y == 2024 and r['status'] == 'covered':
                now[r['certificate']] = int(r['covered_sites'])
        diff = [r for (p, y), r in self.rows.items()
                if r['status'] == 'covered' and int(r['covered_sites']) != now.get(r['certificate'], 0)]
        flips = [r for r in diff if (int(r['covered_sites']) == 1) != (now.get(r['certificate'], 0) == 1)]
        self.assertEqual((len(diff), len({r['pfi'] for r in diff}), len({r['certificate'] for r in diff}), len(flips)),
                         (281, 35, 21, 127))

    def test_five_year_names_only_covered_sites(self):
        rows = {r['code']: r for r in make_rows()}
        self.assertEqual(rows['7002002']['names'], [])
        self.assertEqual(len(rows['7002002']['withheld']), 2)
        self.assertEqual(rows['7001041']['link'], 'unlinked')
        self.assertFalse(any('St. Charles' in n for n in rows['5154001']['names']))
        self.assertEqual(sum(r['link'] == 'exact' for r in rows.values()), 127)
        self.assertEqual(sum(r['link'] == 'exact' and r['sites'] > 0 for r in rows.values()), 126)


@unittest.skipUnless(pinned_available(), 'Needs the pinned Pages commit from a normal clone')
class PinnedAudit(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.records, cls.filings = fl.load()
        cls.config = json.loads(fl.CONFIG.read_text('utf8'))

    def test_rebuild_is_identical(self):
        rows = fl.classify(self.records, self.filings, self.config)
        self.assertEqual(fl.table(rows), fl.TABLE.read_text('utf8'))
        self.assertEqual(fl.browser(rows, medicare_links.browser(medicare_links.build()),
                                    fl.openings(self.records, self.config)), fl.BROWSER.read_text('utf8'))

    def test_opening_year_is_kept_beside_another_reason(self):
        # Two hospitals took over a certificate that another hospital filed before they opened.
        first = fl.openings(self.records, self.config)
        self.assertEqual((first['15437'], first['15478']), (2023, 2023))
        # Four older hospitals carry a recent HFIS date, but filed before it.
        for pfi in ('10216', '15485', '15620', '15684'):
            self.assertGreater(self.records['sites'][pfi]['opened'], '2018')
            self.assertNotIn(pfi, first)
        # Opening dates before the first filing year, and the 1901 placeholder, need no entry.
        self.assertTrue(all(year > 2010 for year in first.values()))

    def test_raw_join_reproduces_the_defect(self):
        # The current-certificate join puts Beth Israel's 2024 filing on Mount Sinai Brooklyn.
        cert = self.records['sites']['1324']['certificate']
        self.assertEqual(self.filings[2024][cert], 'MOUNT SINAI BETH ISRAEL')
        self.assertEqual(self.filings[2024]['7001041H'], 'MOUNT SINAI BROOKLYN')

    def test_unreviewed_filing_fails_loud(self):
        config = copy.deepcopy(self.config)
        config['separate'] = [r for r in config['separate'] if r['pfi'] != '1324']
        with self.assertRaisesRegex(ValueError, '7001041H'):
            fl.classify(self.records, self.filings, config)

    def test_changed_evidence_fails_loud(self):
        config = copy.deepcopy(self.config)
        next(r for r in config['separate'] if r['pfi'] == '1306')['last'] = 2023
        with self.assertRaisesRegex(ValueError, '7001021H'):
            fl.classify(self.records, self.filings, config)
