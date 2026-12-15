"""Compare support scenarios with independent NY ICR CSV extractions.

Run python -B -m tests.check_support /private/icr-annual after preparing the
local archives. No downloads, new files, warehouse or model dependencies.
"""
import argparse
from collections import Counter
import csv
from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess
from zipfile import ZipFile


ROOT = Path(__file__).resolve().parents[1]
# Independent release membership only. No financial values are read from
# the warehouse. SHA-256 of LF-joined sorted "year,certificate" entries from
# SELECT DISTINCT year, certificate FROM icr JOIN sites USING (certificate).
# This protects suffix changes such as 2238700H going to 2238700C in 2024.
COHORT = '69091e9b99d5af87a85755cb0560f2d2280fe577401dc50d4140fa79fb72b8ce'
NUMBERS = ('operating', 'income', 'aid', 'adjusted', 'gap')


def index(rows):
    observed = {}
    for r in rows:
        year, cert = r['year'], r['cert']
        if type(year) is not int or not re.fullmatch(r'\d{7}[HC]', cert):
            raise ValueError('Invalid year or certificate')
        if (year, cert) in observed:
            raise ValueError('More than one result per reporting certificate')
        values = tuple(r[name] for name in NUMBERS)
        if any(x is not None and type(x) is not int for x in values):
            raise ValueError('Expected exact integer dollars or null')
        observed[year, cert] = values
    member_ids = '\n'.join(f'{y},{c}' for y, c in sorted(observed))
    if len(observed) != 1883 or sha256(member_ids.encode()).hexdigest() != COHORT:
        raise ValueError('Reporting cohort has changed')
    return observed


def extract(raw, year, cert):
    # Filter the two numeric classes before parsing. Ignore mixed text
    # exhibits, never silently accept a second value for a financial cell.
    prefix = f'{cert[:7]},{year},'.encode()
    picked = (row.decode('latin1') for row in raw.splitlines()
              if row.startswith((prefix + b'285,', prefix + b'37,')))
    service, other = {}, {}
    for row in csv.reader(picked):
        section = service if row[2] == '285' else other
        field = int(row[3])
        if field in section or not re.fullmatch(r'-?\d+', row[4]):
            raise ValueError(f'Invalid source cell in {year} {cert}')
        section[field] = int(row[4])
    return service, other


def amounts(service, other, year, checks):
    net = service[1] - service[2]
    revenue = net + other[100]
    expense = service[6]
    operating = revenue - expense
    income = operating - other.get(204, 0)
    if ((net, net-expense, operating, income)
            != (service[5], service[7], other[960], other[205])):
        raise ValueError('Unbalanced income statement')

    # Check the detailed ties separately. Missing component lines count
    # as zero only when reconstructing a reported subtotal.
    grants = sum(other.get(n, 0) for n in (*range(70, 81), *range(184, 200, 3),
                                         208, 211, 214, 293, 296, 299))
    details = sum(other.get(n, 0) for n in (*range(1, 22), 50, 51, 90,
                                           *range(120, 124), *range(131, 142),
                                           *range(150, 160), 510))
    grant_error = grants != other.get(90, 0)
    other_error = details != other[100]
    checks['grant_discrepancies'] += int(grant_error)
    checks['other_discrepancies'] += int(other_error)

    # Recompute signed program amounts from inpatient and outpatient
    # entries, without using the published program totals as inputs.
    identified = 0
    for first, total in ((2014, 193), (2016, 196)):
        if year >= first:
            split = other.get(total-2, 0) + other.get(total-1, 0)
            if split != other.get(total, 0):
                raise ValueError('Inpatient and outpatient grant split does not tie')
            identified += split
    aid = (identified if not grant_error and not other_error
           and 0 < identified <= grants else None)
    remaining = revenue - (aid or 0)
    if min(revenue, remaining) <= 0:
        checks['invalid_revenue'] += 1
        return operating, income, None, None, None
    adjusted = remaining - expense
    gap = max(0, expense - remaining)
    if aid is not None and year == 2024:
        checks['recipients'] += 1
        checks['disclosed_usd'] += aid
        checks['crossings'] += int(operating >= 0 > adjusted)
        checks['existing_deficits'] += int(operating < 0)
        checks['reported_gap_usd'] += max(0, -operating)
        checks['withdrawal_gap_usd'] += gap
    return operating, income, aid, adjusted, gap


def verify(folder, rows):
    observed = index(rows)
    pins = json.loads((ROOT / 'config/ny_icr_payers.json').read_bytes())
    checks = Counter()
    for year in range(2010, 2025):
        pin = pins[str(year)]
        archive = folder / pin['file']
        if sha256(archive.read_bytes()).hexdigest() != pin['sha256']:
            raise ValueError(f'Source revision for {year}')
        with ZipFile(archive) as reports:
            names = Counter(reports.namelist())
            for (y, cert), got in observed.items():
                if y != year:
                    continue
                name = f'{year}_{cert[:7]}_ICR_Audited.csv'
                if names[name] != 1:
                    raise ValueError(f'Unexpected source membership for {name}')
                expected = amounts(*extract(reports.read(name), year, cert), year, checks)
                if got != expected:
                    raise ValueError(f'{year} {cert}: got {got}, expected {expected}')
    if checks != Counter(grant_discrepancies=1, other_discrepancies=12,
                         invalid_revenue=2, recipients=23, crossings=6,
                         existing_deficits=7, disclosed_usd=190495883,
                         reported_gap_usd=304597808, withdrawal_gap_usd=450892460):
        raise ValueError(f'Review count or dollar changes: {dict(checks)}')
    print('Verified', len(observed), 'filing-years and linked 2024 scenario totals.')
    print(json.dumps(checks, sort_keys=True))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    parser.add_argument('--rows', type=Path, help='Optional saved browser-engine JSON')
    args = parser.parse_args()
    export = (args.rows.read_bytes() if args.rows else
              subprocess.check_output(['node', 'tests/support_rows.cjs'], cwd=ROOT))
    verify(args.folder, json.loads(export))
