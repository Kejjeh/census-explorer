"""Payer regrouping, supported coverage and independent panel verification."""
from collections import Counter
from datetime import date
from hashlib import sha256
import json
import os
from pathlib import Path
import unittest

from census_explorer.payer_quality import DETAIL, annual, detail

DIR = Path(__file__).resolve().parents[1] / 'intelligence'
HISTORY = (DIR / 'history.json').read_bytes().replace(b'\r\n', b'\n')
Q = json.loads((DIR / 'quality.json').read_bytes())


class PayerQualityTests(unittest.TestCase):
    def test_coverage(self):
        self.assertEqual(Q['historyHash'],sha256(HISTORY).hexdigest())
        rows = [r for history in Q['history'].values() for r in history]
        self.assertEqual((len(rows), len(Q['history']), len(Q['detail']), len(Q['excluded'])),
                         (1883,127,121,6))
        self.assertEqual([sum(r[i] is not None for r in rows) for i in [1,2,5]], [1711,1812,1543])
        self.assertEqual(Q['columns'],list(DETAIL))
        published = json.loads((DIR/'NY-hospital-payers.json').read_bytes())['payerMix']
        for cert, values in Q['history'].items():
            self.assertEqual(sorted({r[0] for r in values}),[r[0] for r in values])
            self.assertEqual(values[-1][0],2024)
            self.assertEqual(values[-1][1:5],published.get(cert,[None]*4))
            for _, a, b, md, mc, v in values:
                if a is not None:
                    self.assertTrue(0 <= a <= b)
                if b is not None:
                    self.assertTrue(min(b, md, mc) >= 0 and b+md+mc <= 10000)
                if v is not None:
                    self.assertTrue(0 <= v <= 10000)
        for cert, v in Q['detail'].items():
            self.assertLessEqual(abs(sum(x or 0 for x in v)-10000), 6.5)
            a,b,md,mc=published[cert]
            for cells, total in [(v[:3],a),(v[:4],b),(v[4:6],mc),(v[6:8],md)]:
                if total is not None:
                    self.assertLessEqual(abs(sum(x or 0 for x in cells)-total),(len(cells)+1)/2)

    def test_component_partition(self):
        self.assertEqual(sorted(i for line in DETAIL.values() for i in line),list(range(301,318)))
        x, signed = detail({303:100, 203:10, 305:50, 351:5, 307:15, 352:20},130)
        self.assertEqual(x[:6],[6923,None,None,-385,None,3462])
        self.assertTrue(signed)
        with self.assertRaises(ValueError):
            detail({303:100},99)

    def test_accounts(self):
        h=json.loads(HISTORY)
        panel=annual(h)
        self.assertAlmostEqual(panel['7000014H',2024][1],17329697/596425330)
        i=h['columns'].index('operating')
        h['history']['7000014H'][-1][i]+=1
        with self.assertRaises(ValueError):
            annual(h)

    def test_reference(self):
        self.assertEqual(Q['history']['7002053H'][-1][1:3],[23,5775])
        self.assertEqual(Q['history']['7000002H'][-1][1:3],[None,732])
        self.assertEqual(Q['history']['7000014H'][-1][5],None)
        self.assertEqual(Q['matched']['correlations'],[[.4025,.418],[.6543,.662]])
        self.assertEqual(Q['matched']['sensitive'],48)
        self.assertEqual(Q['matched']['matched'],80)
        for estimates in Q['matched']['operating'].values():
            self.assertEqual(estimates[0]['n'],estimates[1]['n'])
            self.assertEqual(estimates[0]['certificates'],estimates[1]['certificates'])
            for v in estimates:
                self.assertLess(v['ci'][0],0)
                self.assertGreater(v['ci'][1],0)

    @unittest.skipUnless(os.getenv('ATLAS_UNROUNDED_PANEL'), 'Requires external unrounded filings')
    def test_alternate_estimator(self):
        """Frisch–Waugh–Lovell by alternating demeaning and independent cluster scores."""
        import numpy as np
        from scipy.stats import t
        h=json.loads(HISTORY)
        r=json.loads(Path(os.environ['ATLAS_UNROUNDED_PANEL']).read_bytes())['rows']
        inputs={}
        for c,year,_,_,base,narrow,mixed,*_ in r:
            if narrow is None:
                continue
            data=[dict(zip(h['columns'],v)) for v in h['history'][c]]
            v=next(line for line in data if line['year']==year)
            rev=v['net']+v['other']
            days=(date.fromisoformat(v['end'])-date.fromisoformat(v['start'])).days
            if rev>0 and days in (364,365):
                inputs[c,year]=[narrow/base,(narrow+mixed)/base,1-v['expense']/rev]
        for first in (2010,2022):
            counts=Counter(c for c,y in inputs if y>=first)
            keep=[(c,y) for c,y in inputs if counts[c]>1 and y>=first]
            z=np.array([inputs[k] for k in keep])
            groups=[[np.array([k[i]==v for k in keep]) for v in set(k[i] for k in keep)] for i in (0,1)]
            for _ in range(200):
                prior=z.copy()
                for blocks in groups:
                    for mask in blocks:
                        z[mask]-=z[mask].mean(axis=0)
                if np.max(abs(z-prior)) < 1.e-13:
                    break
            n,g,y=len(z),len(groups[0]),len(groups[1])
            for i,estimate in enumerate(Q['matched']['operating'][str(first)]):
                x,outcome=z[:,i],z[:,-1]
                slope=(x@outcome)/(x@x)
                scores=x*(outcome-x*slope)
                var=sum(scores[mask].sum()**2 for mask in groups[0])/(x@x)**2
                half=t.ppf(.975,g-1)*np.sqrt(var*(n-1)/(n-g-y)*g/(g-1))
                self.assertEqual((estimate['n'],estimate['certificates']),(n,g))
                self.assertAlmostEqual(estimate['pp'],10*slope,4)
                for direction,limit in zip([-1,1],estimate['ci']):
                    self.assertAlmostEqual(limit,10*(slope+direction*half),4)
