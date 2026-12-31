import csv
import json
from pathlib import Path
import unittest

from census_explorer.osc_payments import cents, row, VENDORS

ROOT = Path(__file__).resolve().parents[1]/'docs/platform/evidence'


def data(name):
    with (ROOT/(name+'.csv')).open(encoding='utf8', newline='') as f:
        return list(csv.DictReader(f))


class TestEvidence(unittest.TestCase):
    def test_payments(self):
        self.assertEqual(cents('-1.02'), -102)
        with self.assertRaises(ValueError):
            cents('2.001')
        record = VENDORS[0]+'\tHospital\t03/31/2025\tAgency\tVoucher\t1.00\tPurpose\t'
        self.assertEqual(row(record, 2024)[5], 100)
        with self.assertRaises(ValueError):
            row(record, 2025)
        sources = json.loads((ROOT/'state_archives.json').read_bytes())
        self.assertEqual(sum(x['rows'] for x in sources), 23254539)
        totals = data('state_payments')
        self.assertEqual({r['osc_vendor'] for r in totals}, set(VENDORS))
        self.assertEqual(sum(int(r['rows']) for r in totals), 74203)
        for item in sources:
            group = [r for r in totals if int(r['sfy_start']) == item['year']]
            self.assertEqual(sum(int(r['rows']) for r in group), item['selected'])
            self.assertEqual(sum(int(r['all_purposes_cents']) for r in group), item['cents'])

    def test_provenance(self):
        sources = data('retrievals')
        keys = {r['source'] for r in sources}
        self.assertEqual(len(keys), len(sources))
        docs = data('cms_decisions')
        self.assertEqual(len({r['sha256'] for r in docs}), 36)
        self.assertEqual(sum(r['approval'] != r['letter_date'] for r in docs), 1)
        for r in sources+docs+data('reviewed_pdf'):
            self.assertRegex(r['sha256'], '^[a-f0-9]{64}$')
            self.assertTrue(r['url'].startswith('https://'))
            self.assertGreater(int(r['bytes']), 0)
        audits = data('audit_index')
        self.assertEqual(sum('GSAFAC' in r['source'] for r in audits), 51)
        for r in audits:
            self.assertIn(r['source'], keys)
            for k, pages in r.items():
                if k.endswith('_pages') and k != 'pdf_pages':
                    self.assertTrue(all(1 <= int(i) <= int(r['pdf_pages']) for i in pages.split()))
        rates = data('ny_mmc_addons')
        self.assertEqual(len(rates), 422)
        self.assertEqual(len({tuple(r[k] for k in ('source','sheet','row','column')) for r in rates}), 422)
        self.assertTrue(all(r['source'] in keys and float(r['addon_usd']) > 0 for r in rates))

    def test_financial_identities(self):
        forms = data('irs990')
        self.assertEqual(len(forms), 240)
        self.assertEqual(len({(r['ein'], r['tax_prd']) for r in forms}), len(forms))
        for r in forms:
            self.assertEqual(int(r['totassetsend'])-int(r['totliabend']), int(r['totnetassetend']))
            self.assertEqual(int(r['totrevenue'])-int(r['totfuncexpns']), int(r['revenue_less_expense_usd']))
        rows = data('statement_extracts')
        self.assertEqual({r['key'] for r in rows}, {r['key'] for r in data('reviewed_pdf')})
        for year, vapap in [('2024', 0), ('2025', 186000000)]:
            v = {r['measure']: int(r['usd']) for r in rows if r['fy'] == year and 'GSAFAC' in r['key']}
            self.assertEqual(v['operating_revenue_support']-v['operating_expenses'], v['operating_result'])
            self.assertEqual(v['vapap_received_recognized'], vapap)
            self.assertLessEqual(vapap+v['vap_recognized']+v['nyher_recognized'], v['grant_revenue'])
