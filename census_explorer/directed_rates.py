"""Review public NY managed-care add-on schedules with explicit network opt-in."""
import argparse
import hashlib
import html
import json
import re
import subprocess
import urllib.request
from pathlib import Path

BASE = 'https://healthweb-back.health.ny.gov/'
SOURCES = {
    'op24': BASE + 'health_care/medicaid/rates/updates/2024/medicaid_hmo_safety_net_rate_add-ons_apr2024-mar2025.htm',
    'op25': BASE + 'health_care/medicaid/rates/updates/2025/2025-10-16_safety_net_ltr.htm',
    'hh25': BASE + 'health_care/medicaid/rates/updates/2026/acr_nyc_hh_add-ons.htm',
    'ip24': BASE + 'facilities/hospital/reimbursement/apr-drg/rates/ffs/2024/10-01/pub_ip_mmc_oct2024.pdf',
}


def read(folder, key, fetch=False):
    url = SOURCES[key]
    file = folder / url.split('/')[-1]
    if fetch and not file.exists():
        folder.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(url, timeout=60) as response:
            data = response.read(10000000)
        if len(data) >= 10000000:
            raise ValueError('Unexpected file size')
        with file.open('xb') as out:
            out.write(data)
    data = file.read_bytes()
    if file.suffix == '.pdf':
        if not data.startswith(b'%PDF-'):
            raise ValueError('Expected PDF')
        body = subprocess.check_output(['pdftotext', '-layout', str(file), '-']).decode('utf8')
    else:
        body = html.unescape(re.sub(r'<[^>]*>', ' ', data.decode('utf8', errors='replace')))
    return hashlib.sha256(data).hexdigest(), ' '.join(body.split())


def review(folder, fetch):
    checked = []
    for key in SOURCES:
        try:
            digest, text = read(folder, key, fetch)
            rows = re.split(r'\b(\d{7})\b', text)
            print(key, digest, len(rows)//2)
            table = {}
            for i in range(1, len(rows), 2):
                amounts = re.findall(r'\$[\s]*([\d,]+\.\d\d)', rows[i+1])
                if key == 'ip24':
                    if rows[i] == '7000014':
                        print('COLUMN_CHECK', amounts[:16])
                    if len(amounts) < 11:
                        continue
                if amounts:
                    table[rows[i]] = amounts[:3] if key != 'ip24' else amounts[8:9]
            print(key+'='+json.dumps(table, separators=(',', ':')))
            if table:
                checked.append(key)
        except Exception as exc:
            print(key, type(exc).__name__, str(exc)[:90])
            continue

    if not {'ip24', 'op24'} <= set(checked):
        raise ValueError('Incomplete managed care schedule source review')


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('folder', type=Path)
    p.add_argument('--fetch', action='store_true')
    args = p.parse_args()
    review(args.folder, args.fetch)
