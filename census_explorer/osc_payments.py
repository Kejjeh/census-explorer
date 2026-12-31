"""Read official Open Book State Payments full-year exports, keeping voucher detail private."""
import argparse
import csv
import hashlib
import json
import re
import zipfile
from collections import Counter
from datetime import date
from decimal import Decimal
from pathlib import Path

# Scope is exact OSC vendor, never a site assignment. No fuzzy matching.
VENDORS = """1000003311 1000005551 1000006596 1000006663 1000007307 1000007344
1000007496 1000011325 1000011326 1000014841 1000016075 1000026014 1000028130
1000028311 1000028321 1000028326 1000028562 1000032682 1000051761 1000055386
1100020425 1100181690 1000012677 1000055414 1000014859 1000028312""".split()
HEADER = ['Vendor ID', 'Payee/Vendor', 'Payment Date', 'Agency/Business Unit',
          'Document ID', 'Amount', 'Purpose', 'Contract ID']
URL = 'https://wwe2.osc.state.ny.us/transparency/checkbook/chkbkMain.cfm'


def cents(s):
    amount = Decimal(s)*100
    if not amount.is_finite() or amount != int(amount):
        raise ValueError('Expected exact cents')
    return int(amount)


def row(text, year):
    fields = next(csv.reader([text], delimiter='\t', strict=True))
    if len(fields) == 9 and not fields[-1]:
        fields.pop()
    if len(fields) != 8 or fields[0] not in VENDORS:
        raise ValueError('Unexpected record')
    mm, dd, yy = map(int, fields[2].split('/'))
    when = date(yy, mm, dd)
    if not date(year, 4, 1) <= when < date(year+1, 4, 1):
        raise ValueError('Outside fiscal year')
    fields[2] = when.isoformat()
    fields[5] = cents(fields[5])
    return fields


def scan(file, year, out):
    prefixes = tuple(('"'+v+'"\t').encode() for v in VENDORS)
    tally = Counter()
    with zipfile.ZipFile(file) as z:
        if len(z.infolist()) != 1:
            raise ValueError('Unexpected ZIP layout')
        entry = z.infolist()[0]
        with z.open(entry) as stream:
            hdr = [stream.readline().decode('cp1252').strip() for _ in range(7)]
            expected = int(re.fullmatch(r'Number of records: (\d+)', hdr[1])[1])
            if str(year)+' - '+str(year+1) not in hdr[3] or next(csv.reader([hdr[6]], delimiter='\t')) != HEADER:
                raise ValueError('Check year and fields')
            for i, data in enumerate(stream, 1):
                if data.startswith(prefixes):
                    item = row(data.decode('cp1252').rstrip('\r\n'), year)
                    out.writerow([year, i+7, *item])
                    tally['selected'] += 1
                    tally['cents'] += item[5]
            if i != expected:
                raise ValueError('Reported and scanned counts differ')
    with file.open('rb') as f:
        digest = hashlib.file_digest(f, 'sha256').hexdigest()
    return dict(year=year, file=file.name, bytes=file.stat().st_size, sha256=digest, url=URL,
                as_of=hdr[4], created=hdr[2], rows=i, **tally)


def process(folder, dest, start, end):
    dest = dest.resolve()
    if dest.is_relative_to(Path(__file__).resolve().parents[1]) or end < start:
        raise ValueError('Use an external directory and valid year range')
    dest.mkdir(parents=True, exist_ok=False)
    manifest = []
    with (dest/'private.csv').open('x', newline='', encoding='utf8') as fh:
        out = csv.writer(fh)
        out.writerow(['start', 'line', *HEADER[:5], 'cents', *HEADER[6:]])
        for year in range(start, end+1):
            file = folder / f'Fiscal Year {year} - {year+1}.txt.zip'
            result = scan(file, year, out)
            manifest.append(result)
            print(year, result['rows'], result.get('selected', 0), flush=True)
    (dest/'osc.json').write_text(json.dumps(manifest, indent=2)+'\n', encoding='utf8', newline='\n')


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('folder', type=Path)
    ap.add_argument('dest', type=Path)
    ap.add_argument('first', type=int)
    ap.add_argument('last', type=int)
    args = ap.parse_args()
    process(args.folder, args.dest, args.first, args.last)
