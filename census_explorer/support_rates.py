"""Reproduce the New York managed-care schedule and the CMS DSH acquisition."""
import argparse
import csv
from pathlib import Path
import re
from .acquire_support import read, emit

DOH = 'https://healthweb-back.health.ny.gov/facilities/hospital/reimbursement/apr-drg/rates/ffs/'
DSH = 'https://download.medicaid.gov/data/disproportionate-share-hospital-dsh-payments-annual-reporting-requirements.88ti-fz9c.csv'
BOOKS = """2026/04-01-2026/docs/pub_ip_apr26_mmc.xlsx
2026/01-01-2026/docs/pub_ip_jan26_mmc.xlsx
2025/04-01-2025/docs/pub_ip_apr2025_mmc.xlsx
2025/01-01-2025/docs/pub_ip_jan2025_mmc.xlsx
2024/10-01/pub_ip_mmc_oct2024.xlsx
2024/04-01-2024/docs/pub_ip_apr2024_mmc.xlsx
2024/01-01-2024/docs/pub_ip_jan2024_mmc.xlsx
2023/docs/04-01-2023/pub_ip_apr2023_mmc_rev.xlsx
2023/docs/04-01-2023/pub_ip_apr2023_mmc.xlsx
2023/docs/2023-06-21_pub_ip_jan2023_mmc.xlsx
2022/docs/2023-03-13_pub_ip_apr2022_revised_mmc.xlsx
2022/docs/2022-04-01_pub_ip_mmc_apr2022.xlsx
2022/docs/2022-01-01_pub_ip_mmc_jan2022.xlsx
2021/docs/2021-12-01_pub_ip_mmc_dec2021.xlsx
2021/docs/2021-10-01_pub_ip_mmc_oct2021_rev.xlsx
2021/docs/2021-10-01_pub_ip_mmc_oct2021.xlsx
2021/docs/2021-09-10_pub_ip_mmc_jan2021.xlsx
2021/docs/2021-05-21_pub_ip_mmc_jan2021.xlsx""".split()


def workbook(path, key):
    from openpyxl import load_workbook
    book = load_workbook(path, read_only=True, data_only=True)
    try:
        for sh in book.worksheets:
            rows = list(sh.iter_rows(values_only=True))
            labels = [(i, j, ' '.join(str(v).split())) for i, row in enumerate(rows[:12])
                      for j, v in enumerate(row) if re.search(r'distress|safety\s*net|vital access|sole community|critical access|NYC H\+', str(v), re.I)]
            emit('sheet', key, sh.title, len(rows), str(rows[0][0])[:115], labels)
            for i, j, label in labels:
                if not re.search(r'distress|safety\s*net', label, re.I):
                    continue
                results = []
                for line, row in enumerate(rows, 1):
                    cert = str(row[0]).strip()
                    if not re.fullmatch(r'\d{7}', cert) or not isinstance(row[j], (float, int)) or not row[j]:
                        continue
                    results.append([line, cert, str(row[1]).strip()[:88], round(row[j], 4)])
                emit('addons', key, sh.title, j, results)
    finally:
        book.close()


def collect(root, fetch):
    dsh = read(root, 'dsh', DSH, 'csv', fetch)
    if dsh:
        with dsh.open(encoding='utf-8-sig', errors='replace') as stream:
            r = csv.reader(stream)
            header = next(r)
            if 'Year' in header and 'State' in header:
                emit('dshheader', header)
                data = [v for v in r if len(v) == len(header) and v[header.index('State')].lower() in ('ny', 'new york')]
                emit('dshcoverage', len(data), sorted(set(x[header.index('Year')] for x in data)))
            else:
                emit('unconfirmed', 'dsh')
    for i, ref in enumerate(BOOKS):
        key = f'rate{i:02d}'
        path = read(root, key, DOH+ref, 'xlsx', fetch)
        if path:
            try:
                workbook(path, key)
            except Exception as e:
                emit('unreadable', key, type(e).__name__)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('cache', type=Path)
    ap.add_argument('--fetch', action='store_true')
    opts = ap.parse_args()
    folder = opts.cache.resolve()
    if folder.is_relative_to(Path(__file__).resolve().parents[1]):
        raise ValueError('Keep the cache outside Git')
    folder.mkdir(exist_ok=True, parents=True)
    collect(folder, opts.fetch)
