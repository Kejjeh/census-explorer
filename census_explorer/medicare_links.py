"""Audit every site-to-Medicare link against the pinned public release, offline.

The published Atlas copies a Medicare provider number (CCN) from the 2023 ICR filing of each site's
current operating certificate. A certificate can gain sites through mergers, so that join can show
one hospital's ratings and cost report on another hospital's page. Critical access hospitals file a
different report, so it leaves most of them without Medicare data.

This module tests each link on evidence that belongs to the site itself, applies the reviewed
corrections in config/medicare_links.json, and writes docs/platform/evidence/medicare_links.csv.
census_explorer.financial_links puts the changed links into intelligence/links.js.
"""
import argparse
import csv
from collections import defaultdict
import io
import json
import re

from .financial_links import ROOT, pinned, require, table_text
from .hospital_preview import PAGES

CONFIG = ROOT/'config/medicare_links.json'
FILINGS = ROOT/'docs/platform/evidence/financial_links.csv'
TABLE = ROOT/'docs/platform/evidence/medicare_links.csv'
FIELDS = ['pfi', 'name', 'county', 'published_ccn', 'ccn', 'status', 'linked_sites', 'cms_name',
          'location', 'state_filing_2023', 'fy2024_report', 'note']


def load(repo=ROOT):
    """Read the published links and the independent records that can confirm or refute them."""
    data = 'data/hospitals/'
    compare = json.loads(pinned(data+'compare/index.json', repo))
    registry = json.loads(pinned(data+'registry.json', repo))
    systems = json.loads(pinned(data+'compare/'+compare['systems']['file'], repo))
    history = json.loads(pinned(data+'compare/'+systems['site_history']['file'], repo))
    peers = json.loads(pinned(data+'peers/index.json', repo))['datasets']['hcris']['periods']['2024']
    reports = defaultdict(list)
    raw = json.loads(pinned(data+'peers/'+peers['file'], repo))
    for row in raw['rows'] if isinstance(raw, dict) else raw:
        reports[row[0]].append(row)
    roster = {s['fac_id']: s for s in registry['sites']}
    sites = {k: dict(name=s['name'], county=s['county'], published=s.get('ccn') or '',
                     phone=roster[k]['phone'], address=roster[k]['address1'], zip=roster[k]['zip5']) for k, s in compare['sites'].items()}
    with FILINGS.open(encoding='utf8', newline='') as fh:
        covered = {r['pfi'] for r in csv.DictReader(fh) if r['year'] == '2023' and r['status'] == 'covered'}
    return dict(sites=sites, entities={e['ccn']: e for e in registry['cms_entities']}, reports=reports,
                # SPARCS gives the certificate each site used in 2023. That certificate's own filing has the CCN.
                filing={k: h['2023'][2] for k, h in history.items() if h.get('2023', [0, 0, ''])[2]},
                covered=covered)


def locations(sites, entities):
    """CMS providers whose street address or phone number is the site's own, by site."""
    found = defaultdict(dict)
    phones = defaultdict(list)
    for pfi, s in sites.items():
        if s['phone']:
            phones[s['phone'], s['zip']].append(pfi)
    for ccn, e in entities.items():
        for c in e['hfis_candidates']:
            if c['fac_id'] in sites:
                found[c['fac_id']][ccn] = 'address'
        # The address rule treats a post office box after the street address as a different address.
        street = re.sub(r', PO BOX \d+$', '', e['address'])
        if street != e['address']:
            for pfi, s in sites.items():
                if (s['address'].upper(), s['zip']) == (street.upper(), e['zip'][:5]):
                    found[pfi][ccn] = 'address'
        same = phones[re.sub(r'\D', '', e['phone'] or ''), e['zip'][:5]]
        if len(same) == 1:
            found[same[0]][ccn] = 'address and phone' if ccn in found[same[0]] else 'phone'
    return found


def classify(source, config):
    sites, entities, reports = source['sites'], source['entities'], source['reports']
    own, keep, none = config['own'], config['keep'], config['none']
    reviewed = [*own, *keep, *none]
    require(len(set(reviewed)) == len(reviewed) and set(reviewed) <= set(sites), 'Repeated or unknown reviewed site')
    place = locations(sites, entities)
    rows = []
    for pfi in sorted(sites, key=int):
        s = sites[pfi]
        published, filing = s['published'], source['filing'].get(pfi, '')
        ccn, note = published, ''
        if pfi in own:
            ccn, note = own[pfi]
            require(ccn != published, 'Correction repeats the published link for '+pfi)
            require(ccn in place[pfi], 'No CMS location evidence for '+pfi)
            require(filing == ccn or reports[ccn], 'No period evidence for '+pfi)
            status = 'corrected' if published else 'added'
        elif pfi in none:
            ccn, note = '', none[pfi]
            status = 'withdrawn' if published else 'not linked'
        else:
            other = sorted(k for k in place[pfi] if k != published)
            require(published, 'Unreviewed site without a Medicare link '+pfi)
            require(published in place[pfi] or not other, f'{pfi} matches another CMS location: {other}')
            require(filing in ('', published) or pfi in keep, f'{pfi} filed under {filing} in 2023')
            require(filing or published in place[pfi] or pfi in source['covered'] or pfi in keep,
                    'No evidence for the published link of '+pfi)
            status, note = 'confirmed', keep.get(pfi, '')
        rows.append(dict(pfi=pfi, name=s['name'], county=s['county'], published_ccn=published, ccn=ccn,
                         status=status, linked_sites=0, cms_name=entities[ccn]['name'] if ccn in entities else '',
                         location=place[pfi].get(ccn, ''), state_filing_2023=filing,
                         fy2024_report=' | '.join(r[1]+' '+r[2] for r in reports[ccn]) if ccn in reports else '',
                         note=note))
    # A provider in the CMS directory at a hospital's own address cannot stay unused without a reason.
    used = {r['ccn'] for r in rows}
    for pfi, matches in place.items():
        left = sorted(set(matches)-used)
        require(not left or pfi in reviewed, f'Unused CMS provider at {pfi}: {left}')
    count = defaultdict(int)
    for r in rows:
        count[r['ccn']] += bool(r['ccn'])
    for r in rows:
        r['linked_sites'] = count[r['ccn']]
    return rows


def build(repo=ROOT):
    config = json.loads(CONFIG.read_text('utf8'))
    require(config['pages'] == PAGES, 'Review pin differs from the preview pin')
    return classify(load(repo), config)


def browser(rows):
    """Links that differ from the published records, and the reviewed notes a page must show."""
    return {'ccn': {r['pfi']: r['ccn'] or None for r in rows if r['ccn'] != r['published_ccn']},
            'notes': {r['pfi']: r['note'] for r in rows if r['note']}}


def summary(rows):
    count = defaultdict(int)
    for r in rows:
        count[r['status']] += 1
    return dict(sorted(count.items()))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='Compare with the committed table only')
    opts = parser.parse_args()
    result = build()
    text = table_text(result, FIELDS)
    if opts.check:
        require(TABLE.read_text('utf8') == text, 'Regenerate '+str(TABLE.relative_to(ROOT)))
    else:
        TABLE.write_text(text, encoding='utf8', newline='\n')
    print(summary(result))
