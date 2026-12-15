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


def rows(text):
    parts = re.split(r'\b(\d{7})\b', text)
    for i in range(1, len(parts), 2):
        found = re.findall(r'\$\s*([\d,]+\.\d\d)', parts[i+1])
        if found:
            yield parts[i], [int(v.replace(',', '').replace('.', '')) for v in found]


def check(key, text, pack):
    # A historical release is admitted only with its exact document digest.
    table = pack['schedule']
    if key != 'ip24':
        wanted = {'op24': {c: r[1:4] for c, r in table.items()},
                  'op25': pack['safety25'], 'hh25': pack['acr25']}[key]
        seen, n = set(), 0
        for cert, amounts in rows(text):
            if cert not in wanted or amounts[:3] != [v*100 for v in wanted[cert]]:
                raise ValueError((key, cert, 'Unreviewed price or provider'))
            seen.add(cert)
            n += 1
        print(key, n, 'provider rows', len(seen), 'certificates')
        if set(wanted) != seen or n != {'op24': 73, 'op25': 19, 'hh25': 11}[key]:
            raise ValueError('Provider count mismatch')
        return
    # First two sections of the October publication. Each has twelve currency
    # fields. Acute column 12 is the ninth, exempt psych column 6 the seventh.
    # Match by section, since there may be multiple billing rows per certificate.
    found = {k: [] for k in table}
    for cert, amounts in rows(text):
        if cert in table and len(amounts) >= 12:
            found[cert].append((amounts[8], amounts[6]))
    for cert, rate in table.items():
        candidates = found[cert]
        # Same certificate may have multiple acute entries before psychiatry.
        while candidates and candidates[0][0] == rate[4]*100:
            candidates = candidates[1:]
        if len(candidates) == len(found[cert]) or not candidates or candidates[0][1] != rate[5]*100:
            raise ValueError((cert, 'Review acute and exempt section matches', found[cert][:4]))
    print(key, len(found), 'acute and exempt pairs verified')


def review(folder, fetch):
    pack = json.loads((Path(__file__).resolve().parents[1] / 'intelligence/directed.json').read_bytes())
    for key in SOURCES:
        digest, text = read(folder, key, fetch)
        print(key, digest)
        if digest != pack['sha256'][key]:
            raise ValueError('NY DOH source changed. Preserve the prior schedule and review the revision.')
        check(key, text, pack)


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('folder', type=Path)
    p.add_argument('--fetch', action='store_true')
    args = p.parse_args()
    review(args.folder, args.fetch)
