"""Public summary regression checks, with optional independent raw-source audit."""
from collections import Counter
import csv
import io
import json
import os
from pathlib import Path
import unittest
from zipfile import ZipFile

from census_explorer import accounts as a


PAYLOAD = json.loads((a.ROOT / 'intelligence/accounts.json').read_bytes())
ROWS = PAYLOAD['byCert']
SBH = ROWS['7000014H']


class Accounts(unittest.TestCase):
    def test_signed_ledger_and_secondary_statements(self):
        self.assertEqual((PAYLOAD['year'], len(ROWS), PAYLOAD['filings']), (2024, 127, 165))
        self.assertEqual(sum(r['net'] for r in ROWS.values()), 101159603588)
        for cert, r in ROWS.items():
            with self.subTest(certificate=cert):
                self.assertEqual(r['net'], r['gross'] - r['allowances'])
                self.assertEqual(r['result'], r['net'] - r['expense'])
                self.assertEqual(r['operating'], r['result'] + r['other'])
                self.assertEqual(r['income'], r['operating'] + r['nonOperating'])
                self.assertEqual(r['other'], sum(r[k] or 0 for k in
                    ('grants', 'investment', 'gifts', 'unrealized', 'phe', 'otherResidual')))
                self.assertEqual(r['fundBalance'], r['assets'] - r['liabilities'])
                self.assertEqual(r['liabilities'], r['currentLiabilities'] + r['longTerm'])
                self.assertEqual(r['serviceCost'], r['salaries'] + r['serviceOther'] + (r['fringe'] or 0))
                self.assertGreaterEqual(r['gross'], r['ipGross'])
                self.assertGreater(r['discharges'], 0)
                self.assertGreater(r['ipGross'], 0)
        self.assertEqual(sum(r['afsResult'] != r['income'] for r in ROWS.values()), 66)
        self.assertEqual(sum(r['serviceCost'] != r['expense'] for r in ROWS.values()), 62)
        self.assertEqual(sum(r['fringe'] is None for r in ROWS.values()), 99)
        self.assertEqual(sum(not r['deductionReported'] for r in ROWS.values()), 55)

    def test_anchor(self):
        self.assertEqual([SBH[k] for k in ('result', 'other', 'income', 'cash', 'grants', 'discharges')],
                         [-82733986, 100063683, 17329697, 70911181, 5749717, 14668])
        self.assertEqual(SBH['cms'], {'ccn': '330399', 'report': '811830', 'gap': 0})
        self.assertIsNone(SBH['fringe'])

    def test_reject_unbalanced_and_bad_inputs(self):
        cells = dict(SBH, deduction=None, allGross=SBH['gross'], balanceTotal=SBH['assets'],
                     opGross=SBH['gross']-SBH['ipGross'], interest1=10, interest2=6, interest3=-5)
        self.assertEqual(a.reconcile(cells)['capitalInterest'], 11)
        for k in ('result', 'expense', 'net', 'income', 'operating', 'liabilities', 'ipGross',
                  'salaries', 'balanceTotal', 'allowances'):
            with self.subTest(field=k), self.assertRaises(ValueError):
                a.reconcile(dict(cells, **{k: cells[k]+1}))
        with self.assertRaises(ValueError):
            a.reconcile(dict(cells, deduction=1))
        for data in (b'7000014,2024,285,1,3,null\n'*2, b'7000014,2023,285,1,3,null\n',
                     b'7000014,2024,285,1,3.5,null\n', b''):
            with self.assertRaises(ValueError):
                a.extract(data, '7000014H')

    def test_cms_gates(self):
        report = ['811830', SBH['start'], SBH['end'], SBH['net'], SBH['expense'],
                  SBH['result'], SBH['income']-4]
        self.assertEqual(a.cms_check(SBH, [report], True)['gap'], -4)
        self.assertEqual(a.cms_check(SBH, [report], False), 'identity')
        self.assertEqual(a.cms_check(SBH, [report, report], True), 'report')
        self.assertEqual(a.cms_check(SBH, [], True), 'report')
        for i, reason in ((1, 'period'), (2, 'period'), (3, 'basis'), (4, 'basis'),
                          (5, 'basis'), (6, 'income')):
            test = report.copy()
            test[i] = None
            self.assertEqual(a.cms_check(SBH, [test], True), reason)
        actual = Counter(c if isinstance(c, str) else 'gap' if c['gap'] else 'equal'
                         for c in (r['cms'] for r in ROWS.values()))
        self.assertEqual(actual, {'gap': 7, 'equal': 44, 'period': 24, 'basis': 46, 'identity': 6})

    @unittest.skipUnless(os.getenv('ATLAS_ACCOUNTS_REPORTS'), 'optional local ICR archive audit')
    def test_source_independent(self):
        # Independent cell-to-statement calculation. No production parser or field map.
        with ZipFile(os.environ['ATLAS_ACCOUNTS_REPORTS']) as z:
            for cert, record in ROWS.items():
                raw = z.read('2024_' + cert[:7] + '_ICR_Audited.csv')
                cells = {(r[2], r[3]): r[4] if r[4] != 'null' else r[5]
                         for r in csv.reader(io.StringIO(raw.decode('cp1252')))}
                def value(g, k):
                    return int(cells.get((str(g), str(k)), '0'))
                net = value(285, 1) - value(285, 2)
                self.assertEqual(record['income'], net + value(37, 100) - value(285, 6) - value(37, 204))
                self.assertEqual(record['income'], value(37, 205))
                self.assertEqual(record['afsResult'], value(310, 190))
                self.assertEqual(record['assets'], value(10, 200))
                self.assertEqual(record['fundBalance'], value(10, 400))
                self.assertEqual(record['ipGross'], value(307, 28) - value(306, 28))
                self.assertEqual(record['serviceCost'], sum(value(g, 960) for g in (39, 40, 41)))
                self.assertEqual(record['grants'] or 0, value(37, 90))
                self.assertEqual(record['capitalInterest'] or 0, sum(value(402, k) for k in (6, 10, 12)))
                self.assertEqual(record['discharges'], value(270, 211))
                self.assertEqual(record['fte'], float(cells['255', '960']))
