"""Offline boundaries for the public benchmark summary."""
import io
import json
from pathlib import Path
import unittest

from census_explorer import price_benchmark as b


class BenchmarkTests(unittest.TestCase):
    def test_claim_grain(self):
        r = dict(Rndrng_Prvdr_State_Abrvtn='NY', Rndrng_Prvdr_CCN='330001',
                 DRG_Cd='470', DRG_Desc='Test', Tot_Dschrgs='11',
                 Avg_Tot_Pymt_Amt='235.225', Avg_Mdcr_Pymt_Amt='225')
        providers, _, counts, _ = b.medicare([r], set())
        self.assertEqual(counts['linked'], 0)
        self.assertEqual(providers['330001']['470'], [11, 23523, 22500])
        for rows in ([r,r], [dict(r, Tot_Dschrgs='10')], [dict(r, Avg_Mdcr_Pymt_Amt='250')]):
            with self.assertRaises(ValueError):
                b.medicare(rows, set())

    def test_missing_and_conditional_rates(self):
        self.assertIsNone(b.unique({None, 10}))
        self.assertIsNone(b.unique({50, 51}))
        self.assertIsNone(b.posted(['12.50','10',''], 0))
        self.assertIsNone(b.posted(['12.50','','formula'], 0))
        with self.assertRaises(ValueError):
            b.posted(['12.501','','','','','','','',''], 0)
        with self.assertRaises(ValueError):
            b.read_prices(io.BytesIO(b'header\nA,2024,2\n'), 'Other', '6/10/2026')

    def test_reference_requires_exact_agreement(self):
        rates = {(p, 'Medicare Advantage'): {(2500, 'other', b.MA_NOTE)} for p in b.MA_PAYERS}
        self.assertEqual(b.reference(rates), 2500)
        rates['Other', 'Medicare Advantage'] = {(2510, 'other', b.MA_NOTE)}
        self.assertIsNone(b.reference(rates))
        del rates['Other', 'Medicare Advantage']
        key = ('ElderPlan', 'Medicare Advantage')
        for alternative in (None, (2499, 'other', b.MA_NOTE), (2500, 'per diem', b.MA_NOTE),
                            (2500, 'other', '102%')):
            self.assertIsNone(b.reference({**rates, key: {alternative}}))

    def test_billed_dollars(self):
        self.assertEqual(b.realization({}), [None, None])
        cells = {303:100, 304:50, 308:50, 203:20, 350:10, 353:20, 301:20, 202:2}
        self.assertEqual(b.realization(cells), [7500,9000])
        self.assertEqual(b.realization({**cells, 353:60, 202:-2}), [None,None])
        self.assertEqual(b.realization({301:20, 202:20}), [None,0])

    def test_release(self):
        file = Path(__file__).resolve().parents[1] / 'intelligence/benchmarks.json'
        self.assertLess(file.stat().st_size, 90000)
        data = json.loads(file.read_bytes())
        self.assertEqual(data['claims'], dict(groups=8310,providers=125,linked=118,selected=1241,selectedLinked=117))
        self.assertEqual(sum(len(r) for r in data['providers'].values()), 1241)
        self.assertEqual(len(data['realization']), 121)
        self.assertEqual(data['contracts']['245']['470'], [2520089, {'Aetna':4532100}])
        self.assertEqual(sum(len(r) for v in data['contracts'].values() for ref,r in v.values() if ref),60)
        self.assertTrue(all(ref is None for ref,_ in data['contracts']['891'].values()))
