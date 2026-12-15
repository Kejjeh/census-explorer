import json
import subprocess
import unittest

from census_explorer.five_year import UI, audits, make_rows, render, read


class TestStatewide(unittest.TestCase):
    def test_rebuild(self):
        rows = make_rows()
        self.assertEqual(render(rows),(UI/'five-year.html').read_text(encoding='utf8'))
        self.assertEqual(len(read('statewide_accounts')),494)
        self.assertEqual(len(rows),164)
        self.assertEqual(sum(r['link']=='exact' for r in rows),127)
        self.assertEqual(sum(bool(r['flags']) for r in rows),118)
        self.assertEqual(sum(bool(r['target']) for r in rows),39)
        self.assertEqual(sum(r['rate'] for r in rows),19)
        self.assertEqual(sum(r['operating']<0 for r in rows),66)
        self.assertEqual(sum(r['target'] or 0 for r in rows),205517343)
        self.assertEqual(sum(max(0,-r['operating']) for r in rows),1832734055)
        self.assertTrue(all(r['target'] is None or r['target']<=r['grants'] for r in rows))

    def test_recalculate(self):
        rows=make_rows()
        script="""const f=require('../census_explorer/five_year');
        const rows=JSON.parse(require('fs').readFileSync(0,'utf8'));
        console.log(JSON.stringify(rows.map(r=>[f.model(r), f.model(r,{...f.base,pay:2,cost:4,cut:75,capital:120})])));"""
        values=json.loads(subprocess.check_output(['node','-e',script],cwd=UI,input=json.dumps(rows).encode()))
        self.assertEqual(sum(p['ready'] for p,q in values),120)
        for h,(flat,shock) in zip(rows,values,strict=True):
            self.assertEqual(flat['gap'],5*max(0,-h['operating']))
            self.assertEqual(len(shock['years']),5)
            if shock['ready']:
                start=h['cash']+(h['operating']+h['depreciation']-h['capex']-h['capitalPrincipal'] if h['end'][:4]=='2024' else 0)
                raw=start
                required=0
            for t in shock['years']:
                n=t['year']-2025
                op=h['net']*1.02**n+h['other']-(h['target'] or 0)*.75-h['expense']*1.04**n
                self.assertAlmostEqual(op,t['operating'],delta=.01)
                if shock['ready']:
                    raw+=op+h['depreciation']-h['capex']*1.2-h['capitalPrincipal']
                    required=max(required,h['expense']*1.04**n*30/365-raw)
                    self.assertAlmostEqual(raw+required,t['closing'],delta=.01)
                else:
                    self.assertIsNone(t['closing'])
                    self.assertIsNone(shock['bridge'])
            if shock['ready']:
                self.assertAlmostEqual(required,shock['bridge'],delta=.01)

    def test_comparison(self):
        comparison = read('five_year_comparison')
        self.assertEqual(len(comparison),164)
        self.assertEqual(sum(int(r['flat_5y_operating_gap']) for r in comparison),9163670275)
        self.assertEqual(sum(int(r['recovery_2030_operating'])<0 for r in comparison),26)
        self.assertEqual(sum(int(r['withdrawal_2030_operating'])<0 for r in comparison),72)
        self.assertEqual(sum(not r['pressure_5y_cash_injection'] for r in comparison),44)
        export = subprocess.check_output(['node','census_explorer/outlook_export.cjs'],cwd=UI.parent)
        self.assertEqual(export.decode(),(UI.parent/'docs/platform/evidence/five_year_comparison.csv').read_text('utf8'))

    def test_schedules(self):
        sources=audits()
        self.assertEqual(len(sources),13)
        self.assertEqual(len({x['url'] for x in sources}),13)
        for schedule,meta in zip(sources[:6],read('issuer_cash')[:6]):
            pid=meta['id']
            r, = [r for r in read('support_ledger') if r['id']==pid and r['fy']=='2025']
            self.assertEqual([schedule['cfo'],schedule['capex']],[int(r['cfo']),int(r['capex'])])
            debt=next(r for r in read('pilot_obligations') if r['id']==pid)
            self.assertEqual(schedule['due'],[int(debt[str(y)]) if debt[str(y)] else None for y in range(2026,2031)])
        self.assertEqual(sum(v is None for a in sources for v in a['due']),2)
