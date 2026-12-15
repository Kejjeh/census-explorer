"""Synthetic controls for eligible products, case amounts and exact-service matching."""
from io import BytesIO, StringIO
import csv
import unittest

from census_explorer.contracts import broad, common, extract


def disclosure(labels, rows):
    buf = StringIO()
    writer = csv.writer(buf)
    writer.writerow(['name'])
    writer.writerow(['Test', '6/10/2026', '3.0.0', '', '', '5151001H'])
    keys = ['description', 'code|1', 'code|1|type', 'code|2', 'code|2|type',
            'code|3', 'code|3|type', 'modifiers', 'setting', 'unit', 'drug']
    for label in labels:
        prefix = 'standard_charge|' + label + '|Commercial|'
        keys.extend([prefix + 'negotiated_dollar', prefix + 'negotiated_percentage',
                     prefix + 'negotiated_algorithm', '', '', '', '', prefix + 'methodology',
                     'additional_payer_notes|' + label + '|Commercial'])
    writer.writerow(keys + ['additional_generic_notes', 'billing_class'])
    for code, revenue, amount, kind, note, percentage in rows:
        inpatient = len(code) == 3
        service = ['Test', code, 'MS-DRG' if inpatient else 'CPT', revenue, 'RC', '', '', '',
                   'inpatient' if inpatient else 'outpatient', '', '']
        entry = [amount, percentage, '', '', '', '', '', kind, note]
        writer.writerow(service + entry * len(labels) + ['', 'facility'])
    return extract(BytesIO(buf.getvalue().encode()), 'Test', '6/10/2026')


class ContractTests(unittest.TestCase):
    def test_payer_allowlist_and_terms(self):
        ip, _ = disclosure(['Aetna', 'HealthFirst Essential Plan 1/2', 'Unknown'], [
            ('001', '120', '10.99', 'case rate', '', ''),
            ('002', '120', '100', 'per diem', '', ''),
            ('003', '120', '10', 'case rate', 'Conditional', ''),
            ('004', '120', '10', 'case rate', '', '90'),
            ('998', '120', '10', 'case rate', '', ''),
        ])
        self.assertEqual(ip, {'001': [None, 0, 1099]})

    def test_ambiguous_case_or_columns(self):
        row = ('001', '120', '10', 'case rate', '', '')
        for labels, rows in [(['Aetna', 'Aetna'], [row]), (['Aetna'], [row, row])]:
            with self.assertRaises(ValueError):
                disclosure(labels, rows)

    def test_padded_revenue_code_must_agree(self):
        row = ('11010', '450', '23', 'fee schedule', '', '')
        same = ('11010', '0450', '23', 'fee schedule', '', '')
        _, a = disclosure(['Aetna'], [row, same])
        _, b = disclosure(['Aetna'], [same])
        self.assertEqual(common([a, b, a]), [['11010', '0450', 0, 1, 2300, 2300, 2300]])
        for price, method in [('22', 'fee schedule'), ('23', 'case rate'), ('', 'fee schedule')]:
            _, c = disclosure(['Aetna'], [row, ('11010', '0450', price, method, '', '')])
            self.assertEqual(common([a, b, c]), [])
        _, c = disclosure(['Aetna'], [('11010', '0450', '23', 'case rate', '', '')])
        self.assertEqual(common([a, b, c]), [])
        self.assertEqual(common([a, b, {}]), [])

    def test_pooled_charges_and_component_guards(self):
        self.assertIsNone(broad({}))
        self.assertEqual(broad({307: 400, 352: 300}), 2500)
        self.assertEqual(broad({307: 400, 352: 300, 304: 100}), 4000)
        self.assertEqual(broad({303: 100, 203: 100}), 0)
        self.assertIsNone(broad({307: 100, 352: 101, 304: 100}))
        self.assertIsNone(broad({303: 100, 350: -2}))
