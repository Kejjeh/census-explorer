"""Independent check of published dollars against the underlying pinned public files.

python -B -m tests.verify_contracts PEER_INPUTS ICR_ANNUAL
"""
import csv
from decimal import Decimal
from hashlib import sha256
import io
import json
from pathlib import Path
import sys
from zipfile import ZipFile, is_zipfile


ROOT = Path(__file__).resolve().parents[1]
CAMPUS = {'245': 'prices', '889': 'prices_southampton', '891': 'prices_eastern'}


def check_file(path, metadata):
    if sha256(path.read_bytes()).hexdigest() != metadata['sha256']:
        raise ValueError('Source changed ' + path.name)


def verify_price(pack, site, fp):
    rows = csv.reader(io.TextIOWrapper(fp, encoding='utf-8-sig'))
    next(rows)
    assert next(rows)[5] == '5151001H'
    header = next(rows)
    def indices(payer, category):
        key = f'{payer}|{category}|'
        return tuple(header.index('standard_charge|' + key + v) for v in (
            'negotiated_dollar', 'negotiated_percentage', 'negotiated_algorithm', 'methodology'
        )) + (header.index('additional_payer_notes|' + key[:-1]),)

    commercial = {j: indices(p, 'Commercial') for j, p in enumerate(pack['plans'])
                  if f'standard_charge|{p}|Commercial|negotiated_dollar' in header}
    references = [indices(p, 'Medicare Advantage') for p in
                  ('Aetna', 'ElderPlan', 'Empire Blue Cross Blue Shield')
                  if f'standard_charge|{p}|Medicare Advantage|negotiated_dollar' in header]
    ip = pack['inpatient'][site]
    op = {(code, rc, k): (pack['methods'][m], amounts[pack['sites'].index(site)])
          for code, rc, k, m, *amounts in pack['outpatient']}
    assert len(op) == len(pack['outpatient'])
    services = {(c, r) for c, r, _ in op}
    names, found = {}, {}
    for row in rows:
        if row[-1] != 'facility' or row[7] or row[4] != 'RC':
            continue
        code, kind, rc = row[1], row[2], row[3].zfill(4)
        outpatient = row[8] == 'outpatient' and kind == 'CPT' and (code, rc) in services
        inpatient = row[8] == 'inpatient' and kind == 'MS-DRG' and code not in ('998', '999')
        if not outpatient and not inpatient:
            continue
        simple = not any((row[5], row[6], row[9], row[10], row[-2]))
        for plan, (amt, pc, formula, method, note) in commercial.items():
            k = code, rc, plan
            literal = (simple and row[amt] and not row[note] and not row[pc] and not row[formula])
            if outpatient and k in op:
                assert literal and row[0].strip()
                assert (row[method], Decimal(row[amt]) * 100) == op[k]
                title = row[0].strip().upper()
                assert names.setdefault(k, title) == title
            elif inpatient and literal and row[method] == 'case rate':
                assert rc == '0120' and (code, plan) not in found
                found[code, plan] = Decimal(row[amt]) * 100
        if inpatient and code in ip and ip[code][0] is not None:
            assert len(references) == 3
            for amt, pc, formula, method, note in references:
                assert not row[pc] and not row[formula] and row[method] == 'other'
                assert row[note] == 'Percent of Medicare Reimbursement + Reimbursement Rate 100.00'
                assert Decimal(row[amt]) * 100 == ip[code][0]
    published = {(code, k): v for code, rates in ip.items() for k, v in zip(rates[1::2], rates[2::2])}
    assert published == found and names.keys() == op.keys()
    print(site, len(published), 'case rates and', len(names), 'outpatient amounts verified')
    return names


def verify(peers, icr):
    if not __debug__:
        raise RuntimeError('Verification requires enabled assertions')
    pack = json.loads((ROOT / 'intelligence/contracts.json').read_bytes())
    pins = json.loads((ROOT / 'config/ny_benchmark_sources.json').read_bytes())
    names = []
    for site, name in CAMPUS.items():
        path = peers / name
        check_file(path, pins[name])
        if is_zipfile(path):
            with ZipFile(path) as z:
                member, = [n for n in z.namelist() if n.endswith('.csv')]
                with z.open(member) as fp:
                    names.append(verify_price(pack, site, fp))
        else:
            with path.open('rb') as fp:
                names.append(verify_price(pack, site, fp))
    assert names[0] == names[1] == names[2]
    pin = json.loads((ROOT / 'config/ny_icr_payers.json').read_bytes())['2024']
    path = icr / pin['file']
    check_file(path, pin)
    with ZipFile(path) as z:
        for cert, value in pack['broad'].items():
            with z.open('2024_' + cert[:7] + '_ICR_Audited.csv') as stream:
                records = [line.split(b',', 5) for line in stream if b',2024,36,' in line]
            cells = {int(r[3]): int(r[4]) for r in records if r[:3] == [cert[:7].encode(), b'2024', b'36']}
            gross = [cells.get(i, 0) for i in (303, 304, 307, 308)]
            allowed = [cells.get(i, 0) for i in (203, 350, 352, 353)]
            expected = None
            if sum(gross) > 0 and all(0 <= y <= x for x, y in zip(gross, allowed)):
                expected = round(10000 * (1 - Decimal(sum(allowed))/sum(gross)))
            assert value == expected, cert
    print(len(pack['broad']), 'filing calculations verified')


if __name__ == '__main__':
    verify(*map(Path, sys.argv[1:]))
