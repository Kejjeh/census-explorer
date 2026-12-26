"""Regression tests for site-to-Medicare links (Westchester's 2024 mergers and critical access hospitals)."""
import copy
import csv
import json
import unittest

from census_explorer import medicare_links as ml
from tests.test_financial_links import pinned_available


def site(published='', address='1 MAIN ST', phone=''):
    return dict(name='Hospital', county='Kings', published=published, phone=phone, address=address, zip='10001')


def entity(address, *candidates, phone=''):
    return dict(name='CMS name', address=address, zip='10001', phone=phone,
                hfis_candidates=[{'fac_id': c} for c in candidates])


def source(**changes):
    base = dict(sites={'1': site('330001'), '2': site('330001', '2 OAK ST')},
                entities={'330001': entity('1 Main Street', '1')}, reports={}, filing={}, covered={'1', '2'})
    base['reports'] = ml.defaultdict(list)
    return {**base, **changes}


class Rules(unittest.TestCase):
    empty = dict(own={}, keep={}, none={})

    def test_shared_provider_is_counted_not_split(self):
        rows = ml.classify(source(), self.empty)
        self.assertEqual([(r['status'], r['linked_sites']) for r in rows], [('confirmed', 2)] * 2)

    def test_conflicting_evidence_fails_until_reviewed(self):
        other = {'330001': entity('1 Main Street', '1'), '330002': entity('2 Oak Street', '2')}
        with self.assertRaisesRegex(ValueError, '2 matches another CMS location'):
            ml.classify(source(entities=other), self.empty)
        with self.assertRaisesRegex(ValueError, '2 filed under 330002'):
            ml.classify(source(filing={'2': '330002'}), self.empty)
        with self.assertRaisesRegex(ValueError, 'No evidence for the published link of 2'):
            ml.classify(source(covered={'1'}), self.empty)
        fix = dict(self.empty, own={'2': ['330002', 'Own provider.']})
        with self.assertRaisesRegex(ValueError, 'No period evidence for 2'):
            ml.classify(source(entities=other), fix)
        rows = ml.classify(source(entities=other, filing={'2': '330002'}), fix)
        self.assertEqual([(r['ccn'], r['status'], r['linked_sites']) for r in rows],
                         [('330001', 'confirmed', 1), ('330002', 'corrected', 1)])
        self.assertEqual(ml.browser(rows), {'ccn': {'2': '330002'}, 'notes': {'2': 'Own provider.'}})

    def test_correction_needs_a_location(self):
        fix = dict(self.empty, own={'2': ['330002', '']})
        with self.assertRaisesRegex(ValueError, 'No CMS location evidence for 2'):
            ml.classify(source(entities={'330001': entity('1 Main Street', '1'), '330002': entity('9 Elm Street')},
                               filing={'2': '330002'}), fix)

    def test_unlinked_site_needs_a_reason(self):
        sites = {'1': site('330001'), '2': site()}
        with self.assertRaisesRegex(ValueError, 'Unreviewed site without a Medicare link 2'):
            ml.classify(source(sites=sites), self.empty)
        rows = ml.classify(source(sites=sites), dict(self.empty, none={'2': 'No directory entry.'}))
        self.assertEqual((rows[1]['status'], rows[1]['ccn']), ('not linked', ''))
        self.assertEqual(ml.browser(rows), {'ccn': {}, 'notes': {'2': 'No directory entry.'}})

    def test_phone_and_post_office_box(self):
        sites = {'1': site(phone='2125550100'), '2': site(address='2 Oak St')}
        found = ml.locations(sites, {'330001': entity('1 Main Street', '1', phone='(212) 555-0100'),
                                     '330002': entity('2 OAK ST, PO BOX 7')})
        self.assertEqual(found, {'1': {'330001': 'address and phone'}, '2': {'330002': 'address'}})
        # A phone shared by two sites identifies neither.
        sites['2']['phone'] = sites['1']['phone']
        self.assertEqual(ml.locations(sites, {'330001': entity('x', phone='2125550100')}), {})


class Committed(unittest.TestCase):
    def test_reviewed_table(self):
        with ml.TABLE.open(encoding='utf8', newline='') as fh:
            rows = {r['pfi']: r for r in csv.DictReader(fh)}
        self.assertEqual(ml.summary(rows.values()),
                         {'added': 20, 'confirmed': 178, 'corrected': 7, 'not linked': 12, 'withdrawn': 1})
        self.assertEqual({k: r['ccn'] for k, r in rows.items() if r['status'] == 'corrected'},
                         {'412': '330411', '704': '330205', '708': '330135', '779': '330158',
                          '885': '330141', '896': '330246', '989': '330224'})
        # Beth Israel's provider number has covered its Brooklyn campus in every year on record.
        self.assertEqual((rows['1324']['ccn'], rows['1324']['state_filing_2023']), ('330169', '330169'))


@unittest.skipUnless(pinned_available(), 'Needs the pinned Pages commit from a normal clone')
class PinnedAudit(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = ml.load()
        cls.config = json.loads(ml.CONFIG.read_text('utf8'))

    def test_rebuild_is_identical(self):
        rows = ml.classify(self.source, self.config)
        self.assertEqual(ml.table_text(rows, ml.FIELDS), ml.TABLE.read_text('utf8'))

    def test_each_correction_is_needed(self):
        for pfi in ('412', '704', '708', '779', '885', '896', '989'):
            config = copy.deepcopy(self.config)
            del config['own'][pfi]
            with self.subTest(pfi), self.assertRaisesRegex(ValueError, r'\b' + pfi + ' '):
                ml.classify(self.source, config)
