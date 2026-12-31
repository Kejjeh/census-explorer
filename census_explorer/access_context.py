"""Explicit, offline-first ACS 2019–23 five-year county access summary."""
import argparse
import csv
import hashlib
import json
import math
import re
import shutil
import urllib.request
from pathlib import Path

BASE = 'https://www2.census.gov/programs-surveys/acs/summary_file/2023/table-based-SF/data/5YRData/'
TABLES = {'B08201': 'no_vehicle_share', 'B17001': 'poverty_share'}
NY = {f'36{i:03}' for i in range(1, 124, 2)}


def proportion(total, numerator, total_moe, numerator_moe):
    if total <= 0 or not 0 <= numerator <= total or min(total_moe, numerator_moe) < 0:
        raise ValueError('ACS count or uncertainty unavailable')
    p = numerator / total
    component = (p * total_moe) ** 2
    variance = numerator_moe**2 - component
    fallback = variance < 0
    if fallback:
        variance = numerator_moe**2 + component
    return [round(100*p, 3), round(100*math.sqrt(variance)/total, 3)], fallback


def extract(lines, table):
    records = csv.reader(lines, delimiter='|')
    header = [v.strip().upper() for v in next(records)]
    if header[0] not in ('GEO_ID', 'GEOID'):
        raise ValueError(header[:5])
    keys = [f'{table}_{kind}{i:03}' for kind in 'EM' for i in [1, 2]]
    if any(header.count(k) != 1 for k in keys):
        raise ValueError('Duplicate or missing indicator')
    indices = [header.index(k) for k in keys]
    found, fallback = {}, []
    for row in records:
        if not row or not re.fullmatch(r'0500000US36\d{3}', row[0]):
            continue
        key = row[0][-5:]
        if key in found or len(row) != len(header):
            raise ValueError('Duplicate county or width mismatch')
        found[key], ratio = proportion(*(int(row[i]) for i in indices))
        if ratio:
            fallback.append(key)
    if set(found) != NY:
        raise ValueError('County coverage mismatch')
    return found, sorted(fallback)


def build(folder, fetch=False):
    summary = {'period': '2019-2023', 'product': 'ACS 5-year', 'geography': '2023 US county',
               'confidence': 90, 'sources': {}, 'counties': {k: {} for k in sorted(NY)}}
    for table, name in TABLES.items():
        item = folder / f'acsdt5y2023-{table.lower()}.dat'
        url = BASE + item.name
        if fetch and not item.exists():
            folder.mkdir(exist_ok=True, parents=True)
            tmp = item.with_suffix('.part')
            with urllib.request.urlopen(url, timeout=150) as stream, tmp.open('wb') as out:
                shutil.copyfileobj(stream, out)
            tmp.rename(item)
        with item.open('rb') as raw:
            digest = hashlib.file_digest(raw, 'sha256').hexdigest()
        with item.open(encoding='utf-8-sig') as rows:
            values, fallback = extract(rows, table)
        for k, v in values.items():
            summary['counties'][k][name] = v
        summary['sources'][table] = {'sha256': digest, 'url': url, 'ratioFallback': fallback}
    return summary


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('input', type=Path)
    parser.add_argument('--fetch', action='store_true')
    opts = parser.parse_args()
    print('NY_ACCESS=' + json.dumps(build(opts.input, opts.fetch), separators=(',', ':'), sort_keys=True))
