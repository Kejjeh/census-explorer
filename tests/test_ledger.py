import unittest
from collections import Counter
from pathlib import Path
from unittest.mock import patch

from census_explorer.ledger import build, read, render


class LedgerTests(unittest.TestCase):
    def test_snapshot(self):
        panel = build()
        self.assertEqual(len(panel),24)
        self.assertEqual([{k:str(v) if v is not None else '' for k,v in r.items()} for r in panel],
                         read('support_ledger'))
        page = Path(__file__).resolve().parents[1]/'intelligence/ledger.html'
        self.assertEqual(render(panel),page.read_text(encoding='utf8'))
        self.assertTrue(all(r['sustainable_requirement'] is None for r in panel))
        self.assertEqual(sum(r['dpt_recognized'] is not None for r in panel),20)
        self.assertEqual(sum(r['ex_vapap_gap'] is not None for r in panel),11)
        year = {r['id']:r for r in panel if r['fy']==2025}
        self.assertEqual(year['obh']['ex_vapap_gap'],140003000)
        self.assertEqual(year['obh']['trailing_ex_vapap_gap'],187912000)
        self.assertEqual(year['jam']['dpt_financing_in'],0)
        self.assertEqual(year['jam']['ex_dpt_only_result'],-198820000)
        self.assertEqual(year['flu']['cash_after_purchases_principal'],-80186000)
        # Three fiscal years in a row, worked out by hand from the audits: median of 87.852, 85.914 and 103.994.
        self.assertEqual({k: r['trailing_ex_vapap_gap'] for k, r in year.items() if r['trailing_ex_vapap_gap']},
                         {'obh':187912000,'jam':87852000,'ehs':87039000})
        self.assertIsNone(year['cro']['dpt_receipts'])
        self.assertIsNone(year['wyc']['ex_vapap_result'])
        self.assertEqual(year['wyc']['vapap_receipts'],38600000)

    def test_supplemental_funding_ties_to_the_statement(self):
        # "Supplemental New York State funding" inside operating revenue, Episcopal statements of activities, PDF p. 8.
        stated = {2023:118306000,2024:137081000,2025:187226000}
        lines = ('vap_recognized','vapap_recognized','waiver_recognized')
        rows = {r['fy']:r for r in build() if r['id']=='ehs'}
        self.assertEqual({y:sum(rows[y][k] or 0 for k in lines) for y in stated},stated)
        self.assertIsNone(rows[2022]['vapap_recognized'])

    def test_judgments_are_explained(self):
        judged = {(r['id'],r['report'],r['measure']) for r in read('pilot_programs') if r['basis']}
        self.assertEqual(judged,{('ehs','80164','vapap_recognized'),('ehs','80164','vap_recognized'),
                                 ('ehs','29744','vapap_recognized'),('ehs','29744','vap_recognized'),
                                 ('ehs','29744','waiver_recognized'),('cro','56926','dpt_recognized')})

    def test_reject_wrong_scope_and_double_count(self):
        for case in ('scope','duplicate','imbalance'):
            def change(name):
                rows = read(name)
                if case=='scope' and name=='pilot_programs':
                    rows[0]['id']='jam'
                if case=='duplicate' and name=='pilot_programs':
                    rows.append(rows[0])
                if case=='imbalance' and name=='pilot_statements':
                    rows[0]['expense']='1'
                return rows
            with patch('census_explorer.ledger.read',side_effect=change), self.assertRaises(ValueError):
                build()

    def test_irs(self):
        rows = read('irs_originals')
        archives = {Path(r['url']).stem for r in read('irs_archives')}
        self.assertEqual(len({r['object_id'] for r in rows}),128)
        self.assertEqual(Counter(r['comparison'] for r in rows),
                         {'agrees':125,'different':1,'no prior extract':2})
        for r in rows:
            self.assertIn(r['batch'],archives)
            self.assertRegex(r['sha256'],'^[a-f0-9]{64}$')
            self.assertEqual(int(r['totassetsend'])-int(r['totliabend']),int(r['totnetassetend']))
