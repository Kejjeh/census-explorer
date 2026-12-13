"""Collect restricted financial tokens from specifically identified public audits.

Never emit full statements, unfiltered source strings or personal information.
This review aids manual verification. It cannot assign payments to hospitals.
"""
import argparse
from hashlib import sha256
from pathlib import Path
import re
import subprocess
import urllib.request

REPORTS = {
    'SBH24': '2024-12-GSAFAC-0000375393',
    'SBH25': '2025-12-GSAFAC-0000421450',
    'JAM24': '2024-12-GSAFAC-0000376480',
    'JAM25': '2025-12-GSAFAC-0000424316',
    'WYC24': '2024-12-GSAFAC-0000382028',
}
HOSTS = ['https://app.fac.gov/dissemination/report/pdf/',
         'https://projects.propublica.org/nonprofits/download-audit?download=true&filename=']
# Include only approved financial terms, year labels and formatted money.
TERM = re.compile(
    r'\b(?:20[012]\d|accru\w{2,4}|add[- ]on|amounts?|same|respectively|total|approximately|net|gross|'
    r'patient|service|operating|receipts?|payments?|other|millions?|thousands?|fiscal|calendar|year|funds?|'
    r'grants?|revenue|income|loss|subsid\w{1,3}|support|expenses?|excess|deficiency|cash|flows?|'
    r'medicaid|medicare|directed|dpt|sdp|dpp|state|recognized|recognition|receivables?|received|'
    r'supplemental|vapap|vap|qip|vbp|dsrip|ds[h]|advance|safety[- ]net|included|includes|'
    r'for|and|from|in|as|of|at|on|to|or|during|after|before|but|no|not|subsequent|'
    r'hospital|center|system|consolidated|combined|affiliates|barnabas|jamaica|wyckoff)\b|'
    r'\(?\$\s?\d+(?:,\d{3})*(?:\.\d+)?\)?|\(?\b\d{1,3}(?:,\d{3})+\b\)?', re.I)
KEY = re.compile(r'\b(?:directed|dpt|dpp|sdp|vapap|vap|qip|dsrip|supplemental payment|'
                 r'total operating|net patient service revenue|loss from operations|operating loss)\b', re.I)


def review(folder, fetch):
    checked = 0
    for key, report in REPORTS.items():
        path = folder / (report + '.pdf')
        if fetch and not path.exists():
            folder.mkdir(exist_ok=True, parents=True)
            for host in HOSTS:
                try:
                    with urllib.request.urlopen(host + report, timeout=35) as response:
                        data = response.read(32_000_000)
                    if not data.startswith(b'%PDF-') or len(data) >= 32_000_000:
                        raise ValueError('Unexpected format')
                    path.write_bytes(data)
                    print(key, host, report)
                    break
                except (OSError, ValueError) as error:
                    print(key, type(error).__name__, getattr(error, 'code', None))
        if not path.exists():
            print(key, 'MISSING')
            continue
        pdf = subprocess.run(['pdftotext', '-layout', str(path), '-'], capture_output=True, timeout=35)
        if pdf.returncode:
            print(key, 'Extraction failed')
            continue
        pages = pdf.stdout.decode(errors='replace').split('\f')
        print(key, 'DIGEST', sha256(path.read_bytes()).hexdigest(), len(pages)-1)
        for i, page in enumerate(pages[:55], start=1):
            lines = page.splitlines()
            nearby = {n for j, s in enumerate(lines) if KEY.search(s)
                      for n in range(max(j-3, 0), min(len(lines), j+5))}
            for j in sorted(nearby):
                row = ' '.join(TERM.findall(lines[j])).replace('\t', ' ')
                if row:
                    print(key, f'p{i}.{j+1}', row[:180])
        checked += 1
    if checked != len(REPORTS):
        raise ValueError('Some audits were unavailable. Review per-report status.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('cache', type=Path)
    parser.add_argument('--fetch', action='store_true')
    options = parser.parse_args()
    review(options.cache, options.fetch)
