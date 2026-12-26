"""Release controls and optional independent source audit for historical accounts."""
from collections import Counter
import csv
from datetime import date, datetime
import io
import json
import os
from pathlib import Path
import unittest
from zipfile import ZipFile

from census_explorer import annual_accounts as h


PACK = json.loads((h.ROOT / 'intelligence/history.json').read_bytes())
LATEST = json.loads((h.ROOT / 'intelligence/accounts.json').read_bytes())
ROWS = {(cert, row[0]): dict(zip(PACK['columns'], row, strict=True))
        for cert, rows in PACK['history'].items() for row in rows}


class AnnualAccounts(unittest.TestCase):
    def test_cohort_and_signed_ledger(self):
        self.assertEqual(PACK['columns'], h.COLUMNS)
        self.assertEqual(PACK['release'], 'hospitals-20261212T234725+0000')
        self.assertEqual(PACK['history'].keys(), LATEST['byCert'].keys())
        self.assertEqual(Counter(map(len, PACK['history'].values())), {15: 124, 11: 2, 1: 1})
        self.assertEqual(len(ROWS), 1883)
        for cert, rows in PACK['history'].items():
            self.assertEqual([r[0] for r in rows], sorted(set(r[0] for r in rows)))
            latest = LATEST['byCert'][cert]
            for k, v in ROWS[cert, 2024].items():
                if k in latest:
                    self.assertEqual(v, latest[k], (cert, k))
        standard = 0
        for r in ROWS.values():
            self.assertIn(r['year'], range(2010, 2025))
            self.assertEqual(r['operating'], r['net'] + r['other'] - r['expense'])
            self.assertGreater(min(r['ipGross'], r['gross'], r['discharges']), 0)
            days = (date.fromisoformat(r['end']) - date.fromisoformat(r['start'])).days + 1
            self.assertGreater(days, 0)
            standard += days in (365, 366)
            if r['year'] < 2020:
                self.assertIsNone(r['phe'])
            self.assertEqual(r['dischargeGap'] is None, r['year'] < 2019)
        self.assertEqual(standard, 1863)
        self.assertEqual(sum(r['net'] + r['other'] <= 0 for r in ROWS.values()), 2)
        self.assertEqual(sum(r['operating'] for r in ROWS.values() if r['year'] == 2024), 3249287206)

    def test_exceptions_are_retained(self):
        self.assertEqual({k: r['dischargeGap'] for k, r in ROWS.items() if r['dischargeGap']}, {
            ('2950001H', 2019): 515, ('4324000H', 2019): 172,
            ('4324000H', 2020): 171, ('4324000H', 2021): 49})
        self.assertEqual({k for k, r in ROWS.items() if r['grantMismatch']}, {('3402000H', 2017)})
        self.assertEqual(sum(r['otherMismatch'] for r in ROWS.values()), 12)
        self.assertEqual(sum(r['afsResult'] != r['income'] for r in ROWS.values()), 1047)
        self.assertEqual(sum(r['serviceCost'] != r['expense'] for r in ROWS.values()), 507)
        self.assertEqual(sum(r['fringe'] is None for r in ROWS.values()), 1517)
        self.assertEqual(sum(bool(r['balanceGap']) for r in ROWS.values()), 5)
        for r in ROWS.values():
            if r['balanceGap']:
                for k in ('cash', 'currentAssets', 'currentLiabilities', 'longTerm'):
                    self.assertIsNone(r[k])

    def test_input_guards(self):
        spec = ({'start': (690, 7), 'end': (691, 7), 'net': (285, 5), 'fte': (255, 960)}, {(285, 5)}, set())
        for raw in (b'7000014,2010,285,5,3,null\n'*2, b'7000014,2010,285,5,3.2,null\n',
                    b'7000014,2011,285,5,3,null\n', b'7000015,2010,285,5,3,null\n', b''):
            with self.assertRaises(ValueError):
                h.extract(raw, '7000014', 2010, spec)
        row = dict(LATEST['byCert']['7000014H'], **ROWS['7000014H', 2024])
        row.update(balanceTotal=row['assets'], allGross=row['gross'], opGross=row['gross']-row['ipGross'],
                   purchaseTotal=row['capex'] or 0, deduction=None, interest1=20, interest2=-3, interest3=None)
        self.assertEqual(h.reconcile(row)[h.COLUMNS.index('capitalInterest')], 17)
        for field in ('net', 'result', 'operating', 'income', 'serviceCost', 'purchaseTotal',
                      'fundBalance', 'allGross', 'liabilities'):
            with self.subTest(field=field), self.assertRaises(ValueError):
                h.reconcile(dict(row, **{field: row[field]+1}))

    @unittest.skipUnless(os.getenv('ATLAS_ANNUAL_ICR'), 'optional source-level NY ICR audit')
    def test_independent_historical_sources(self):
        # Deliberately separate CSV parser and field addresses from the production extractor.
        source = Path(os.environ['ATLAS_ANNUAL_ICR'])
        for year in range(2010, 2025):
            groups = {4320, 4321, 4330, 4354, 4362, 4390, 4440, 4450, 4460, 4470,
                      4490, 4497, 4501, 4504, 4506}
            if year >= 2023:
                groups.add(4471)
            if year >= 2024:
                groups.add(4372)
            with ZipFile(source / f'{year}-reports.zip') as z:
                for cert in PACK['history']:
                    if (cert, year) not in ROWS:
                        continue
                    r = ROWS[cert, year]
                    with z.open(f'{year}_{cert[:7]}_ICR_Audited.csv') as stream:
                        cells = {(v[2], v[3]): v[5] if v[4] == 'null' else v[4]
                                 for v in csv.reader(io.TextIOWrapper(stream, encoding='cp1252', newline=''))}

                    def value(group, line):
                        raw = cells.get((str(group), str(line)))
                        return int(raw) if raw is not None else None

                    with self.subTest(cert=cert, year=year):
                        for key, g, k in [('gross', 285, 1), ('net', 285, 5), ('expense', 285, 6),
                                          ('other', 37, 100), ('operating', 37, 960), ('income', 37, 205),
                                          ('ipGross', 305, 28), ('salaries', 40, 960), ('fringe', 39, 960),
                                          ('serviceCost', 42, 960), ('afsRevenue', 310, 120),
                                          ('afsExpense', 310, 140), ('afsResult', 310, 190),
                                          ('capex', 54, 6), ('depreciation', 54, 1), ('capitalPrincipal', 54, 7)]:
                            self.assertEqual(r[key], value(g, k), key)
                        dates = [(690, 7), (691, 7)] if year == 2010 else [(340, 2000), (343, 2000)]
                        for field, cell in zip(('start', 'end'), dates):
                            stamp = str(value(*cell)).zfill(8)
                            self.assertEqual(r[field], datetime.strptime(stamp, '%m%d%Y').date().isoformat())
                        self.assertEqual(r['phe'], value(37, 141) if year >= 2020 else None)
                        self.assertEqual(r['fte'], float(cells['255', '960']) if ('255', '960') in cells else None)
                        self.assertEqual(r['income'], value(285, 1) - value(285, 2) - value(285, 6)
                                         + value(37, 100) - (value(37, 204) or 0))
                        self.assertEqual(r['balanceGap'], value(10, 100) - value(10, 177) - value(10, 400))
                        for key, line in [('cash', 1), ('currentAssets', 50), ('currentLiabilities', 150),
                                          ('longTerm', 175)]:
                            self.assertEqual(r[key], None if r['balanceGap'] else value(10, line))
                        interest = [value(402, i) for i in (6, 10, 12) if value(402, i) is not None]
                        self.assertEqual(r['capitalInterest'], sum(interest) if interest else None)
                        grants = [*range(70, 81), 184, 187, 190, 193, 196, 199, 208, 211, 214, 293, 296, 299]
                        other = [*range(1, 22), 50, 51, 90, 120, 121, 122, 123,
                                 *range(131, 142), *range(150, 160), 510]
                        self.assertEqual(r['grantMismatch'], (value(37, 90) or 0) != sum(value(37, n) or 0 for n in grants))
                        self.assertEqual(r['otherMismatch'], value(37, 100) != sum(value(37, n) or 0 for n in other))
                        total = sum(value(group, 11) or 0 for group in groups)
                        self.assertEqual(r['discharges'], total if year < 2019 else value(270, 211))
                        self.assertEqual(r['dischargeGap'], None if year < 2019 else total - value(270, 211))
