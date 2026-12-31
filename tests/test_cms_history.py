"""Offline synthetic CMS records exercise integrity, exposure, and issuer boundaries."""
import csv
import datetime as dt
import importlib.util
import io
import json
import tempfile
import unittest
from unittest.mock import patch
from decimal import Decimal
from pathlib import Path

from census_explorer import cms_history as cms


def fields(report='17', state='NY', **override):
    return {
        'State Code': state, 'Provider CCN': '001234', 'rpt_rec_num': report,
        'Hospital Name': 'Example, Unit', 'Fiscal Year Begin Date': '07/01/2023',
        'Fiscal Year End Date': '06/30/2024', 'Net Patient Revenue': '8000',
        'Net Income': '-91', 'Cash on Hand and in Banks': '0', 'FTE - Employees on Payroll': '1.2',
        **override,
    }


def fixture(*rows):
    f = io.StringIO(newline='')
    csv_rows = csv.DictWriter(f, fieldnames=[*sorted(cms.IDENTITY), *cms.MEASURES.values()])
    csv_rows.writeheader()
    csv_rows.writerows(rows)
    return f.getvalue().encode('utf-8-sig')


class HistoryTests(unittest.TestCase):
    catalog = json.loads(cms.SOURCES.read_bytes())
    meta = catalog['sources']['2023']

    def test_catalog_is_annual_and_official(self):
        self.assertEqual(set(self.catalog['sources']), set(cms.REVIEW))
        self.assertEqual(sum(r['rows'] for r in cms.REVIEW.values()), 2853)
        self.assertEqual(cms.REVIEW['2024']['sha256'], cms.HCRIS_SHA)
        self.assertEqual(set(self.catalog['sources']), {str(i) for i in range(2011, 2025)})
        for yr, item in self.catalog['sources'].items():
            self.assertTrue(item['url'].startswith('https://data.cms.gov/sites/default/files/'))
            self.assertTrue(item['url'].endswith('/CostReport_'+yr+'_Final.csv'))
        self.assertEqual(self.catalog['sources']['2024']['url'], cms.REVIEWED_2024['url'])

    def test_only_exact_reviewed_prior_periods(self):
        for y, rid, ccn, a, b in cms.PRIOR_PERIODS:
            dates = [dt.date.fromisoformat(x) for x in [a,b]]
            digest = cms.REVIEW[str(y)]['sha256']
            self.assertTrue(cms.prior_period(y, rid, ccn, *dates, digest))
            self.assertFalse(cms.prior_period(y, rid, ccn, *dates, '0'*64))
            self.assertFalse(cms.prior_period(y, rid+'1', ccn, *dates, digest))

    def test_identity_dates_missingness_and_scope(self):
        raw = fixture(fields(), fields('18', **{'Fiscal Year End Date': '07/02/2023'}),
                      fields('19', state='VT'))
        rows, stats = cms.parse(raw, 2023, self.meta)
        self.assertEqual((stats['national_rows'], stats['rows'], stats['ccn_count']), (3, 2, 1))
        self.assertEqual(stats['multiple_report_ccns'], 1)
        self.assertEqual(stats['irregular_periods'], 1)
        self.assertEqual(stats['ending_outside_vintage'], 1)
        self.assertEqual(rows[0]['period_days'], 366)
        self.assertEqual(rows[0]['ccn'], '001234')
        self.assertEqual(rows[0]['cash'], 0)
        self.assertIsNone(rows[0]['assets'])
        self.assertEqual(rows[0]['income'], -91)
        self.assertEqual(rows[0]['fte'], Decimal('1.2'))
        self.assertEqual(rows[1]['period_days'], 2)
        self.assertEqual(rows[0]['source_sha256'], cms.sha(raw))

    def test_corrupt_inputs_fail_closed(self):
        invalid = [fixture(fields(), fields()), fixture(fields(state='MA')),
                   fixture(fields(**{'Provider CCN':'12'})),
                   fixture(fields(**{'Fiscal Year End Date':'06/30/2023'})),
                   fixture(fields(**{'Net Income':'1.00004'})),
                   fixture(fields(**{'Net Income':'NaN'})),
                   fixture(fields()).replace(b'Net Income,', b'Unexpected,'),
                   fixture(fields())+b'partial,record\n']
        for data in invalid:
            with self.subTest(sha=cms.sha(data)), self.assertRaises(ValueError):
                cms.parse(data, 2023, self.meta)
        with self.assertRaises(ValueError):
            cms.parse(fixture(fields()), 2019, self.meta)

    @unittest.skipUnless(importlib.util.find_spec('pyarrow'), 'optional PyArrow dependency')
    def test_publication_requires_review_and_roundtrip(self):
        import pyarrow.parquet as pq
        asof = dt.datetime(2026, 12, 13, tzinfo=dt.timezone.utc)
        with tempfile.TemporaryDirectory() as directory, patch.object(cms, 'utc_now', return_value=asof):
            base = Path(directory)
            path = base/'CostReport_2023_Final.csv'
            pins, dest = base/'reviewed.json', base/'panel'
            path.write_bytes(fixture(fields()))
            with self.assertRaisesRegex(ValueError, 'Unreviewed'):
                cms.build(dest, inputs=base)
            pin = dict(url=self.meta['url'], sha256=cms.sha(path.read_bytes()),
                       retrieved_utc='2026-11-02T00:00:00+00:00')
            pins.write_text('{"2023": {}, "2023": {}}')
            with self.assertRaisesRegex(ValueError, 'Duplicate JSON'):
                cms.build(dest, inputs=base, pins=pins)
            for bad in ({'url':'https://example.org'}, {'sha256':'0'*64},
                        {'retrieved_utc':'2027-11-02T00:00:00+00:00'},
                        {'retrieved_utc':'2020-11-02T00:00:00+00:00'}):
                pins.write_text(json.dumps({'2023': {**pin, **bad}}))
                with self.assertRaises(ValueError):
                    cms.build(dest, inputs=base, pins=pins)
                self.assertFalse(dest.exists())
            pins.write_text(json.dumps({'2023': pin}))
            m = cms.build(dest, inputs=base, pins=pins)
            table = dest/'cms_reports.parquet'
            self.assertEqual(m['files'][table.name], cms.sha(table.read_bytes()))
            self.assertEqual(m['sources']['2023']['rows'], 1)
            self.assertIn('2024', m['omitted_editions'])
            r, = pq.read_table(table).to_pylist()
            self.assertEqual(r['fiscal_start'], dt.date(2023, 7, 1))
            self.assertEqual(r['npr'], Decimal('8000'))
            with self.assertRaises(FileExistsError):
                cms.build(dest, inputs=base, pins=pins)
            earlier = self.catalog['sources']['2022']
            previous = base/'CostReport_2022_Final.csv'
            previous.write_bytes(fixture(fields(**{'Fiscal Year Begin Date':'07/01/2022',
                                                  'Fiscal Year End Date':'06/30/2023'})))
            other = dict(pin, url=earlier['url'], sha256=cms.sha(previous.read_bytes()))
            pins.write_text(json.dumps({'2022':other, '2023':pin}))
            with self.assertRaisesRegex(ValueError, 'repeated New York report'):
                cms.build(base/'combined', inputs=base, pins=pins)
            previous.write_bytes(fixture(fields('40', **{'Fiscal Year Begin Date':'07/01/2022',
                                                        'Fiscal Year End Date':'06/30/2023'})))
            other['sha256'] = cms.sha(previous.read_bytes())
            pins.write_text(json.dumps({'2022':other, '2023':pin}))
            self.assertEqual(cms.build(base/'combined', inputs=base, pins=pins)['rows'], 2)
