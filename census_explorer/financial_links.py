"""Audit every site-to-filing financial link against the pinned public release, offline.

The published Atlas joins a site to NY ICR filings through the site's current HFIS operating
certificate, for every filing year. A certificate can gain sites through mergers, so that join can
show one hospital's accounts on another hospital's page. This module applies reviewed evidence from
config/financial_links.json, classifies every site-year, and writes:

* docs/platform/evidence/financial_links.csv  one row per directory site and filing year
* intelligence/links.js                       the withheld site-years the browser must respect,
                                              with the reviewed Medicare links

It reads only the pinned Pages commit through Git and fails if the evidence stops matching.
"""
import argparse
import csv
from collections import defaultdict
import io
import json
from pathlib import Path
import re

from .hospital_preview import PAGES, ROOT, git

CONFIG = ROOT/'config/financial_links.json'
TABLE = ROOT/'docs/platform/evidence/financial_links.csv'
BROWSER = ROOT/'intelligence/links.js'
YEARS = range(2010, 2025)
FIELDS = ['pfi','name','county','certificate','year','status','scope','filer','filing',
          'covered_sites','other_filing','evidence']


def require(condition, message):
    if not condition:
        raise ValueError(message)


def pinned(path, repo=ROOT):
    return git(repo, 'show', PAGES+':'+path)


def load(repo=ROOT):
    """Return directory sites and verified ICR filings by year, as the browser reads them."""
    try:
        git(repo, 'cat-file', '-e', PAGES+'^{commit}')
    except Exception:
        raise SystemExit('Missing reviewed Pages commit '+PAGES+'. Use a normal clone or fetch it.') from None
    html = pinned('atlas.html', repo).decode('utf8')
    records = json.loads(re.search(r'id="records">(.+?)</script>', html, re.S).group(1))
    filings = {}
    for year in YEARS:
        block = json.loads(pinned(records['parts'][str(year)]['file'], repo))
        rows = block['rows'] if isinstance(block, dict) else block
        seen = defaultdict(int)
        for r in rows:
            if r[0] and r[-1] == 'Verified filing':
                seen[r[0]] += 1
        filings[year] = {r[0]: r[1] for r in rows if r[-1] == 'Verified filing' and seen[r[0]] == 1}
    return records, filings


def opened(site):
    year = int(site['opened'][:4])
    # HFIS uses 1901-01-01 as an unknown-date placeholder.
    return None if year <= 1901 else year


def classify(records, filings, config):
    sites = records['sites']
    require(records['release'] == config['release'], 'Directory release changed')
    certs = defaultdict(list)
    for pfi, s in sites.items():
        certs[s['certificate']].append(pfi)
    years_of = defaultdict(set)
    for year, rows in filings.items():
        for cert in rows:
            years_of[cert].add(year)

    separate = defaultdict(list)
    for r in config['separate']:
        pfi, cert = r['pfi'], r['filing']
        require(pfi in sites, 'Unknown site '+pfi)
        require(sites[pfi]['certificate'] != cert, 'Separate filing equals current certificate '+cert)
        require(cert not in certs, 'Separate filing is a current directory certificate '+cert)
        span = set(range(r['first'], r['last']+1))
        require(years_of[cert] == span, f'{cert} filing years changed: {sorted(years_of[cert])}')
        separate[pfi].append(r)
    filer = {}
    for r in config['filer']:
        names = {filings[y][r['certificate']] for y in YEARS if r['certificate'] in filings[y]}
        require(set(r['filer']) <= names, 'Filer names changed for '+r['certificate'])
        for pfi in r['pfi']:
            require(sites[pfi]['certificate'] == r['certificate'], 'Filer rule site moved '+pfi)
            filer[pfi] = r

    # Every filing outside the directory must be explained, for every year.
    explained = {r['filing'] for r in config['separate']}
    explained |= {r['filing'] for r in config['same_site_other_certificate']}
    explained |= set(config['outside_directory']) | set(config['closed'])
    codes = {c[:7] for c in certs}
    for year, rows in filings.items():
        for cert, name in rows.items():
            if cert in certs or cert in explained or cert[:7] in codes:
                continue
            raise ValueError(f'Unreviewed filing outside the directory: {year} {cert} {name}')
    for r in config['same_site_other_certificate']:
        require(r['pfi'] in sites and years_of[r['filing']], 'Same-site evidence changed '+r['filing'])
        overlap = years_of[r['filing']] & years_of[sites[r['pfi']]['certificate']]
        require(not overlap, f"{r['filing']} overlaps the current certificate in {sorted(overlap)}")

    rows = []
    for pfi in sorted(sites, key=int):
        s = sites[pfi]
        cert = s['certificate']
        for year in YEARS:
            name = filings[year].get(cert, '')
            status, other, evidence = 'covered', '', ''
            own = [r for r in separate.get(pfi, []) if r['first'] <= year <= r['last']]
            rule = filer.get(pfi)
            start = opened(s)
            if not name:
                status = 'no filing'
            elif own:
                status = 'withheld: separate filing'
                other = ' | '.join(r['filing'] for r in own)
                evidence = ' '.join(r['evidence'] for r in own)
            elif rule and name in rule['filer']:
                status, evidence = 'withheld: filer is another hospital', rule['evidence']
            elif start and start > year:
                status, evidence = 'withheld: site not open', 'HFIS opening date '+s['opened']
            rows.append(dict(pfi=pfi, name=s['name'], county=s['county'], certificate=cert, year=year,
                             status=status, scope='', filer=name, filing=cert if name else '',
                             covered_sites=0, other_filing=other, evidence=evidence))
    covered = defaultdict(list)
    for r in rows:
        if r['status'] == 'covered':
            covered[r['certificate'], r['year']].append(r['pfi'])
    for r in rows:
        if r['status'] == 'covered':
            n = len(covered[r['certificate'], r['year']])
            r['covered_sites'] = n
            r['scope'] = 'campus' if n == 1 else 'consolidated'
    return rows


def openings(records, config):
    """Opening year of each hospital that opened after the first filing year.

    HFIS can list an older hospital under a new facility ID, with the date of the change. A hospital's own
    earlier filing, recorded in the review, shows that it was already open, so it is left out.
    """
    years = {p: opened(s) for p, s in records['sites'].items()}
    older = {r['pfi'] for r in config['same_site_other_certificate']}
    older |= {r['pfi'] for r in config['separate'] if years[r['pfi']] and r['first'] < years[r['pfi']]}
    return {p: years[p] for p in sorted(years, key=int) if years[p] and years[p] > YEARS[0] and p not in older}


def browser(rows, medicare, first):
    withheld = defaultdict(list)
    notes = {}
    for r in rows:
        if r['status'].startswith('withheld'):
            withheld[r['pfi']].append(r['year'])
            if r['year'] == 2024 or r['pfi'] not in notes:
                notes[r['pfi']] = [r['status'].split(': ')[1], r['other_filing'], r['evidence']]
    full = sorted((p for p, y in withheld.items() if 2024 in y), key=int)
    # Current directory sites covered by each certificate's filing, per filing year. The app labels each
    # year with its own count: today's site count is not the reporting scope of an earlier filing.
    sites = defaultdict(dict)
    for r in rows:
        if r['status'] != 'covered':
            continue
        known = sites[r['certificate']].setdefault(str(r['year']), r['covered_sites'])
        if known != r['covered_sites']:
            raise SystemExit(f"Covered site count differs within {r['certificate']} {r['year']}")
    data = {'pages': PAGES, 'full': full,
            'years': {p: sorted(y) for p, y in sorted(withheld.items(), key=lambda v: int(v[0]))},
            'opened': first,
            'notes': {p: notes[p] for p in sorted(notes, key=int)},
            'sites': {c: dict(sorted(sites[c].items())) for c in sorted(sites)}, 'medicare': medicare}
    body = json.dumps(data, separators=(',', ':'), ensure_ascii=False).replace('<', r'<')
    return ("'use strict';\n"
            "// Generated by python -B -m census_explorer.financial_links. Do not edit by hand.\n"
            "// A site's current certificate is not evidence that a filing covered it in that year.\n"
            "globalThis.AtlasLinks=(()=>{\n"
            f" const table={body};\n"
            " const years=id=>table.years[id]||[];\n"
            " function apply(data){\n"
            "   if(data.linksApplied)return data;\n"
            "   for(const id of table.full){\n"
            "     const s=data.sites[id];\n"
            "     if(!s)throw Error('Link review does not match the directory.');\n"
            "     s.hfisCertificate=s.certificate;\n"
            "     s.certificate=null;\n"
            "   }\n"
            "   for(const [id,ccn] of Object.entries(table.medicare.ccn)){\n"
            "     const s=data.sites[id];\n"
            "     if(!s)throw Error('Medicare review does not match the directory.');\n"
            "     s.ccn=ccn;\n"
            "   }\n"
            "   data.linksApplied=true;\n"
            "   return data;\n"
            " }\n"
            " const covers=(id,year)=>!years(id).includes(+year);\n"
            " const withheld=id=>years(id);\n"
            " // A site keeps one withheld reason for all its years, so whether it had opened is recorded separately.\n"
            " const open=(id,year)=>!(table.opened[id]>+year);\n"
            " function note(id){\n"
            "   const n=table.notes[id];\n"
            "   if(!n)return '';\n"
            "   const y=years(id),span=y.length===1?String(y[0]):y[0]+'–'+y.at(-1);\n"
            "   return 'Financial filings for '+span+' are withheld for this site ('+n[0]+(n[1]?', own filing '+n[1]:'')+'). '+n[2];\n"
            " }\n"
            " // Reviewed certificates use the year's own count. A certificate outside the review (synthetic tests)\n"
            " // falls back to the current directory and says so.\n"
            " function linked(cert,year,data){\n"
            "   if(!cert)return {n:0,current:false};\n"
            "   const t=table.sites[cert];\n"
            "   if(t)return {n:t[year]||0,current:false};\n"
            "   return {n:data?Object.values(data.sites).filter(s=>s.certificate===cert).length:0,current:true};\n"
            " }\n"
            " // A site's label for one filing year. Withheld years say so instead of borrowing another site's count.\n"
            " function describe(id,cert,year,data){\n"
            "   if(!covers(id,year))return year+' filing withheld for this site';\n"
            "   const {n,current}=linked(cert,year,data);\n"
            "   if(!n)return 'no period-valid filing linked for '+year;\n"
            "   const kind=current?'currently linked':'current directory';\n"
            "   return year+' filing linked to '+(n===1?'this site only among '+kind+' sites':n+' '+kind+' sites');\n"
            " }\n"
            " // Runs of equal counts across years, e.g. '2010–2018: 1 site; 2019–2024: 2 sites'. Empty when constant.\n"
            " function changes(cert,from,to,data){\n"
            "   const runs=[];\n"
            "   for(let y=from;y<=to;y++){\n"
            "     const n=linked(cert,y,data).n,last=runs.at(-1);\n"
            "     if(last&&last.n===n)last.to=y;else runs.push({from:y,to:y,n});\n"
            "   }\n"
            "   if(runs.length<2)return '';\n"
            "   return runs.map(r=>(r.from===r.to?r.from:r.from+'–'+r.to)+': '+(r.n?r.n+(r.n===1?' site':' sites'):'none')).join('; ');\n"
            " }\n"
            " // Why a site's Medicare provider differs from its certificate's, or is missing. See medicare_links.csv.\n"
            " const medicareNote=id=>table.medicare.notes[id]||'';\n"
            " return {apply,covers,withheld,open,note,medicareNote,linked,describe,changes,table};\n"
            "})();\n"
            "if(typeof module!=='undefined')module.exports=AtlasLinks;\n")


def table_text(rows, fields):
    out = io.StringIO()
    w = csv.DictWriter(out, fieldnames=fields, lineterminator='\n')
    w.writeheader()
    w.writerows(rows)
    return out.getvalue()


def table(rows):
    return table_text(rows, FIELDS)


def build(repo=ROOT, loaded=None):
    records, filings = loaded or load(repo)
    config = json.loads(CONFIG.read_text('utf8'))
    require(config['pages'] == PAGES, 'Review pin differs from the preview pin')
    return classify(records, filings, config)


def summary(rows):
    count = defaultdict(int)
    for r in rows:
        count[r['status'] if not r['scope'] else r['scope']] += 1
    return dict(sorted(count.items()))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='Compare with committed outputs only')
    opts = parser.parse_args()
    # medicare_links reads the filing table, so it is imported once that table's rules are defined.
    from . import medicare_links
    loaded = load()
    result = build(loaded=loaded)
    outputs = {TABLE: table(result),
               BROWSER: browser(result, medicare_links.browser(medicare_links.build()),
                               openings(loaded[0], json.loads(CONFIG.read_text('utf8'))))}
    if opts.check:
        stale = [str(p.relative_to(ROOT)) for p, text in outputs.items() if p.read_text('utf8') != text]
        require(not stale, 'Regenerate '+', '.join(stale))
    else:
        for path, text in outputs.items():
            path.write_text(text, encoding='utf8', newline='\n')
    print(summary(result))
