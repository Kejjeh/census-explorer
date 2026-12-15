"""Prepare the statewide panel and self-contained review page without network access."""
import argparse
from collections import Counter
from datetime import date
import json
from pathlib import Path
from statistics import median

from .ledger import DIR, read, require, write
from .statewide import KEYS

UI = DIR.parents[2]/'intelligence'
PANEL = 'statewide_accounts'


def ingest(paths, warehouse):
    import duckdb
    data = []
    for p in paths:
        if p.suffix=='.json':
            data += json.loads(p.read_bytes())
        else:
            data += [json.loads(l.split('STATE ',1)[1]) for l in p.read_text('utf8').splitlines()
                     if 'STATE [' in l]
    with duckdb.connect(str(warehouse), read_only=True) as db:
        base = db.execute('select year,certificate,filer,net,expense,assets,liabilities from icr where year>=2022').fetchall()
        sites = db.execute('select certificate,name from sites order by pfi').fetchall()
    control = {(y,c[:7]):(c,n,*vs) for y,c,n,*vs in base}
    require(len(base)==len(control),'Duplicate numeric keys')
    r = json.loads((UI/'accounts.json').read_bytes())['byCert']
    with duckdb.connect(str(warehouse), read_only=True) as db:
        directory = db.execute('select certificate, pfi, name, county, release_id from sites order by certificate,pfi').fetchall()
    require(len(directory)==218 and len(set(x[1] for x in directory))==218,'Review directory')
    write('outlook_directory',[dict(certificate=c,pfi=p,name=n,county=k,release=release)
                               for c,p,n,k,release in directory])
    panel = []
    require(sorted((x[1],x[2]) for x in data if x[0]=='exception')==
            [(y,'7002031') for y in range(2022,2025)],'Review exclusions')
    require(not any(x[0]=='funding_exception' for x in data),'Review funding exception')
    for row in data:
        if row[0]!='row':
            continue
        _,year,key,values,detail,assets,liabilities = row
        v = dict(zip(KEYS,values,strict=True))
        if (year,key)==(2024,'6027000'):
            cert,name = '', 'WYOMING COUNTY COMMUNITY HOSPITAL'
        else:
            cert,name,*expected = control[year,key]
            require([v['net'],v['expense'],assets,liabilities]==expected,'Warehouse disagreement')
        if year==2024 and cert in r:
            require(all(r[cert][k]==v[k] for k in KEYS[:-3]),'Existing release disagrees')
        require(not v['balanceGap'] or year<2024 and v['cash'] is None,'Balance mismatch')
        g,a,b,adjustment,scope = detail
        matched = [c for c,n in sites if c==cert]
        link = 'exact' if matched else 'suffix review' if any(c[:7]==key for c,n in sites) else 'unlinked'
        panel.append(dict(year=year,code=key,certificate=cert,filer=name,link=link,sites=len(matched),
                          **{k:v[k] for k in KEYS[:-3]}, balance_gap=v['balanceGap'],grants=g,vap=a,vapap=b,
                          program_check='review' if any(values[-2:]) else 'tied'))
    require(Counter(x['year'] for x in panel)=={2022:165,2023:165,2024:164},'Coverage changed')
    require(len({(x['year'],x['code']) for x in panel})==len(panel),'Duplicate filing')
    write(PANEL,sorted(panel,key=lambda r:(r['code'],r['year'])))


def complete(r):
    return (date.fromisoformat(r['end'])-date.fromisoformat(r['start'])).days in (364,365)


def make_rows():
    rows = read(PANEL)
    rates = {r['reported_code'] for r in read('ny_mmc_addons') if r['source']=='rate00'}
    panel = {}
    for r in rows:
        for k in ['year','sites',*KEYS[2:-3],'grants','vap','vapap']:
            r[k] = int(r[k]) if r[k] else None
        require(r['net']+r['other']-r['expense']==r['operating'],'Income mismatch')
        years = panel.setdefault(r['code'],{})
        require(r['year'] not in years,'Duplicate')
        years[r['year']] = r
    directory = read('outlook_directory')
    links = [r for r in read('financial_links') if r['year']=='2024']
    output = []
    for code,h in panel.items():
        if 2024 not in h:
            continue
        a = h[2024].copy()
        require(complete(a) and a['net']>0 and a['expense']>0,'Invalid annual base')
        aid = (a['vap'] or 0)+(a['vapap'] or 0)
        a['target'] = aid if 0<aid<=(a['grants'] or 0) and a['program_check']=='tied' else None
        a['rate'] = code in rates
        valid = [r for r in h.values() if complete(r)]
        a['history'] = [[r['year'],r['operating'],complete(r)] for r in h.values()]
        a['repeat'] = sum(r['operating']<0 for r in valid)>=2
        ca,cl = a['currentAssets'],a['currentLiabilities']
        a['ratio'] = ca/cl if ca is not None and ca>=0 and cl is not None and cl>0 else None
        a['flags'] = [label for flag,label in [
            (a['operating']<0,'Operating loss'),(a['repeat'],'Repeated loss'),
            (a['ratio'] is not None and a['ratio']<1,'Current ratio below 1'),
            (a['target'] is not None,'Targeted grant'),(a['rate'],'Rate schedule')] if flag]
        listed = [r for r in directory if r['certificate']==a['certificate']]
        require(a['sites']==len(listed),'Site count')
        label = lambda r: r['name']+' ('+r['county']+', PFI '+r['pfi']+')'
        review = {r['pfi']:r for r in links if r['certificate']==a['certificate']}
        require(set(review)=={r['pfi'] for r in listed},'Link review coverage')
        a['names'] = [label(r) for r in listed if review[r['pfi']]['status']=='covered']
        a['withheld'] = [label(r)+' · '+review[r['pfi']]['status'].split(': ')[1] for r in listed
                         if review[r['pfi']]['status']!='covered']
        a['sites'] = len(a['names'])
        a['scope'] = {0:'',1:'campus'}.get(a['sites'],'consolidated')
        output.append(a)
    require(len(output)==164 and rates=={r['code'] for r in output if r['rate']},'Schedule coverage')
    return sorted(output,key=lambda r:r['filer'])


def audits():
    out = []
    for r in read('issuer_cash'):
        doc, = [a for a in read('audit_index') if a['source']=='2025-12-GSAFAC-'+r['fac'].zfill(10)+'-0']
        def dollars(k):
            return int(r[k])*int(r['unit']) if r[k] else None
        due = [dollars('y'+str(y)) for y in range(2026,2031)]
        out.append(dict(entity=r['entity'],cash=dollars('cash'),cfo=dollars('cfo'),capex=dollars('capex'),
                        due=due,scope=r['principal_scope'],url=doc['url'],pages=[r[k+'_page'] for k in
                        ('cash','cfo','capex','principal')]))
    return out


def render(items):
    page = Path(__file__).with_name('five_year.html.in').read_text('utf8')
    data = json.dumps(dict(rows=items,audits=audits()),separators=(',',':')).replace('<',r'\u003c')
    return page.replace('__INPUT__',data).replace('__ENGINE__',Path(__file__).with_name('five_year.js').read_text('utf8'))


def backtest():
    rows = read(PANEL)
    by = {(r['code'],int(r['year'])):r for r in rows if complete(r)}
    for year in (2023,2024):
        pairs = [(by[k,y-1],r) for (k,y),r in by.items() if y==year and (k,y-1) in by]
        pairs = [(a,b) for a,b in pairs if a['certificate']==b['certificate'] and
                 (date.fromisoformat(b['start'])-date.fromisoformat(a['end'])).days==1]
        diff = [int(a['operating'])-int(b['operating']) for a,b in pairs]
        print(year,len(diff),median(map(abs,diff)),sum((int(a['operating'])<0)==(int(b['operating'])<0)
              for a,b in pairs),sum(int(b['operating'])<0 and int(a['operating'])>=0 for a,b in pairs))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--captures',nargs='+',type=Path)
    parser.add_argument('--warehouse',type=Path)
    args = parser.parse_args()
    if args.captures:
        ingest(args.captures,args.warehouse)
    items = make_rows()
    print(len(items),Counter(f for r in items for f in r['flags']))
    backtest()
    (UI/'five-year.html').write_text(render(items),encoding='utf8',newline='\n')
