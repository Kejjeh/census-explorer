"""Build nominal-dollar pilot tables offline from reviewed transcriptions."""
import argparse
from collections import Counter
import csv
import json
from pathlib import Path
from statistics import median

from .ledger_sources import DIR
from .support_inventory import logs


def read(name):
    with (DIR/(name+'.csv')).open(encoding='utf8', newline='') as f:
        return list(csv.DictReader(f))


def write(name, rows):
    with (DIR/(name+'.csv')).open('w', encoding='utf8', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=rows[0].keys(), lineterminator='\n')
        writer.writeheader()
        writer.writerows(rows)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def taxes(inputs):
    prev = {(r['ein'], r['tax_prd']): r for r in read('irs990')}
    keys = list(next(iter(prev.values())))[4:11]
    source, returns, seen = {}, [], set()
    for path in inputs:
        for rec in logs(path):
            if rec[0] == 'bulk':
                _, url, utc, size, digest = rec
                source[Path(url).stem] = dict(url=url, retrieved=utc, size=size, sha256=digest)
            if rec[0] != 'xml':
                continue
            _, batch, obj, ein, end, digest, values = rec
            require(obj not in seen and len(values) == 7, 'Check filing')
            seen.add(obj)
            require(values[2]-values[3] == values[4], 'Balance sheet')
            old = prev.get((ein, end[:7].replace('-', '')))
            diff = ' '.join(k for k, v in zip(keys, values) if old and old[k] != str(v))
            returns.append(dict(batch=batch, object_id=obj, ein=ein, period_end=end, sha256=digest,
                                **dict(zip(keys, values)), comparison=('different' if diff else
                                'agrees' if old else 'no prior extract'), differing_fields=diff))
    require(all(r['batch'] in source for r in returns), 'Archive provenance')
    write('irs_archives', sorted(source.values(), key=lambda r:r['url']))
    write('irs_originals', sorted(returns, key=lambda r:(r['ein'],r['period_end'],r['object_id'])))


def build():
    accounts = json.loads((DIR.parents[2]/'intelligence/accounts.json').read_bytes())['byCert']
    entities = {r['id']:r for r in read('pilot_entities')}
    audits = {r['source'][-7:-2]:r for r in read('audit_index') if r['listing_ein'] in
              {e['ein'] for e in entities.values()}}
    require(len(audits) == 18, 'Review report keys')

    def report(row, year, page):
        r = audits[row['report']]
        require(entities[row['id']]['ein'] == r['listing_ein'] and
                year in (int(r['source'][:4]), int(r['source'][:4])-1) and
                1 <= int(page) <= int(r['pdf_pages']), 'Scope or period mismatch')
        return r['url']+'#page='+str(page)

    programs, keys = {}, set()
    for r in read('pilot_programs'):
        m = r['measure']
        keys.add(m)
        for offset, field in enumerate(('first_usd','second_usd')):
            if r[field] == '':
                continue
            y = int(r['first_fy'])+offset
            report(r, y, r['page'])
            group = programs.setdefault((r['id'],y),{})
            require(m not in group, 'Duplicate support')
            group[m] = int(r[field])
    rows = []
    for r in read('pilot_statements'):
        org, y = r['id'], int(r['fy'])
        e = entities[org]
        op = report(r, y, r['operations_page'])
        cf = report(r, y, r['cash_page'])
        amounts = {k:int(r[k])*int(r['unit']) for k in
                   ('revenue','expense','result','cfo','capex','principal')}
        income = amounts['result']
        require(amounts['revenue']-amounts['expense']==income, 'Operating result')
        p = programs.pop((org,y), {})
        vap = p.get('vapap_recognized')
        dpt = p.get('dpt_recognized')
        adjusted = None if vap is None else income-vap
        balance = accounts[e['certificate']]
        require(balance['start']=='2024-01-01' and balance['end']=='2024-12-31', 'ICR dates')
        rows.append(dict(id=org, entity=e['entity'], fy=y, **amounts,
                         **{k:p.get(k) for k in sorted(keys)},
                         icr_operating=balance['operating'] if y==2024 else None,
                         audit_minus_icr=income-balance['operating'] if y==2024 else None,
                         reported_break_even_gap=max(0,-income),
                         ex_vapap_result=adjusted,
                         ex_vapap_gap=None if adjusted is None else max(0,-adjusted),
                         ex_dpt_only_result=None if dpt is None else income-dpt,
                         cash_after_purchases_principal=amounts['cfo']-amounts['capex']-amounts['principal'],
                         trailing_ex_vapap_gap=None, sustainable_requirement=None,
                         status='insufficient settlement and forward capital evidence',
                         statement_check='OCR tied' if org=='ehs' and y==2025 else 'table tied',
                         operations_source=op, cash_source=cf))
    require(not programs and Counter((r['id'],r['fy']) for r in rows)==
            Counter((org,y) for org in entities for y in range(2022,2026)), 'Incomplete panel')
    for r in rows:
        history = [q['ex_vapap_gap'] for q in rows if q['id']==r['id'] and 0<=r['fy']-q['fy']<3]
        if len(history)==3 and None not in history:
            r['trailing_ex_vapap_gap'] = median(history)
    for r in read('pilot_obligations'):
        s, = [x for x in read('pilot_statements') if x['id']==r['id'] and x['fy']=='2025']
        report(s, 2025, r['page'])
        require(sum(int(v) for v in list(r.values())[3:-1] if v) == int(r['total']), 'Maturity sum')
    return rows


def render(rows):
    urls = {r['source'][-7:-2]:r['url'] for r in read('audit_index')}
    events = []
    for r in read('pilot_programs'):
        for i, key in enumerate(['first_usd','second_usd']):
            if r[key]:
                events.append(dict(id=r['id'], fy=int(r['first_fy'])+i, measure=r['measure'],
                                   precision=r['precision'], page=r['page'], basis=r['basis'],
                                   url=urls[r['report']]+'#page='+r['page']))
    debt = read('pilot_obligations')
    for r in debt:
        base, = [q['operations_source'] for q in rows if q['id']==r['id'] and q['fy']==2025]
        r['url'] = base.split('#')[0]+'#page='+r['page']
    data = dict(entities=read('pilot_entities'), rows=rows, events=events, debt=debt)
    body = json.dumps(data, separators=(',',':')).replace('<', r'\u003c')
    return Path(__file__).with_name('ledger.html.in').read_text('utf8').replace('__DATA__',body)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--tax-logs', nargs='+', type=Path)
    args = parser.parse_args()
    if args.tax_logs:
        taxes(args.tax_logs)
    rows = build()
    write('support_ledger', rows)
    (DIR.parents[2]/'intelligence/ledger.html').write_text(render(rows),encoding='utf8',newline='\n')
