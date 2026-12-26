"""Explicit financial review for selected public entities. No raw filings in Git."""
import argparse
import csv
import hashlib
from pathlib import Path
import re
import subprocess
import urllib.request
import zipfile
from datetime import datetime, timezone

from .acquire_support import emit, get, EINS

PILOT = '111631781 111631788 111631837 111665825 160960470 815323275'.split()
BASE = 'https://apps.irs.gov/pub/epostcard/990/xml/'
DIR = Path(__file__).resolve().parents[1]/'docs/platform/evidence'


def audits(root, fetch):
    with (DIR/'retrievals.csv').open() as f:
        hashes = {r['source']: r['sha256'] for r in csv.DictReader(f)}
    with (DIR/'audit_index.csv').open() as f:
        reports = [r for r in csv.DictReader(f) if r['listing_ein'] in PILOT]
    for r in reports:
        key = r['source']
        path = get(root, key, r['url'], 'pdf', fetch)
        if hashlib.sha256(path.read_bytes()).hexdigest() != hashes[key]:
            raise ValueError('Changed report')
        pages = subprocess.check_output(['pdftotext','-layout',str(path),'-']).decode().split('\f')
        for i, p in enumerate(pages[:48], 1):
            if '429744' in key and 6 <= i <= 11:
                png = subprocess.check_output(['pdftoppm','-f',str(i),'-l',str(i),'-singlefile','-scale-to','2250','-png',str(path)])
                ocr = subprocess.check_output(['tesseract','stdin','stdout','--psm','6'],input=png).decode()
                for line in ocr.splitlines():
                    if re.search(r'operating|property|debt|revenues|expenses|surplus|activities|acquisitions|thousands', line,re.I):
                        emit('ocr', key,i,line[:160])
            flat = ' '.join(p.split())
            if any(n in key for n in ['52164','54861','31830','29744','29290','24316','24664','30514']):
                for m in re.finditer(r'charity care subsidies|recognized (?:as )?(?:DPT )?revenue of approximately|'
                                     r'(?:60\.3 million|50\.1 million|32,639,000|17,400|NYHER|VAPAP funds|'
                                     r'capital (?:expenditure|project)|commitments for construction|'
                                     r'from (?:the )?Medicaid managed care (?:organizations|plans) (?:of|totaling))',flat,re.I):
                    emit('check',key,i,flat[max(0,m.start()-200):m.end()+280])
            if i <= 3 and re.search(r'consolidated|financial statements',flat,re.I):
                emit('cover',key,i,flat[:110])
            if re.search('52164|52458|54861|29290|30514|24664|24316|29744|31830',key):
                for m in re.finditer(r'DPT .?rate add|recorded \$249|cumulative advances to the Hospital|'
                                     r'DPT program \(period from|VAPAP (?:grant|revenue)|recognized .*?under the DPT|'
                                     r'(?:construction|capital) commitments|DPT revenue, which|'
                                     r'(?:VAPAP|VAP) .{0,35}(?:recognized|grant revenue)',flat,re.I):
                    emit('review',key,i,flat[max(0,m.start()-45):m.start()+550])
            if i <= 11 and key.startswith(('2025','2023')):
                for m in re.finditer(r'(?<!non)total operating (?:expenses|revenue)|net cash (?:from|provided)|'
                                     r'(?:purchase|acquisition|additions?) (?:of|to) (?:fixed|property|equipment|capital)|'
                                     r'current (?:portion|installments).*?long.term debt|operating (?:income|surplus)|'
                                     r'deficiency of operating|excess of operating|discontinued operations', flat, re.I):
                    emit('extra',key,i,flat[m.start():min(m.start()+155,m.end()+110)])
            if key.startswith('2025'):
                for m in re.finditer(r'\b2026\s+\$?\s*\d[\d,]{2,}\s+2027|'
                                     r'(?:DPT|directed payment template)[^.$]{0,70}\s+\$?\s*\d[\d,]{2,}\s+\$?\s*\d[\d,]{2,}|'
                                     r'(?:recogniz|record)[^.]{0,100}(?:DPT|directed payment)|'
                                     r'(?:DPT|directed payment)[^.]{0,90}(?:recogniz|record)|'
                                     r'(?:VAPAP|NYHER)[^.]{0,110}\$',flat,re.I):
                    emit('detail',key,i,flat[max(0,m.start()-100):m.end()+210])
            if i <= 12:
                for line in p.splitlines():
                    label = ' '.join(line.split())
                    if re.search(r'\d', label) and re.search(
                            r'operati.*(?:activit|revenue|expense|income|loss|gain|surplus|deficit)|'
                            r'(?:loss|gain|income|surplus|defici\w+).*operati|long.term debt|'
                            r'property.*equipment|capital expenditures|total (?:revenue|expense)|'
                            r'directed payment|DPT|VAPAP|depreciation|interest paid|debt repayments?', label, re.I):
                        emit('account', key, i, label[:190])
            flat = ' '.join(p.split())
            for m in re.finditer(r'\b(?:DPTs?|VAPAP|VAP|NYHER)\b|directed payments?|'
                                 r'(?:principal|debt) (?:repayments|maturities)|maturities of long.term debt', flat, re.I):
                s = flat[max(m.start()-120,0):m.end()+190]
                if re.search(r'\$[0-9]|20[23]\d [\d$,]+', s):
                    emit('note', key, i, s)


def download(root, name, fetch):
    url = BASE+name
    path = root/name.split('/')[-1]
    if not path.exists():
        if not fetch:
            raise FileNotFoundError(name)
        with urllib.request.urlopen(url, timeout=95) as response, path.with_suffix('.tmp').open('wb') as f:
            while chunk := response.read(1024*1024):
                f.write(chunk)
                if f.tell() > 2_000_000_000:
                    raise ValueError('Unexpected archive size')
        path.with_suffix('.tmp').rename(path)
        path.with_suffix('.utc').write_text(datetime.now(timezone.utc).isoformat())
    with path.open('rb') as f:
        emit('bulk', url, path.with_suffix('.utc').read_text(), path.stat().st_size,
             hashlib.file_digest(f, 'sha256').hexdigest())
    return path


def returns(root, fetch, year):
    from defusedxml.ElementTree import fromstring
    index = download(root, f'{year}/index_{year}.csv', fetch)
    with index.open(encoding='utf-8-sig', errors='replace') as f:
        reader = csv.DictReader(f)
        emit('columns', reader.fieldnames)
        groups = {}
        for row in reader:
            if row['EIN'] in EINS and row['RETURN_TYPE'] == '990':
                batch = row.get('XML_BATCH_ID', '').upper()
                groups.setdefault(batch, {})[row['OBJECT_ID']] = row['EIN']
    if year == 2023 and '' in groups:
        pending = groups.pop('')
        groups = {f'2023_TEOS_XML_{m:02d}A': pending for m in [11,5,12,10,6,4,7,9,8,3,2,1]}
    emit('batches', [(k,len(v)) for k,v in groups.items()])
    queue = sorted(groups, key=lambda k: -len(groups[k]))
    for batch in queue:
        objects = groups[batch]
        if not objects:
            continue
        if not re.fullmatch(str(year)+r'_TEOS_XML_\d\d[A-Za-z]', batch):
            raise ValueError('Check batch')
        try:
            path = download(root, str(year)+'/'+batch+'.zip', fetch)
            with zipfile.ZipFile(path) as archive:
                for member in archive.infolist():
                    number = Path(member.filename).name[:18]
                    if number not in objects or member.file_size > 80_000_000 or not member.filename.lower().endswith('.xml'):
                        continue
                    if member.compress_type == 9:
                        if not re.fullmatch(r'[\w./-]+', member.filename):
                            raise ValueError('Unexpected name')
                        data = subprocess.check_output(['unzip', '-p', str(path), member.filename], timeout=45)
                        if len(data) != member.file_size or zipfile.crc32(data) != member.CRC:
                            raise ValueError('Deflate64 integrity error')
                    else:
                        data = archive.read(member)
                    tree = fromstring(data)
                    for node in tree.iter():
                        node.tag = node.tag.split('}')[-1]
                    ein = tree.findtext('ReturnHeader/Filer/EIN')
                    form = tree.find('ReturnData/IRS990')
                    if ein != objects[number] or form is None:
                        raise ValueError('Unexpected filing')
                    fields = ('CYTotalRevenueAmt','CYTotalExpensesAmt','TotalAssetsEOYAmt',
                              'TotalLiabilitiesEOYAmt','NetAssetsOrFundBalancesEOYAmt',
                              'CYProgramServiceRevenueAmt','CYContributionsGrantsAmt')
                    values = [int(form.findtext(k)) if form.findtext(k) else None for k in fields]
                    emit('xml', batch, number, ein, tree.findtext('ReturnHeader/TaxPeriodEndDt'),
                         hashlib.sha256(data).hexdigest(), values)
                    del objects[number]
            if objects and batch.endswith('05A') and year in (2025, 2026):
                for suffix in ('06A','04A','07A'):
                    adjacent = str(year)+'_TEOS_XML_'+suffix
                    if adjacent not in groups:
                        groups[adjacent] = objects
                        queue.append(adjacent)
            if objects and (year != 2023 or batch.endswith('01A')):
                emit('unmatched', batch, list(objects))
        except (OSError, zipfile.BadZipFile, ValueError, subprocess.SubprocessError, NotImplementedError) as exc:
            emit('failed', batch, type(exc).__name__, getattr(exc, 'code', None))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('root', type=Path)
    parser.add_argument('--fetch', action='store_true')
    parser.add_argument('--irs', type=int)
    args = parser.parse_args()
    if args.root.resolve().is_relative_to(DIR.parents[2]):
        raise ValueError('Keep filings outside Git')
    args.root.mkdir(parents=True, exist_ok=True)
    if args.irs:
        returns(args.root, args.fetch, args.irs)
    else:
        audits(args.root, args.fetch)
