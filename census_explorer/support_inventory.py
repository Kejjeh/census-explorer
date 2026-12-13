"""Materialize reviewed public hospital summaries from private source captures.

No network operations. Raw inputs and the payment detail must remain outside Git.
"""
import argparse
from collections import Counter, defaultdict
import csv
import hashlib
import json
from pathlib import Path
import re

from .acquire_support import PDF, FIELDS
from .osc_payments import VENDORS
from .support_rates import BOOKS, DOH


def read(path):
    return json.loads(path.read_bytes())


def verify(path, digest):
    with path.open('rb') as f:
        if hashlib.file_digest(f, 'sha256').hexdigest() != digest:
            raise ValueError(f'Changed file {path.name}')


def logs(path):
    if path.suffix == '.json':
        return read(path)
    return [json.loads(line.split('NYFIN ', 1)[1]) for line in path.read_text('utf8').splitlines()
            if re.match(r'^(?:\S+Z )?NYFIN \[', line)]


def table(out, name, header, rows):
    rows = list(rows)
    if not rows or any(len(r) != len(header) for r in rows):
        raise ValueError('Unexpected table shape '+name)
    with (out/(name+'.csv')).open('x', encoding='utf8', newline='') as f:
        w = csv.writer(f, lineterminator='\n')
        w.writerow(header)
        for r in rows:
            if any(isinstance(x, str) and x.lstrip().startswith(('=', '+', '-', '@')) for x in r):
                raise ValueError('Unsafe text')
            w.writerow(r)
    print(name, len(rows))


def osc(folder, cache, out):
    info = read(folder/'osc.json')
    for year in info:
        verify(cache/year['file'], year['sha256'])
    checks = Counter()
    groups = defaultdict(Counter)
    names = defaultdict(set)
    seen = set()
    with (folder/'private.csv').open(encoding='utf8', newline='') as f:
        for row in csv.DictReader(f):
            yr, vendor = int(row['start']), row['Vendor ID']
            key = yr, int(row['line'])
            if key in seen or vendor not in VENDORS:
                raise ValueError('Unexpected payment row')
            seen.add(key)
            amount = int(row['cents'])
            checks[yr] += 1
            checks[yr, 'net'] += amount
            g = groups[yr, vendor]
            names[yr, vendor].add(row['Payee/Vendor'])
            g['rows'] += 1
            g['net'] += amount
            g['negative'] += int(amount < 0)
            g['zeros'] += int(amount == 0)
            if row['Agency/Business Unit'].casefold() == 'health, department of':
                g['health'] += amount
                if row['Purpose'] == 'Local Grants And Public Assist':
                    g['grants'] += amount
    if set(yr for yr, _ in groups) != {i['year'] for i in info}:
        raise ValueError('Unexpected fiscal years')
    for item in info:
        year = item['year']
        if checks[year] != item['selected'] or checks[year, 'net'] != item['cents']:
            raise ValueError('Annual totals changed')
    table(out, 'state_payments', ['sfy_start', 'osc_vendor', 'reported_names', 'rows',
          'negative_rows', 'zero_rows', 'all_purposes_cents', 'health_dept_cents',
          'of_which_local_grants_public_assist_cents'],
          [[yr, v, ' / '.join(sorted(names[yr, v])), g['rows'], g['negative'], g['zeros'],
            g['net'], g['health'], g['grants']] for (yr, v), g in sorted(groups.items())])
    (out/'state_archives.json').write_text(json.dumps(info, indent=2)+'\n', encoding='utf8', newline='\n')


def rates(data, out):
    sheets = {(row[1], row[2]): row for row in data if row[0] == 'sheet'}
    urls = {row[1]: row[2] for row in data if row[0] == 'source'}
    for i, ref in enumerate(BOOKS):
        if urls.get(f'rate{i:02d}') != DOH+ref:
            raise ValueError('Missing schedule')
    seen, rows = set(), []
    for r in data:
        if r[0] != 'addons':
            continue
        _, key, sheet, col, values = r
        _, _, _, size, title, labels = sheets[key, sheet]
        label, = [v[2] for v in labels if v[1] == col and re.search(r'distress|safety\s*net', v[2], re.I)]
        for line, code, name, amount in values:
            cell = (key, sheet, line, col+1)
            if cell in seen or not 0 < line <= size or not re.fullmatch(r'\d{7}', code) or amount <= 0:
                raise ValueError('Invalid rate')
            seen.add(cell)
            rows.append([*cell, code, name, amount, title, label])
    table(out, 'ny_mmc_addons', ['source','sheet','row','column','reported_code','reported_name',
          'addon_usd','sheet_title','source_label'], rows)


def filings(data, out):
    pdf = {v[1]: v[2:] for v in data if v[0] == 'index'}
    docs = {v[1]: v for v in data if v[0] == 'source'}
    src = {r: x[1] for x in data if x[0] == 'listing' for r in x[2]}
    audits, forms, names = [], [], {}
    for key, (count, years, hits) in pdf.items():
        if 'GSAFAC' not in key and key not in ('WMC', 'ECMC', 'HH'):
            continue
        entity = src.get(key[:-2], '')
        if 'GSAFAC' in key and not entity:
            raise ValueError('Unlinked report')
        audits.append([key, entity, count, ' '.join(years), *[' '.join(map(str, hits[k]))
          for k in ['directed','VAP','supplemental','debt','care','advances']], docs[key][2]])
    table(out, 'audit_index', ['source','listing_ein','pdf_pages','cover_year_tokens','directed_pages',
          'vap_pages','supplemental_pages','debt_pages','uncompensated_pages','advances_pages','url'], audits)
    for r in data:
        if r[0] != 'irs':
            continue
        _, ein, name, values = r
        names[ein] = name
        for v in values:
            if v[1] != 0 or not all(isinstance(x, int) for x in v[2:7]) or v[4]-v[5] != v[6]:
                raise ValueError(f'Unbalanced Form 990 {ein} {v[0]}')
            forms.append([ein, name, *v[:9], v[2]-v[3]])
    if len({(r[0], r[2]) for r in forms}) != len(forms):
        raise ValueError('Multiple returns per period need review')
    table(out, 'irs990', ['ein','organization',*FIELDS[:9],'revenue_less_expense_usd'], forms)
    xml = []
    for r in data:
        if r[0] == 'return':
            _, ein, number, start, end, values = r
            match = [x for x in forms if x[0] == ein and str(x[2]) == end[:7].replace('-', '')]
            checks = [v == w for v, w in zip(values, match[0][4:11]) if v is not None and w is not None] if match else []
            xml.append([ein, number, start, end, *values, len(checks), sum(checks)])
    if xml:
        table(out, 'irs_xml', ['ein','object_id','period_start','period_end','revenue','expense','assets',
              'liabilities','net_assets','program_revenue','contributions','payroll_benefits',
              'comparable_fields','agreed_fields'], xml)


def build(cache, payments, statements, schedules, out):
    out.mkdir(parents=True, exist_ok=False)
    a, b = logs(statements), logs(schedules)
    sources = [r[1:] for r in a+b if r[0] == 'source' and not r[1].startswith('listing')]
    if len({x[0] for x in sources}) != len(sources):
        raise ValueError('Duplicate keys')
    table(out, 'retrievals', ['source','url','retrieved_utc','bytes','sha256'], sources)
    filings(a, out)
    rates(b, out)
    osc(payments, cache, out)
    evidence = Path(__file__).resolve().parents[1]/'docs/platform/evidence'
    with (evidence/'cms_decisions.csv').open(encoding='utf8') as f:
        approvals = list(csv.DictReader(f))
    for r in approvals:
        verify(cache/r['file'], r['sha256'])
    if len(set(r['sha256'] for r in approvals)) != 36:
        raise ValueError('Review CMS update')
    table(out, 'cms_decisions', list(approvals[0]), [list(r.values()) for r in approvals])
    keys = ['emmaBrookdale12','emmaNYP','emmaAdditional','2025-12-GSAFAC-0000430514']
    with (evidence/'reviewed_pdf.csv').open(encoding='utf8') as f:
        pins = {r['key']: r['sha256'] for r in csv.DictReader(f)}
    selected = []
    for key in keys:
        path = cache/(key+'.pdf')
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        if digest != pins[key]:
            raise ValueError('Recheck statement extracts')
        if key in PDF:
            url = PDF[key]
        else:
            rec, = [v for v in sources if v[0].startswith(key)]
            if rec[-1] != digest:
                raise ValueError('FAC digest mismatch')
            url = rec[1]
        selected.append([key, path.stat().st_size, digest, url])
    table(out, 'reviewed_pdf', ['key','bytes','sha256','url'], selected)


    (out/'statement_extracts.csv').write_bytes((evidence/'statement_extracts.csv').read_bytes())


def database(out, payments, dest):
    import duckdb
    if dest.exists() or dest.resolve().is_relative_to(Path(__file__).resolve().parents[1]):
        raise ValueError('Use a new database outside Git')
    with duckdb.connect(str(dest)) as con:
        con.execute('begin')
        con.execute("""create table vouchers as select * replace
          (cents::bigint as cents, line::bigint as line, "Payment Date"::date as "Payment Date")
          from read_csv(?, header=true, all_varchar=true)""", [str(payments/'private.csv')])
        for file in sorted(out.glob('*.csv')):
            if not re.fullmatch('[a-z0-9_]+', file.stem):
                raise ValueError('Unexpected table name')
            con.execute(f'create table {file.stem} as from read_csv(?, header=true, all_varchar=true)', [str(file)])
        diff = con.execute("""select count(*) from
          (select start, "Vendor ID" as vendor, count(*) n, sum(cents) net from vouchers group by 1,2) v
          full outer join state_payments s on v.start=s.sfy_start and v.vendor=s.osc_vendor
          where v.n is distinct from s."rows"::bigint or v.net is distinct from s.all_purposes_cents::bigint""").fetchone()
        if diff != (0,):
            raise ValueError('Payment controls differ')
        con.execute('commit')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    for name in ['cache','payments','statements','schedules','out']:
        parser.add_argument(name, type=Path)
    parser.add_argument('--database', type=Path)
    args = vars(parser.parse_args())
    dest = args.pop('database')
    build(**args)
    if dest:
        database(args['out'], args['payments'], dest)
