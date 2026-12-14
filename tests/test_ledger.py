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
        self.assertEqual(sum(r['dpt_recognized'] is not None for r in panel),16)
        self.assertEqual(sum(r['ex_vapap_gap'] is not None for r in panel),6)
        year = {r['id']:r for r in panel if r['fy']==2025}
        self.assertEqual(year['obh']['ex_vapap_gap'],140003000)
        self.assertEqual(year['obh']['trailing_ex_vapap_gap'],187912000)
        self.assertEqual(year['jam']['dpt_financing_in'],0)
        self.assertEqual(year['jam']['ex_dpt_only_result'],-198820000)
        self.assertEqual(year['flu']['cash_after_purchases_principal'],-80186000)
        self.assertIsNone(year['cro']['dpt_receipts'])
        self.assertIsNone(year['wyc']['ex_vapap_result'])
        self.assertEqual(year['wyc']['vapap_receipts'],38600000)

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
