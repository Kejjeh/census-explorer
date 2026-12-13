"""Explicit public hospital finance intake. No network access at import or in replay mode."""
import argparse
from datetime import datetime, timezone
from hashlib import sha256
from pathlib import Path
import html
import json
import re
import subprocess
import time
import urllib.request

from .directed_rates import SOURCES
from .statement_review import REPORTS, HOSTS

# Legal entities only. Listing an EIN does not allocate amounts to a site.
EINS = """111631746 815323275 160743905 453049405 111631837 135596796
141338465 160743102 160743301 161471634 160743921 146049030
160743310 161012691 222807681 150532054 160743226 150532180
160756336 160743979 223093394 160743094 150539039 131740122 111631788
161523353 222565278 161533232 113418133 111635081 111631781 160960470 160743134
131624096 131740114 131974191 112868878 111665825 133957095 111630755 141349558 141338307""".split()
PP = 'https://projects.propublica.org/nonprofits/'
CMS = 'https://www.medicaid.gov/medicaid/managed-care/'
OSC = 'https://wwe2.osc.state.ny.us/transparency/checkbook/chkbkMain.cfm'
PAGES = {
    'osc': OSC,
    'cms': CMS+'guidance/state-directed-payments/approved-state-directed-payment-preprints',
    'vap': 'https://healthweb-back.health.ny.gov/facilities/hospital/vapap/',
    **SOURCES,
    'apr26': 'https://healthweb-back.health.ny.gov/facilities/hospital/reimbursement/apr-drg/rates/ffs/2026/04-01-2026/health_plan_letter.htm',
}
PDF = {
    'cms24': CMS+'downloads/NY_Fee_IPH.OPH_New_20240401-20250331.pdf',
    'cms26': CMS+'downloads/NY_Fee_IPH.OPH_.BHI_Renewal_20260401-20270331.pdf',
    'emmaBrookdale12': 'https://emma.msrb.org/EA545031-EA424584-EA821559.pdf',
    'emmaNYP': 'https://emma.msrb.org/P11857176-P11421838-P11865603.pdf',
    'emmaNYPprior': 'https://emma.msrb.org/P11811238-P11388363-P11828092.pdf',
    'emmaAdditional': 'https://emma.msrb.org/P21747151.pdf',
    'HH': 'https://hhinternet.blob.core.windows.net/uploads/2025/10/nyc-health-hospitals-audited-financial-statements-2024.pdf',
    'WMC': 'https://www.wmchealth.org/wp-content/uploads/2025/06/2024-Financial-Statement.pdf',
    'ECMC': 'https://www.ecmc.edu/wp-content/uploads/2026/03/ECMC-Board-of-Directors-Regular-Meeting-Book-March-24-2026-1.pdf',
}
FIELDS = ('tax_prd', 'formtype', 'totrevenue', 'totfuncexpns', 'totassetsend', 'totliabend',
          'totnetassetend', 'totprgmrevnue', 'totcntrbgfts', 'totcompnsatn', 'txexmptbndsproceeds')
TOPICS = {
    'directed': r'\bDPTs?\b|directed payment',
    'VAP': r'\bVAP(?:AP)?\b|vital access',
    'supplemental': r'supplemental (?:medicaid |hospital )?payment|upper payment limit',
    'debt': r'long.term debt|debt service coverage|debt covenants',
    'care': r'indigent care pool|disproportionate share',
    'advances': r'advance payments?|recoupments?',
}


def emit(*record):
    print('NYFIN', json.dumps(record, separators=(',', ':'), ensure_ascii=True), flush=True)


def get(root, key, url, kind, fetch):
    if not re.fullmatch(r'[\w-]+', key):
        raise ValueError('Unexpected name')
    path = root / (key+'.'+kind)
    meta = root / (key+'.meta')
    if not path.exists():
        if not fetch:
            raise FileNotFoundError(key)
        request = urllib.request.Request(url, headers={'User-Agent': 'NYHospitalAtlas/1.0 public financial research'})
        with urllib.request.urlopen(request, timeout=35) as r:
            data = r.read(48_000_000)
        if not data or len(data) >= 48_000_000:
            raise ValueError('File size')
        if kind == 'pdf' and not data.startswith(b'%PDF-'):
            raise ValueError('No PDF')
        if kind == 'json':
            json.loads(data)
        record = [url, datetime.now(timezone.utc).isoformat(), len(data), sha256(data).hexdigest()]
        with path.open('xb') as out:
            out.write(data)
        with meta.open('x', encoding='utf8') as out:
            json.dump(record, out)
    data = path.read_bytes()
    record = json.loads(meta.read_bytes())
    if record[0] != url or record[2:] != [len(data), sha256(data).hexdigest()]:
        raise ValueError('Source changed')
    emit('source', key, *record)
    return path


def read(root, key, url, kind, fetch):
    try:
        return get(root, key, url, kind, fetch)
    except (OSError, ValueError, TimeoutError) as exc:
        emit('missing', key, type(exc).__name__, getattr(exc, 'code', None))


def pdf_index(path, key):
    data = subprocess.run(['pdftotext', '-layout', str(path), '-'], capture_output=True, timeout=50, check=True)
    pages = [' '.join(p.split()) for p in data.stdout.decode('utf8', errors='replace').split('\f')]
    if not pages[-1]:
        pages.pop()
    if not pages or len(''.join(pages)) < 300:
        raise ValueError('Empty text')
    idx = {topic: [i for i, page in enumerate(pages, 1) if re.search(rx, page, re.I)][:20]
           for topic, rx in TOPICS.items()}
    emit('index', key, len(pages), sorted(set(re.findall(r'\b20[012]\d\b', pages[0]))), idx)


def filings(doc, ein):
    org = doc['organization']
    if str(org['ein']).zfill(9) != ein or org['state'] != ('PA' if ein == '160743226' else 'NY'):
        raise ValueError('Check organization')
    rows = []
    for v in doc['filings_with_data']:
        year = int(v['tax_prd'])
        if 201901 <= year < 202701 and v['formtype'] == 0:
            values = [v.get(k) for k in FIELDS]
            if not all(x is None or type(x) is int for x in values):
                raise ValueError('Unexpected figure')
            rows.append(values)
    return org['name'], rows


def tax_xml(root, ein, doc, fetch):
    from defusedxml.ElementTree import fromstring
    links = re.findall(r'download-xml\?object_id=(\d{18})', doc)
    for number in list(dict.fromkeys(links))[:1]:
        key = 'form'+number
        path = read(root, key, PP+'download-xml?object_id='+number, 'xml', fetch)
        if not path:
            continue
        try:
            tree = fromstring(path.read_bytes())
            for node in tree.iter():
                node.tag = node.tag.split('}')[-1]
            if tree.findtext('ReturnHeader/Filer/EIN') != ein:
                raise ValueError('EIN mismatch')
            form = tree.find('ReturnData/IRS990')
            if form is None:
                raise ValueError('Form mismatch')
            fields = ('CYTotalRevenueAmt', 'CYTotalExpensesAmt', 'TotalAssetsEOYAmt',
                      'TotalLiabilitiesEOYAmt', 'NetAssetsOrFundBalancesEOYAmt',
                      'CYProgramServiceRevenueAmt', 'CYContributionsGrantsAmt',
                      'CYSalariesCompEmpBnftPaidAmt')
            values = [int(form.findtext(k)) if form.findtext(k) else None for k in fields]
            emit('return', ein, number, tree.findtext('ReturnHeader/TaxPeriodBeginDt'),
                 tree.findtext('ReturnHeader/TaxPeriodEndDt'), values)
        except Exception as exc:
            emit('reject', key, type(exc).__name__)


def collect(root, fetch):
    for key, url in PAGES.items():
        path = read(root, key, url, 'pdf' if url.endswith('.pdf') else 'html', fetch)
        if not path:
            continue
        if path.suffix == '.pdf':
            pdf_index(path, key)
            continue
        doc = html.unescape(path.read_text('utf8', errors='replace'))
        links = re.findall(r'(?:href|src|action)=["\']([^"\']+)', doc, re.I)
        if key == 'osc':
            emit('export', [x for x in links if re.search(r'download|\.zip|\.txt|\.cfm|export', x, re.I) and '?' not in x][:40])
        if key == 'cms':
            emit('catalog', re.findall(r'<select[^>]*(?:state|field_)[^>]*>', doc, re.I)[:4],
                 [x for x in links if 'page=' in x][:3])
        if key in ('apr26', 'vap'):
            emit('rates', key, [x for x in links if re.search(r'\.pdf|\.xlsx?', x, re.I)][:24])
    for key, url in PDF.items():
        path = read(root, key, url, 'pdf', fetch)
        if path:
            try:
                pdf_index(path, key)
            except (subprocess.SubprocessError, ValueError):
                emit('unindexed', key)
    audits = set(REPORTS.values())
    for ein in EINS:
        path = read(root, 'ein'+ein, PP+'api/v2/organizations/'+ein+'.json', 'json', fetch)
        if path:
            try:
                name, rows = filings(json.loads(path.read_bytes()), ein)
                emit('irs', ein, name, rows)
            except (KeyError, ValueError, TypeError):
                emit('review', ein)
        if fetch:
            time.sleep(.55)
        page = read(root, 'listing'+ein, PP+'organizations/'+ein, 'html', fetch)
        if page:
            tax_xml(root, ein, page.read_text('utf8', errors='ignore'), fetch)
            reports = sorted(set(re.findall(r'202[3-6]-\d\d-GSAFAC-\d{10}', page.read_text('utf8', errors='ignore'))))
            emit('listing', ein, reports)
            audits.update(reports)
        if fetch:
            time.sleep(.55)
    for report in sorted(audits):
        for i, host in enumerate(HOSTS):
            key = report+'-'+str(i)
            path = read(root, key, host+report, 'pdf', fetch)
            if path:
                try:
                    pdf_index(path, key)
                except (subprocess.SubprocessError, ValueError):
                    emit('unindexed', key)
                break
        if fetch:
            time.sleep(.4)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('cache', type=Path)
    parser.add_argument('--fetch', action='store_true')
    opts = parser.parse_args()
    folder = opts.cache.resolve()
    if folder.is_relative_to(Path(__file__).resolve().parents[1]):
        raise ValueError('Keep the cache outside Git')
    folder.mkdir(exist_ok=True, parents=True)
    collect(folder, opts.fetch)
