"""Offline, unit-specific facility price comparisons and ICR charge realization."""
import argparse
from collections import defaultdict
import csv
from hashlib import sha256
import io
import json
from pathlib import Path
import re
from zipfile import ZipFile, is_zipfile

from .payer_revenue import PINS, fields, reconcile
from .price_benchmark import CAMPUSES, SOURCES, check, posted, realization, reference, unique

ROOT = Path(__file__).resolve().parents[1]
# Explicit inclusion by both label and product. Some 'Commercial' columns are public programs.
PLANS = (
    'Aetna', 'Aetna Gated', 'Aetna Non-Gated', 'Cigna', 'EmblemHealth GHI',
    'EmblemHealth HIP of NY', 'EmblemHealth HIP of NY Select Care', 'Oxford',
    'Oxford Freedom and Liberty', 'United Healthcare', 'United Healthcare Individual Exchange',
    'United Healthcare Options PPO',
)
METHODS = ('case rate', 'fee schedule')
PATTERN = re.compile(r'standard_charge\|([^|]+)\|([^|]+)\|negotiated_dollar')


def columns(keys):
    if (keys[1:9] != ['code|1', 'code|1|type', 'code|2', 'code|2|type', 'code|3',
                       'code|3|type', 'modifiers', 'setting'] or
            keys[-2:] != ['additional_generic_notes', 'billing_class']):
        raise ValueError('Unsupported service schema')
    out = {}
    for i, label in enumerate(keys):
        match = PATTERN.fullmatch(label)
        if not match:
            continue
        payer, product = match.groups()
        if product != 'Medicare Advantage' and (product != 'Commercial' or payer not in PLANS):
            continue
        prefix = f'standard_charge|{payer}|{product}|'
        if ((payer, product) in out or keys[i+1] != prefix + 'negotiated_percentage'
                or keys[i+2] != prefix + 'negotiated_algorithm'
                or keys[i+7] != prefix + 'methodology'
                or keys[i+8] != f'additional_payer_notes|{payer}|{product}'):
            raise ValueError('Ambiguous product schema')
        out[payer, product] = i
    return out


def eligible(row, i):
    # A second label, drug quantity, note or nonliteral amount cannot define this service.
    if any(row[5:7]+row[9:11]) or row[-2]:
        return None
    return posted(row, i)


def extract(raw, name, date):
    rows = csv.reader(io.TextIOWrapper(raw, encoding='utf-8-sig'))
    next(rows)
    meta = next(rows)
    if [v.strip() for v in meta[:3]] != [name, date, '3.0.0'] or meta[5] != '5151001H':
        raise ValueError('Unexpected MRF identity')
    header = next(rows)
    positions = columns(header)
    cases, visits = {}, defaultdict(set)
    for row in rows:
        if len(row) != len(header):
            raise ValueError('Malformed MRF record')
        if row[-1] != 'facility' or row[7]:
            continue
        code = row[1]
        if row[2] == 'MS-DRG' and row[8] == 'inpatient':
            if code in ('998', '999'):
                continue
            if (not re.fullmatch('[0-9]{3}', code) or code in cases
                    or row[3:5] != ['120', 'RC']):
                raise ValueError('Ambiguous inpatient key')
            records = {k: {eligible(row, i)} for k, i in positions.items()}
            amounts = {PLANS.index(p): amt[0] for (p, product), rates in records.items()
                       if product == 'Commercial' and (amt := unique(rates))
                       and amt[1:] == ('case rate', '')}
            # Sorted [reference cents, label index, case cents, ...].
            cases[code] = [reference(records), *[v for pair in sorted(amounts.items()) for v in pair]]
        elif row[2] == 'CPT' and row[8] == 'outpatient' and row[4] == 'RC':
            if not re.fullmatch('[0-9]{5}', code) or not re.fullmatch('[0-9]{3,4}', row[3]):
                continue
            for (payer, product), i in positions.items():
                if product != 'Commercial':
                    continue
                key = (code, row[3].zfill(4), PLANS.index(payer))
                v = eligible(row, i)
                visits[key].add((v[0], METHODS.index(v[1]), row[0].strip().upper())
                                if v and v[1] in METHODS and not v[2] and row[0].strip() else None)
    return {k: v for k, v in cases.items() if len(v) > 1}, visits


def common(visits):
    if len(visits) != 3:
        raise ValueError('Need all three campus disclosures')
    out = []
    for key in sorted(set.intersection(*(set(d) for d in visits))):
        prices = [unique(d[key]) for d in visits]
        if all(prices) and len({p[1:] for p in prices}) == 1:
            out.append([*key, prices[0][1], *(p[0] for p in prices)])
    return out


def broad(cells):
    gross = allowances = 0
    for g, a in ((303, 203), (304, 350), (308, 353), (307, 352)):
        x, y = cells.get(g, 0), cells.get(a, 0)
        if not 0 <= y <= x:
            return None
        gross += x
        allowances += y
    return round(10000 * (gross - allowances) / gross) if gross else None


def retention(db, icr, old):
    item = json.loads(PINS.read_bytes())['2024']
    path = icr / item['file']
    check(path, item)
    out = {}
    with ZipFile(path) as z:
        if len(z.namelist()) != len(set(z.namelist())):
            raise ValueError('Repeated report')
        for cert, report, net, gross in db.execute(
                'select certificate,report,net,gross from icr where year=2024 '
                'and certificate in (select certificate from sites)').fetchall():
            if report != f'2024_{cert[:7]}_ICR_Audited.csv' or cert in out:
                raise ValueError('Ambiguous ICR record')
            cells = fields(z.read(report), cert[:7], 2024)
            if isinstance(reconcile(cells, net, gross), str):
                continue
            if old[cert] != realization(cells):
                raise ValueError('Earlier realization differs')
            out[cert] = broad(cells)
    if out.keys() != old.keys():
        raise ValueError('ICR panel changed')
    return out


def build(db, peers, icr):
    sources = json.loads(SOURCES.read_bytes())
    old = json.loads((ROOT / 'intelligence/benchmarks.json').read_bytes())
    sites = dict(db.execute('select pfi, ccn from sites').fetchall())
    prices, visits = {}, []
    for source, (site, name, date) in CAMPUSES.items():
        if sites.get(site) != '330393':
            raise ValueError('Changed campus ID')
        path = peers / source
        check(path, sources[source])
        if is_zipfile(path):
            with ZipFile(path) as z:
                files = [f for f in z.namelist() if f.endswith('.csv') and '/' not in f]
                if len(files) != 1:
                    raise ValueError('Ambiguous MRF')
                with z.open(files[0]) as raw:
                    cases, outpatient = extract(raw, name, date)
        else:
            with path.open('rb') as raw:
                cases, outpatient = extract(raw, name, date)
        for code, (ref, amounts) in old['contracts'][site].items():
            legacy = cases[code]
            if legacy[0] != ref or {PLANS[i]: v for i, v in zip(legacy[1::2], legacy[2::2])} != amounts:
                raise ValueError('Legacy reference or case rate changed')
        prices[site] = cases
        visits.append(outpatient)
    return dict(release=old['release'], plans=PLANS, methods=METHODS,
                sites=list(prices), inpatient=prices, outpatient=common(visits),
                broad=retention(db, icr, old['realization']))


if __name__ == '__main__':
    import duckdb
    p = argparse.ArgumentParser(description=__doc__)
    for key in ('warehouse', 'peers', 'icr', 'output'):
        p.add_argument(key, type=Path)
    args = p.parse_args()
    if args.output.resolve().is_relative_to(ROOT):
        p.error('Write review products outside source control')
    with duckdb.connect(str(args.warehouse), read_only=True) as db:
        value = build(db, args.peers, args.icr)
    body = (json.dumps(value, sort_keys=True, separators=(',', ':'), allow_nan=False)+'\n').encode()
    with args.output.open('xb') as stream:
        stream.write(body)
    print(sha256(body).hexdigest(), len(body))
