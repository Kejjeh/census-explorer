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
        console.log(JSON.stringify(rows.map(r=>[f.model(r), f.model(r,{...f.base,pay:2,cost:4,cut:75,capital:120,timing:'elapsed'})])));"""
        values=json.loads(subprocess.check_output(['node','-e',script],cwd=UI,input=json.dumps(rows).encode()))
        self.assertEqual(sum(p['ready'] for p,q in values),120)
        for h,(flat,shock) in zip(rows,values,strict=True):
            self.assertEqual(flat['gap'],5*max(0,-h['operating']))
            self.assertEqual(len(shock['years']),5)
            end=int(h['end'][:4])
            if shock['ready']:
                carry=h['net']*1.02+h['other']-h['expense']*1.04+h['depreciation']-h['capex']-h['capitalPrincipal']
                start=h['cash']+(carry if end==2024 else 0)
                raw=start
                required=0
            for t in shock['years']:
                n=t['year']-end
                self.assertEqual(t['steps'],n)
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
        # 26 before the growth timing fix, which compounded one year too few for 2024 bases.
        self.assertEqual(sum(int(r['recovery_2030_operating'])<0 for r in comparison),19)
        self.assertEqual(sum(int(r['pressure_2030_operating'])<0 for r in comparison),148)
        self.assertEqual(sum(int(r['pressure_5y_operating_gap']) for r in comparison),50409075233)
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


SCENARIOS = {'flat': {}, 'withdrawal': {'cut': 100}, 'pressure': {'pay': 2, 'cost': 4},
             'recovery': {'pay': 4, 'cost': 2}, 'shock': {'pay': 2, 'cost': 4, 'cut': 75, 'capital': 120, 'reserve': 45}}
BASE = {'pay': 0, 'cost': 0, 'cut': 0, 'capital': 100, 'reserve': 30}


def independent(h, o):
    """Second implementation of the documented model, written from FIVE_YEAR.md, not from five_year.js."""
    end = int(h['end'][:4])
    ready = all(h[k] is not None and h[k] >= 0 for k in ('cash', 'depreciation', 'capex', 'capitalPrincipal'))
    pay, cost = 1 + o['pay']/100, 1 + o['cost']/100
    carry_years = 0 if o['timing'] == 'bridge' else 1
    opening = None
    if ready:
        opening = h['cash']
        if end == 2024:   # carry to the fiscal year ending 2025, no policy levers
            carry = h['net']*pay**carry_years + h['other'] - h['expense']*cost**carry_years
            opening += carry + h['depreciation'] - h['capex'] - h['capitalPrincipal']
    removed = None if h['target'] is None else h['target']*o['cut']/100
    out, balance, unfunded = [], opening, opening
    for year in range(2026, 2031):
        n = year - 2025 if o['timing'] == 'bridge' else year - end
        net, expense = h['net']*pay**n, h['expense']*cost**n
        operating = net + h['other'] - (removed or 0) - expense
        r = dict(year=year, steps=n, net=net, expense=expense, operating=operating, gap=max(0, -operating))
        if ready and balance is not None:
            flow = operating + h['depreciation'] - h['capex']*o['capital']/100 - h['capitalPrincipal']
            unfunded += flow
            before = balance + flow
            bridge = max(0, expense*o['reserve']/365 - before)
            balance = before + bridge
            r.update(flow=flow, raw=unfunded, bridge=bridge, closing=balance)
        else:
            r.update(flow=None, raw=None, bridge=None, closing=None)
        out.append(r)
    return out


class TestTiming(unittest.TestCase):
    """Every annual value for every filing, both timing methods and five scenarios."""

    @classmethod
    def setUpClass(cls):
        cls.rows = make_rows()
        cases = [(name, timing) for name in SCENARIOS for timing in ('elapsed', 'bridge')]
        script = """const f=require('../census_explorer/five_year');
        const {rows,cases,scenarios}=JSON.parse(require('fs').readFileSync(0,'utf8'));
        console.log(JSON.stringify(cases.map(([n,t])=>rows.map(r=>f.model(r,{...f.base,...scenarios[n],timing:t})))));"""
        payload = json.dumps(dict(rows=cls.rows, cases=cases, scenarios=SCENARIOS)).encode()
        cls.cases = cases
        cls.js = json.loads(subprocess.check_output(['node', '-e', script], cwd=UI, input=payload))

    def test_every_year_reconciles(self):
        checked = 0
        for (name, timing), models in zip(self.cases, self.js, strict=True):
            o = {**BASE, **SCENARIOS[name], 'timing': timing}
            for h, m in zip(self.rows, models, strict=True):
                for want, got in zip(independent(h, o), m['years'], strict=True):
                    self.assertEqual(want['steps'], got['steps'])
                    for k in ('net', 'expense', 'operating', 'gap', 'flow', 'raw', 'bridge', 'closing'):
                        if want[k] is None:
                            self.assertIsNone(got[k], (h['code'], name, timing, k))
                        else:
                            self.assertAlmostEqual(want[k], got[k], delta=max(.01, abs(want[k])*1e-12))
                    checked += 1
        self.assertEqual(checked, 164*5*5*2)

    def test_elapsed_years_from_report_end(self):
        model = dict(zip(self.cases, self.js))
        for h, m in zip(self.rows, model['pressure', 'elapsed']):
            end = int(h['end'][:4])
            self.assertEqual([t['steps'] for t in m['years']], [y-end for y in range(2026, 2031)])
            # Regression: a 2024 base used to reach fiscal 2026 after one year of growth.
            self.assertAlmostEqual(m['years'][0]['net'], h['net']*1.02**(2026-end), delta=.01)

    def test_bridge_reproduces_original_results(self):
        model = dict(zip(self.cases, self.js))
        totals = {}
        for name in ('pressure', 'recovery'):
            for timing in ('elapsed', 'bridge'):
                ms = model[name, timing]
                totals[name, timing] = (sum(m['years'][4]['operating'] < 0 for m in ms), sum(round(m['gap']) for m in ms),
                                        sum(round(m['bridge']) for m in ms if m['ready']))
        self.assertEqual(totals['pressure', 'bridge'], (145, 36829967135, 39791108097))
        self.assertEqual(totals['recovery', 'bridge'], (26, 4916693200, 10890784263))
        self.assertEqual(totals['pressure', 'elapsed'], (148, 50409075233, 54413379420))
        self.assertEqual(totals['recovery', 'elapsed'], (19, 4031664905, 9313980826))
        for name in ('flat', 'withdrawal'):   # no growth, so timing cannot matter
            for a, b in zip(model[name, 'elapsed'], model[name, 'bridge']):
                self.assertEqual(a['gap'], b['gap'])

    def test_impact_table_is_current(self):
        rows = read('five_year_timing_impact')
        self.assertEqual(len(rows), 164)
        comparison = {r['code']: r for r in read('five_year_comparison')}
        for r in rows:
            c = comparison[r['code']]
            for name in ('pressure', 'recovery'):
                self.assertEqual(r[name+'_5y_operating_gap_after'], c[name+'_5y_operating_gap'])
                self.assertEqual(r[name+'_5y_operating_gap_before'], c[name+'_bridge_5y_operating_gap'])
                self.assertEqual(r[name+'_2030_operating_before'], c[name+'_bridge_2030_operating'])
                self.assertEqual(r[name+'_5y_cash_injection_before'], c[name+'_bridge_5y_cash_injection'])
