"""Reconcile 2024 NY hospital certificate accounts to source totals, offline."""
import argparse
from collections import defaultdict, Counter
import csv
from datetime import datetime
from hashlib import sha256
import io
import json
from pathlib import Path
import re
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
PIN = ROOT / 'config/ny_icr_payers.json'
YEAR = 2024

# Class code and field in the 2024 dictionary. Sparse secondary amounts stay null.
FIELDS = {
    'gross': (285, 1), 'allowances': (285, 2), 'net': (285, 5),
    'expense': (285, 6), 'result': (285, 7), 'other': (37, 100),
    'operating': (37, 960), 'deduction': (37, 204), 'income': (37, 205),
    'grants': (37, 90), 'gifts': (37, 120), 'investment': (37, 123),
    'unrealized': (37, 510), 'phe': (37, 141),
    'afsRevenue': (310, 120), 'afsExpense': (310, 140), 'afsResult': (310, 190),
    'cash': (10, 1), 'currentAssets': (10, 50), 'assets': (10, 100),
    'currentLiabilities': (10, 150), 'longTerm': (10, 175),
    'liabilities': (10, 177), 'balanceTotal': (10, 200), 'fundBalance': (10, 400),
    'salaries': (40, 960), 'fringe': (39, 960), 'serviceOther': (41, 960),
    'serviceCost': (42, 960), 'fte': (255, 960),
    'ipGross': (305, 28), 'opGross': (306, 28), 'allGross': (307, 28),
    'discharges': (270, 211),
    'depreciation': (54, 1), 'capex': (54, 6), 'capitalPrincipal': (54, 7),
    'interest1': (402, 6), 'interest2': (402, 10), 'interest3': (402, 12),
    'start': (340, 2000), 'end': (343, 2000), 'ccn': (340, 300),
}
KEYS = {(str(g), str(k)): name for name, (g, k) in FIELDS.items()}
SPARSE = ('fringe', 'opGross', 'grants', 'gifts', 'investment', 'unrealized', 'phe',
          'deduction', 'depreciation', 'capitalPrincipal', 'capex', 'interest1',
          'interest2', 'interest3', 'fte')
BASE = ('gross', 'net', 'expense', 'result', 'assets', 'liabilities')


def extract(raw, cert):
    a = dict.fromkeys(FIELDS)
    for row in csv.reader(io.TextIOWrapper(io.BytesIO(raw), encoding='cp1252', newline='')):
        name = KEYS.get(tuple(row[2:4]))
        if not name:
            continue
        if row[:2] != [cert[:7], str(YEAR)] or len(row) != 6 or a[name] is not None:
            raise ValueError(f'{cert} invalid or duplicate field {name}')
        val = row[4]
        if name in ('start', 'end', 'ccn'):
            val = row[5] if val == 'null' else val
            if name != 'ccn':
                val = datetime.strptime(val.zfill(8), '%m%d%Y').date().isoformat()
            elif not re.fullmatch(r'\d{6}', val):
                raise ValueError(f'{cert} invalid provider')
        elif name == 'fte' and re.fullmatch(r'\d+(?:\.\d+)?', val):
            val = float(val)
        elif re.fullmatch(r'-?\d+', val):
            val = int(val)
        else:
            raise ValueError(f'{cert} bad amount {name}')
        a[name] = val
    missing = [k for k in FIELDS if k not in SPARSE and a[k] is None]
    if missing:
        raise ValueError(f'{cert} missing {missing}')
    return a


def reconcile(row):
    """Require exact dollar identities. No tolerance or rounding plugs."""
    a = dict(row)
    a['deductionReported'] = a['deduction'] is not None
    a['nonOperating'] = -(a.pop('deduction') or 0)
    checks = {
        'net': a['gross'] - a['allowances'],
        'result': a['net'] - a['expense'],
        'operating': a['result'] + a['other'],
        'income': a['operating'] + a['nonOperating'],
        'balanceTotal': a['assets'],
        'liabilities': a['currentLiabilities'] + a['longTerm'],
        'assets': a['liabilities'] + a['fundBalance'],
        'serviceCost': a['salaries'] + (a['fringe'] or 0) + a['serviceOther'],
        'allGross': a['ipGross'] + (a['opGross'] or 0),
        'gross': a['allGross'],
    }
    for key, value in checks.items():
        if value != a[key]:
            raise ValueError(f'{key} fails by {value - a[key]}')
    if a['start'] >= a['end'] or min(a[k] for k in
            ('gross', 'net', 'expense', 'serviceCost', 'ipGross', 'discharges')) <= 0:
        raise ValueError('Invalid period or denominator')
    a['otherResidual'] = a['other'] - sum(a[k] or 0 for k in
            ('grants', 'gifts', 'investment', 'unrealized', 'phe'))
    interest = [a.pop('interest' + str(i)) for i in (1, 2, 3)]
    a['capitalInterest'] = sum(x or 0 for x in interest) if any(x is not None for x in interest) else None
    for k in ('allGross', 'balanceTotal', 'opGross'):
        del a[k]
    return a


def cms_check(a, records, unique_link):
    if not unique_link:
        return 'identity'
    if len(records) != 1:
        return 'report'
    report, start, end, net, expense, service, income = records[0]
    if (start, end) != (a['start'], a['end']):
        return 'period'
    if (net, expense, service) != (a['net'], a['expense'], a['result']):
        return 'basis'
    if income is None or int(income) != income:
        return 'income'
    return {'report': report, 'gap': int(income) - a['income']}


def build(db, folder):
    pin = json.loads(PIN.read_bytes())[str(YEAR)]
    path = folder / pin['file']
    if sha256(path.read_bytes()).hexdigest() != pin['sha256']:
        raise ValueError('Review the 2024 ICR archive digest')
    dictionary = json.loads((PIN.parent / 'ny_icr_dictionary.json').read_bytes())[str(YEAR)]
    if sha256((folder / dictionary['file']).read_bytes()).hexdigest() != dictionary['sha256']:
        raise ValueError('Review the 2024 ICR dictionary and account definitions')
    cms = json.loads((PIN.parent / 'cms_review.json').read_bytes())[str(YEAR)]
    sources = db.execute("""SELECT source_sha256,count(*),count(DISTINCT ccn)
        FROM cms_history WHERE vintage_year=2024 GROUP BY source_sha256""").fetchall()
    if sources != [(cms['sha256'], cms['rows'], cms['ccn_count'])]:
        raise ValueError('Unverified or incomplete FY2024 CMS history')
    records, certs, ids = defaultdict(list), defaultdict(set), defaultdict(set)
    for ccn, *values in db.execute("""SELECT ccn,report_id,CAST(fiscal_start AS VARCHAR),
        CAST(fiscal_end AS VARCHAR),npr,expense,service_income,income
        FROM cms_history WHERE vintage_year=2024""").fetchall():
        records[ccn].append(values)
    for cert, ccn in db.execute('SELECT DISTINCT certificate,ccn FROM sites').fetchall():
        certs[ccn].add(cert)
        ids[cert].add(ccn)
    rows = db.execute("""SELECT certificate,report,gross,net,expense,result,assets,liabilities
        FROM icr WHERE year=2024 AND certificate IN (SELECT certificate FROM sites)
        ORDER BY certificate""").fetchall()
    out, used = {}, set()
    with ZipFile(path) as z:
        names = z.namelist()
        if len(names) != len(set(names)):
            raise ValueError('Duplicate archive member')
        for cert, name, *base in rows:
            if (not re.fullmatch(r'\d{7}[A-Z]', cert) or cert in out or name in used
                    or name != f'2024_{cert[:7]}_ICR_Audited.csv'):
                raise ValueError('Filing identity mismatch')
            used.add(name)
            a = reconcile(extract(z.read(name), cert))
            if [a[k] for k in BASE] != base:
                raise ValueError(f'{cert} warehouse mismatch')
            ccn = a.pop('ccn')
            unique = certs[ccn] == {cert} and ids[cert] == {ccn}
            a['cms'] = cms_check(a, records[ccn], unique)
            if isinstance(a['cms'], dict):
                a['cms']['ccn'] = ccn
            out[cert] = a
    if len(out) != 127:
        raise ValueError('Review linked certificate coverage')
    reports = sum(bool(re.fullmatch(r'2024_\d{7}_ICR_Audited\.csv', name)) for name in names)
    return {'year': YEAR, 'byCert': out, 'filings': reports}


def main():
    import duckdb
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('warehouse', type=Path)
    p.add_argument('archives', type=Path)
    p.add_argument('output', type=Path)
    args = p.parse_args()
    with duckdb.connect(str(args.warehouse), read_only=True) as db:
        payload = build(db, args.archives)
    with args.output.open('x', encoding='utf8', newline='\n') as dest:
        dest.write(json.dumps(payload, sort_keys=True, separators=(',', ':')) + '\n')
    all_rows = list(payload['byCert'].values())
    print(len(all_rows), 'reconciled of', payload['filings'], 'archive filings')
    print('CMS', Counter(a['cms'] if isinstance(a['cms'], str)
                         else 'gap' if a['cms']['gap'] else 'equal' for a in all_rows))


if __name__ == '__main__':
    main()
