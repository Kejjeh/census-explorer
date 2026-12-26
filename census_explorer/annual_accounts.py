"""Build signed, annual, linked NY ICR account summaries from local files only."""
import argparse
from collections import Counter
import csv
from datetime import datetime
from hashlib import sha256
import json
from pathlib import Path
import re

from .accounts import BASE, FIELDS, ROOT
from .funding import CONFIG, YEARS, checked_archive

COLUMNS = ('year net expense other operating income salaries fringe serviceCost discharges '
           'ipGross gross cash currentAssets currentLiabilities longTerm capex capitalPrincipal '
           'capitalInterest depreciation afsRevenue afsExpense afsResult start end fte phe '
           'balanceGap grantMismatch otherMismatch dischargeGap').split()
GRANTS = [*range(70, 81), 184, 187, 190, 193, 196, 199, 208, 211, 214, 293, 296, 299]
OTHER = [*range(1, 22), 50, 51, 90, *range(120, 124), *range(131, 142), *range(150, 160), 510]
OPTIONAL = {'fringe', 'opGross', 'cash', 'longTerm', 'deduction', 'depreciation',
            'capex', 'capitalPrincipal', 'interest1', 'interest2', 'interest3', 'phe', 'fte'}
EXHIBITS = {285: '26A', 37: '26A', 310: '28', 10: '23', 40: '11', 39: '11', 41: '11',
            42: '11', 255: '36', 305: '26', 306: '26', 307: '26', 270: '30', 54: '41',
            402: '40', 340: '1', 343: '1', 690: '1', 691: '1'}


def schema(archive, year):
    """Check vintage-specific dictionary addresses and discover Exhibit 32 service rows."""
    fields = {key: pair for key, pair in FIELDS.items()
              if key not in ('ccn', 'grants', 'gifts', 'investment', 'unrealized')}
    if year == 2010:
        fields.update(start=(690, 7), end=(691, 7))
    if year < 2019:
        fields.pop('discharges')
    if year < 2020:
        fields.pop('phe')
    names = {pair: key for key, pair in fields.items()}
    cells, service = set(), set()
    for name in archive.namelist():
        if not name.lower().endswith('.csv'):
            continue
        pat = rb'^"(\d+)","(\d+)","ICR - Exhibit (?:1|11|23|26|26A|27|28|30|32|36|40|41)",.*'
        for m in re.finditer(pat, archive.read(name), re.M):
            key = group, line = int(m[1]), int(m[2])
            if (key not in names and not (group == 37 and line in GRANTS + OTHER)
                    and not (group == 54 and 2 <= line <= 5) and line != 11):
                continue
            row = next(csv.reader([m[0].decode('cp1252')]))
            if key in names:
                if row[2] != 'ICR - Exhibit '+EXHIBITS[group]:
                    raise ValueError('Unexpected account dictionary exhibit')
            elif row[2] == 'ICR - Exhibit 32' and line == 11:
                if 'discharg' not in row[3].split(' - ', 1)[-1].lower():
                    continue
                if 'total' not in row[3].lower():
                    raise ValueError('Unexpected Exhibit 32 total')
                service.add(key)
            elif group != 37 and not (group == 54 and 2 <= line <= 5):
                continue
            if row[4] != ('T' if key == (340, 2000) else 'N') or key in cells:
                raise ValueError(f'Nonunique account dictionary cell {year} {key}')
            cells.add(key)
    if not set(names) <= cells or len(service) != 15 + int(year >= 2023) + int(year >= 2024):
        raise ValueError(f'Changed source scope in {year}: {set(names)-cells}, {len(service)} service lines')
    return fields, cells, service


def extract(raw, stem, year, spec):
    """Retain missing values except inside sparse source subtotal checks."""
    fields, cells, service = spec
    data = {}
    prefix = f'{stem},{year},'.encode()
    groups = b'|'.join(str(n).encode() for n in sorted({k[0] for k in cells}))
    pattern = rb'^\d+,\d{4},(' + groups + rb'),(\d+),([^,\r\n]*),([^,\r\n]*)'
    for m in re.finditer(pattern, raw, re.M):
        pair = int(m[1]), int(m[2])
        if pair not in cells:
            continue
        if not m[0].startswith(prefix) or pair in data:
            raise ValueError(f'Invalid or duplicate cell {stem} {year} {pair}')
        val = m[4].strip(b'"') if m[3] == b'null' else m[3]
        if pair in (fields['start'], fields['end']):
            data[pair] = datetime.strptime(val.decode().zfill(8), '%m%d%Y').date().isoformat()
        elif pair == fields['fte'] and re.fullmatch(rb'\d+(\.\d+)?', val):
            data[pair] = float(val)
        elif re.fullmatch(rb'-?\d+', val):
            data[pair] = int(val)
        else:
            raise ValueError(f'Non-numeric amount {year} {pair}')
    row = {k: data.get(v) for k, v in fields.items()}
    missing = [k for k, v in row.items() if v is None and k not in OPTIONAL]
    if missing:
        raise ValueError(f'Unreported fields {stem} {year} {missing}')
    total = sum(data.get(k, 0) for k in service)
    if year < 2019:
        row['discharges'] = total
    row['dischargeGap'] = total - row['discharges'] if year >= 2019 else None
    row['grantMismatch'] = data.get((37, 90), 0) != sum(data.get((37, n), 0) for n in GRANTS)
    row['otherMismatch'] = row['other'] != sum(data.get((37, n), 0) for n in OTHER)
    row['purchaseTotal'] = sum(data.get((54, i), 0) for i in range(2, 6))
    row['year'] = year
    return row


def reconcile(a):
    """Require signed flows to balance exactly and quarantine inconsistent balance sheets."""
    a = dict(a)
    if a['start'] >= a['end'] or min(a['gross'], a['ipGross'], a['discharges']) <= 0:
        raise ValueError('Invalid reporting period or volume denominator')
    required = {
        'net': a['gross'] - a['allowances'],
        'result': a['net'] - a['expense'],
        'operating': a['result'] + a['other'],
        'income': a['operating'] - (a['deduction'] or 0),
        'liabilities': a['currentLiabilities'] + (a['longTerm'] or 0),
        'balanceTotal': a['liabilities'] + a['fundBalance'],
        'serviceCost': a['salaries'] + (a['fringe'] or 0) + a['serviceOther'],
        'allGross': a['ipGross'] + (a['opGross'] or 0),
        'gross': a['allGross'],
        'purchaseTotal': a['capex'] or 0,
    }
    for k, amount in required.items():
        if a[k] != amount:
            raise ValueError(f'Failed reconciliation {k} by {a[k] - amount}')
    a['balanceGap'] = a['assets'] - a['balanceTotal']
    if a['balanceGap']:
        for k in ('cash', 'currentAssets', 'currentLiabilities', 'longTerm'):
            a[k] = None
    interest = [a['interest'+str(i)] for i in range(1, 4)]
    a['capitalInterest'] = sum(x or 0 for x in interest) if any(x is not None for x in interest) else None
    a.setdefault('phe', None)
    return [a[k] for k in COLUMNS]


def build(db, folder):
    reports, dictionaries = [json.loads((CONFIG / name).read_bytes())
                              for name in ('ny_icr_payers.json', 'ny_icr_dictionary.json')]
    if set(reports) != set(map(str, YEARS)) or reports.keys() != dictionaries.keys():
        raise ValueError('Review annual source coverage')
    [(release,)] = db.execute('SELECT DISTINCT release_id FROM sites').fetchall()
    output, counts = {}, Counter()
    for year in YEARS:
        rows = db.execute("""SELECT certificate,report,gross,net,expense,result,assets,liabilities
            FROM icr WHERE year=? AND certificate IN (SELECT certificate FROM sites)
            ORDER BY certificate""", [year]).fetchall()
        with checked_archive(folder, dictionaries[str(year)]) as z:
            spec = schema(z, year)
        with checked_archive(folder, reports[str(year)]) as z:
            seen = set()
            if not rows or len(set(z.namelist())) != len(z.namelist()):
                raise ValueError(f'Empty cohort or duplicate source member, {year}')
            for cert, name, *totals in rows:
                if (not re.fullmatch(r'\d{7}[A-Z]', cert) or cert[:7] in seen
                        or name != f'{year}_{cert[:7]}_ICR_Audited.csv'):
                    raise ValueError('Filing identity mismatch')
                seen.add(cert[:7])
                a = extract(z.read(name), cert[:7], year, spec)
                if [a[k] for k in BASE] != totals:
                    raise ValueError(f'Warehouse disagreement {year} {cert}')
                row = reconcile(a)
                output.setdefault(cert, []).append(row)
                counts['linked'] += 1
                for k in ('balanceGap', 'dischargeGap', 'grantMismatch', 'otherMismatch'):
                    counts[k] += int(bool(row[COLUMNS.index(k)]))
    if counts['linked'] != 1883:
        raise ValueError('Review linked historical filing scope')
    return {'release': release, 'version': 1, 'columns': COLUMNS, 'history': output}, counts


def main():
    import duckdb
    p = argparse.ArgumentParser(description=__doc__)
    for arg in ('warehouse', 'archives', 'output'):
        p.add_argument(arg, type=Path)
    args = p.parse_args()
    if args.output.resolve().is_relative_to(ROOT):
        p.error('Rebuild to an external directory for review first')
    with duckdb.connect(str(args.warehouse), read_only=True) as db:
        pack, counts = build(db, args.archives)
    raw = (json.dumps(pack, separators=(',', ':'), allow_nan=False)+'\n').encode()
    with args.output.open('xb') as dest:
        dest.write(raw)
    print(dict(counts), len(raw), sha256(raw).hexdigest())


if __name__ == '__main__':
    main()
