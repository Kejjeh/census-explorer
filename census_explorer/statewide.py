"""Explicit statewide ICR source review. Only financial summaries leave the cache."""
import argparse
import csv
import hashlib
import subprocess
from .acquire_support import get
import json
from pathlib import Path
import re
from urllib.request import urlopen

from . import funding, annual_accounts as aa

KEYS = 'start end net other expense operating income cash currentAssets currentLiabilities longTerm depreciation capex capitalPrincipal balanceGap grantMismatch otherMismatch'.split()


def emit(*r):
    print('STATE',json.dumps(r, separators=(',',':')), flush=True)


def review(folder, year, fetch):
    if folder.resolve().is_relative_to(aa.ROOT):
        raise ValueError('Use an external cache')
    folder.mkdir(exist_ok=True, parents=True)
    pins = [json.loads((funding.CONFIG/name).read_bytes())[str(year)]
            for name in ['ny_icr_dictionary.json','ny_icr_payers.json']]
    for p in pins:
        path = folder/p['file']
        if fetch and not path.exists():
            with urlopen(p['url'],timeout=80) as r:
                data = r.read(p['bytes']+1)
            if len(data)!=p['bytes']:
                raise ValueError('Source size changed')
            path.write_bytes(data)
    with funding.checked_archive(folder,pins[0]) as z:
        spec = aa.schema(z,year)
        funding.check_dictionary(z,year)
    with funding.checked_archive(folder,pins[1]) as z:
        names = z.namelist()
        for line in z.read('Hospital_Names.csv').decode('cp1252').splitlines():
            if '6027' in line or 'WYOMING' in line.upper():
                emit('identity',line[:160])
        if len(names)!=len(set(names)):
            raise ValueError('Duplicate ZIP member')
        for name in sorted(names):
            m = re.fullmatch(str(year)+r'_(\d{7})_ICR_Audited\.csv',name)
            if not m:
                emit('other',name)
                continue
            stem = m[1]
            raw = z.read(name)
            try:
                a = aa.extract(raw,stem,year,spec)
                v = dict(zip(aa.COLUMNS,aa.reconcile(a)))
            except ValueError as exc:
                emit('exception',year,stem,str(exc))
                continue
            try:
                fund = funding.summarize(funding.fields(raw,stem,year),year,v['net'],v['gross'])[-1]
            except ValueError as exc:
                emit('funding_exception',year,stem,str(exc))
                fund = {}
            emit('row',year,stem,[v[k] for k in KEYS],
                 [fund.get(k) for k in (90,193,196,370,'scope')],a['assets'],a['liabilities'])


def maturities(folder, fetch):
    if folder.resolve().is_relative_to(aa.ROOT):
        raise ValueError('Use external cache')
    folder.mkdir(exist_ok=True,parents=True)
    root = aa.ROOT/'docs/platform/evidence'
    with (root/'retrievals.csv').open() as f:
        pins = {r['source']:r['sha256'] for r in csv.DictReader(f)}
    with (root/'audit_index.csv').open() as f:
        reports = [r for r in csv.DictReader(f) if r['source'].startswith('2025-')]
    for r in reports:
        key = r['source']
        p = get(folder,key,r['url'],'pdf',fetch)
        if hashlib.sha256(p.read_bytes()).hexdigest()!=pins[key]:
            raise ValueError('Changed audit')
        pages = subprocess.check_output(['pdftotext','-layout',str(p),'-']).decode().split('\f')
        emit('issuer',key,r['listing_ein'],' '.join(pages[0].split())[:120])
        for i,page in enumerate(pages[:80],1):
            txt = ' '.join(page.split())
            for m in re.finditer(r'2026\s+\$?\s*[\d,]+\s+2027\s+\$?\s*[\d,]+',txt):
                emit('due',key,i,txt[max(0,m.start()-145):m.end()+130])
            if '429744' in key and i==6:
                png = subprocess.check_output(['pdftoppm','-f','6','-l','6','-singlefile','-scale-to','2250','-png',str(p)])
                for line in subprocess.check_output(['tesseract','stdin','stdout','--psm','6'],input=png).decode().splitlines():
                    if 'cash' in line.lower():
                        emit('ocr',key,i,line)
            if re.search('31364|28515|18725|31619|29954',key):
                for m in re.finditer(r'principal (?:repayments|payments|maturities)|aggregate (?:annual )?maturities|maturities of (?:long.term|debt)|scheduled (?:payments|maturities)|(?:payments|maturities) on long.term debt',txt,re.I):
                    emit('check',key,i,txt[max(0,m.start()-45):m.end()+700])
            if '431619' in key and i==19 or '431364' in key and i<=35 or '428515' in key and i==30:
                for line in page.splitlines():
                    if re.search('2030|2029|2027|2026|[Cc]apital [Ee]xpenditures|property|[Pp]urchases|[Ff]ixed assets|[Aa]dditions|[Tt]hereafter',line) and re.search(r'\d,\d{3}',line):
                        emit('schedule',key,i,' '.join(line.split())[:170])
            if i<13 or '31619' in key and i<29:
                for line in page.splitlines():
                    if re.search(r'^\s*cash (?:and|&|equivalents|\$)|net cash .*operating|depreciation .*amortization|net patient (?:service|revenue)|total operating (?:expense|revenue)|total (?:expenses|revenues)|(?:purchases|acquisitions|additions).*property|(?:loss|income|gain) from operations',line,re.I) and re.search(r'\d,\d{3}',line):
                        emit('item',key,i,' '.join(line.split())[:150])


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('folder',type=Path)
    parser.add_argument('year',type=int)
    parser.add_argument('--fetch',action='store_true')
    a = parser.parse_args()
    if a.year==2025:
        maturities(a.folder,a.fetch)
    else:
        review(**vars(a))
