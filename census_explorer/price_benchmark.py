"""Rebuild the reviewed New York price summaries offline from pinned public sources."""
import argparse
from collections import Counter, defaultdict
import csv
from decimal import Decimal, ROUND_HALF_UP
from hashlib import sha256
import io
import json
from pathlib import Path
from zipfile import ZipFile, is_zipfile

from .payer_revenue import PINS, fields, reconcile

ROOT = Path(__file__).resolve().parents[1]
SOURCES = ROOT / 'config' / 'ny_benchmark_sources.json'
# First 11 by distinct NY provider coverage among linked CCNs, plus the existing Atlas example.
CODES = ('871', '291', '193', '177', '872', '690', '641', '189', '698', '683', '689', '470')
CAMPUSES = {
    'prices': ('245', 'Stony Brook University Hospital', '6/10/2026'),
    'prices_southampton': ('889', 'Stony Brook Southampton Hospital', '6/17/2026'),
    'prices_eastern': ('891', 'Stony Brook Eastern Long Island Hospital', '6/10/2026'),
}
MA_NOTE = 'Percent of Medicare Reimbursement + Reimbursement Rate 100.00'
MA_PAYERS = ('Aetna', 'ElderPlan', 'Empire Blue Cross Blue Shield')
LABEL = 'Commercial'


def check(path, pin):
    if path.stat().st_size != pin['bytes'] or sha256(path.read_bytes()).hexdigest() != pin['sha256']:
        raise ValueError('Unreviewed input ' + path.name)


def cents(x):
    v = Decimal(x)
    if not v.is_finite() or not 0 < v < 10_000_000:
        raise ValueError('Out-of-range payment')
    return int((v * 100).quantize(Decimal(1), rounding=ROUND_HALF_UP))


def medicare(rows, linked):
    """One row per provider and exact MS-DRG. Keep all NY providers for state comparisons."""
    seen, providers, labels, universe = set(), {}, {}, set()
    coverage = Counter()
    for r in rows:
        if r['Rndrng_Prvdr_State_Abrvtn'] != 'NY':
            continue
        ccn, code, n = r['Rndrng_Prvdr_CCN'], r['DRG_Cd'], int(r['Tot_Dschrgs'])
        if (ccn, code) in seen or not ccn.isdigit() or len(ccn) != 6 or n < 11:
            raise ValueError('Invalid or repeated NY claim group')
        seen.add((ccn, code))
        universe.add(ccn)
        if ccn in linked:
            coverage[code] += 1
        if code not in CODES:
            continue
        if labels.setdefault(code, r['DRG_Desc']) != r['DRG_Desc']:
            raise ValueError('Conflicting DRG descriptions')
        # Average total allowed dollars include third-party and beneficiary liabilities.
        total, program = cents(r['Avg_Tot_Pymt_Amt']), cents(r['Avg_Mdcr_Pymt_Amt'])
        if program > total:
            raise ValueError('Medicare amount exceeds total')
        providers.setdefault(ccn, {})[code] = [n, total, program]
    counts = dict(groups=len(seen), providers=len(universe), linked=len(universe & linked),
                  selected=sum(map(len, providers.values())), selectedLinked=len(linked & providers.keys()))
    return providers, labels, counts, coverage


def realization(a):
    """Cents per charge dollar in hundredths of a cent, separately by payer."""
    def ratio(pairs):
        parts = [(a.get(g, 0), a.get(d, 0)) for g, d in pairs]
        gross = sum(g for g, _ in parts)
        if gross <= 0 or any(not 0 <= d <= g for g, d in parts):
            return None
        return round(10000 * (gross - sum(d for _, d in parts)) / gross)
    return [ratio(((303, 203), (304, 350), (308, 353))), ratio(((301, 202),))]


def filings(db, archive):
    pin = json.loads(PINS.read_bytes())['2024']
    check(archive / pin['file'], pin)
    out, seen, failed = {}, set(), Counter()
    with ZipFile(archive / pin['file']) as z:
        if len(set(z.namelist())) != len(z.namelist()):
            raise ValueError('Repeated filing')
        for cert, report, net, gross in db.execute("""select certificate, report, net, gross
                from icr where year=2024 and certificate in (select certificate from sites)""").fetchall():
            if cert in seen or report != f'2024_{cert[:7]}_ICR_Audited.csv':
                raise ValueError('Ambiguous filing')
            seen.add(cert)
            a = fields(z.read(report), cert[:7], 2024)
            status = reconcile(a, net, gross)
            if isinstance(status, str):
                failed[status] += 1
                continue
            out[cert] = realization(a)
    return out, dict(eligible=len(seen), excluded=dict(failed))


def unique(values):
    return next(iter(values)) if len(values) == 1 else None


def posted(row, index):
    """Return a dollar-and-terms tuple only for standalone, literal cents values."""
    s = row[index]
    if not s or any(row[index + 1:index + 3]):
        return None
    v = cents(s)
    if v != Decimal(s) * 100:
        raise ValueError('Unexpected price precision')
    return v, row[index + 7], row[index + 8]


def reference(prices):
    """Require agreement between all three 100%-Medicare disclosures for this same DRG."""
    refs = [unique(prices.get((payer, 'Medicare Advantage'), set())) for payer in MA_PAYERS]
    if not all(r and r[1:] == ('other', MA_NOTE) for r in refs):
        return None
    for (_, plan), rows in prices.items():
        if plan == 'Medicare Advantage' and any(r and r[2] == MA_NOTE for r in rows):
            v = unique(rows)
            if not v or v[1] != 'other':
                return None
            refs.append(v)
    return unique({r[0] for r in refs})


def read_prices(raw, name, date):
    rows = csv.reader(io.TextIOWrapper(raw, encoding='utf-8-sig'))
    next(rows)
    meta = next(rows)
    if [s.strip() for s in meta[:3]] != [name, date, '3.0.0'] or meta[5] != '5151001H':
        raise ValueError('Unexpected campus or date')
    keys = next(rows)
    if (keys[1:5] != ['code|1', 'code|1|type', 'code|2', 'code|2|type'] or keys[7:9] != ['modifiers', 'setting']
            or keys[-2:] != ['additional_generic_notes', 'billing_class']):
        raise ValueError('Unexpected MRF format')
    columns = {}
    for i, k in enumerate(keys):
        if not k.endswith('|negotiated_dollar'):
            continue
        _, payer, plan, _ = k.split('|')
        if plan not in (LABEL, 'Medicare Advantage'):
            continue
        prefix = f'standard_charge|{payer}|{plan}|'
        if ((payer, plan) in columns or keys[i + 1] != prefix + 'negotiated_percentage'
                or keys[i + 2] != prefix + 'negotiated_algorithm' or keys[i + 7] != prefix + 'methodology'
                or keys[i + 8] != f'additional_payer_notes|{payer}|{plan}'):
            raise ValueError('Unexpected MRF plan columns')
        columns[payer, plan] = i
    hits = defaultdict(lambda: defaultdict(set))
    for r in rows:
        if len(r) != len(keys):
            raise ValueError('Malformed MRF row')
        if r[7] or r[-1] != 'facility':
            continue
        if ((r[2] == 'MS-DRG' and r[8] == 'inpatient' and r[1] in CODES)
                or (r[2], r[8], r[1]) == ('CPT', 'outpatient', '70551')):
            if r[-2] or (r[2] == 'MS-DRG' and r[3:5] != ['120', 'RC']):
                raise ValueError('Review generic terms or revenue code')
            for pair, index in columns.items():
                hits[r[1]][pair].add(posted(r, index))
    for code, expected in [('470', (447100, 'per diem', '')), ('70551', (232800, 'other', 'Per Unit'))]:
        if unique(hits[code]['Cigna', LABEL]) != expected:
            raise ValueError('Review Cigna unit correction')
    out = {}
    for code in CODES:
        prices = hits[code]
        # Conditional caps and lesser-of clauses are not standalone prices.
        cases = {p: v[0] for (p, t), records in prices.items()
                 if t == LABEL and (v := unique(records)) and v[1:] == ('case rate', '')}
        if cases:
            out[code] = [reference(prices), cases]
    return out


def stony(folder):
    out = {}
    for source, (site, name, date) in CAMPUSES.items():
        path = folder / source
        if is_zipfile(path):
            with ZipFile(path) as z:
                files = [f for f in z.namelist() if f.endswith('.csv') and '/' not in f]
                if len(files) != 1:
                    raise ValueError('Ambiguous file')
                with z.open(files[0]) as raw:
                    out[site] = read_prices(raw, name, date)
        else:
            with path.open('rb') as raw:
                out[site] = read_prices(raw, name, date)
    return out


def build(db, peers, archive):
    sources = json.loads(SOURCES.read_bytes())
    for name, pin in sources.items():
        check(peers / name, pin)
    sites = dict(db.execute('select pfi, ccn from sites').fetchall())
    if any(sites.get(site) != '330393' for site, _, _ in CAMPUSES.values()):
        raise ValueError('Stony Brook crosswalk changed')
    with (peers / 'medicare_ip').open(encoding='utf-8-sig', newline='') as raw:
        providers, labels, counts, coverage = medicare(csv.DictReader(raw), set(sites.values()))
    if set(CODES[:11]) != {code for code, _ in coverage.most_common(11)} or set(labels) != set(CODES):
        raise ValueError('Review DRG coverage')
    outcomes, filing_counts = filings(db, archive)
    payer = json.loads((ROOT / 'intelligence' / 'NY-hospital-payers.json').read_bytes())
    if set(payer['payerMix']) != set(outcomes):
        raise ValueError('ICR coverage changed')
    return dict(release=payer['release'], codes=CODES, labels=labels, providers=providers,
                claims=counts, realization=outcomes, filings=filing_counts, contracts=stony(peers))


def main():
    import duckdb
    p = argparse.ArgumentParser(description=__doc__)
    for arg in ('warehouse', 'peers', 'icr', 'output'):
        p.add_argument(arg, type=Path)
    args = p.parse_args()
    if args.output.resolve().is_relative_to(ROOT):
        p.error('Review generated outputs outside the repository before release.')
    with duckdb.connect(str(args.warehouse), read_only=True) as db:
        data = build(db, args.peers, args.icr)
    raw = (json.dumps(data, sort_keys=True, separators=(',', ':'), allow_nan=False) + '\n').encode()
    with args.output.open('xb') as out:
        out.write(raw)
    print(data['claims'], data['filings'], len(raw), sha256(raw).hexdigest())


if __name__ == '__main__':
    main()
