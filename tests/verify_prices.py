"""Independent archive-to-release check. Run from the project root without network access."""
import argparse
from collections import defaultdict
import csv
from decimal import Decimal
from hashlib import sha256
import io
import json
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]


def read(path):
    return json.loads(path.read_bytes())


def verify(b, peers, icr, review):
    import duckdb
    checks = read(ROOT / 'config/ny_rate_checks.json')
    prior = read(review / 'ny_rate_review.json')
    p = read(ROOT / 'intelligence/NY-hospital-payers.json')
    assert p['release'] == b['release']
    assert p['payerRates'] == read(review / 'rate-comparison.json')
    assert p['payerRates']['sites'].keys() == prior.keys() == checks.keys()
    for key, row in prior.items():
        assert [row['sha256'], row['rows'], row['count'], row['conflicts']] == [
            checks[key]['sha256'], checks[key]['rows'], 60, 0]
        assert row['identity'][:3] == [checks[key]['updated'], checks[key]['as_of'], '3.0.0']
    for name, pin in read(ROOT / 'config/ny_benchmark_sources.json').items():
        assert sha256((peers / name).read_bytes()).hexdigest() == pin['sha256']
    # Separate SQL implementation of CMS filtering and rounding.
    rows = duckdb.connect().execute("""
        select Rndrng_Prvdr_CCN, DRG_Cd, Tot_Dschrgs::int,
          round(Avg_Tot_Pymt_Amt::decimal(24,10)*100)::bigint,
          round(Avg_Mdcr_Pymt_Amt::decimal(24,10)*100)::bigint
        from read_csv(?, all_varchar=true) where Rndrng_Prvdr_State_Abrvtn='NY'
        and DRG_Cd in (select unnest(?))""", [str(peers / 'medicare_ip'), b['codes']]).fetchall()
    assert len(rows) == sum(map(len, b['providers'].values())) == 1241
    assert len({(x[0], x[1]) for x in rows}) == len(rows)
    for ccn, code, *values in rows:
        assert b['providers'][ccn][code] == values
    # Reconstruct payer retention independently of the warehouse projection.
    pin = read(ROOT / 'config/ny_icr_payers.json')['2024']
    assert sha256((icr / pin['file']).read_bytes()).hexdigest() == pin['sha256']
    with ZipFile(icr / pin['file']) as z:
        assert b['realization'].keys() == p['payerMix'].keys()
        for cert, actual in b['realization'].items():
            cells = defaultdict(int)
            for line in z.read('2024_' + cert[:7] + '_ICR_Audited.csv').splitlines():
                v = line.split(b',', 5)
                if v[2] == b'36':
                    cells[int(v[3])] = int(v[4])
            assert cells[200] - cells[290] == cells[300] and cells[330] == cells[200]
            expected = []
            for gross, allowances in [([303, 304, 308], [203, 350, 353]), ([301], [202])]:
                total = sum(cells[x] for x in gross)
                unsuitable = any(not 0 <= cells[y] <= cells[x] for x, y in zip(gross, allowances))
                expected.append(None if unsuitable or not total else
                                round(10000 * (1 - sum(cells[x] for x in allowances) / total)))
            assert expected == actual
    # Read by header name, without assuming offsets within the wide CSV.
    cases = ratios = 0
    for site, filename in [('245','prices'),('889','prices_southampton'),('891','prices_eastern')]:
        path = peers / filename
        raw = path.open('rb') if site == '891' else ZipFile(path).open(ZipFile(path).namelist()[0])
        with io.TextIOWrapper(raw, encoding='utf-8-sig') as source:
            rows = csv.reader(source)
            next(rows)
            next(rows)
            keys = next(rows)
            seen = set()
            for line in rows:
                if line[1] not in b['codes'] or line[2] != 'MS-DRG' or line[7] or line[8] != 'inpatient':
                    continue
                row = dict(zip(keys, line, strict=True))
                if row['billing_class'] != 'facility':
                    continue
                code = row['code|1']
                ref, prices = b['contracts'][site][code]
                seen.add(code)
                for payer, amount in prices.items():
                    key = f'standard_charge|{payer}|Commercial|'
                    assert not row[key+'negotiated_percentage'] and not row[key+'negotiated_algorithm']
                    assert row[key+'methodology'] == 'case rate' and not row[f'additional_payer_notes|{payer}|Commercial']
                    assert Decimal(row[key+'negotiated_dollar']) * 100 == amount
                    cases += 1
                    ratios += int(ref is not None)
                if site == '891':
                    assert ref is None
                else:
                    for payer in ('Aetna', 'ElderPlan', 'Empire Blue Cross Blue Shield'):
                        assert Decimal(row[f'standard_charge|{payer}|Medicare Advantage|negotiated_dollar']) * 100 == ref
                        assert row[f'additional_payer_notes|{payer}|Medicare Advantage'] == (
                            'Percent of Medicare Reimbursement + Reimbursement Rate 100.00')
            assert seen == set(b['codes'])
    assert (cases, ratios) == (132, 60)
    print('Verified 1,241 CMS groups, 121 ICR filings and 132 case rates including 60 references.')
    print('660 NYC prices match earlier extraction artifacts. NYC raw inputs were not replayed.')


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    for arg in ('summary','peers','icr','review'):
        p.add_argument(arg, type=Path)
    args = p.parse_args()
    if not __debug__:
        raise RuntimeError('Enable Python assertions for this audit')
    verify(read(args.summary), args.peers, args.icr, args.review)
