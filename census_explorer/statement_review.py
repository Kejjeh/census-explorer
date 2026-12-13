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
# Pin the archive identity from the initial review. Restrict output to specific
# pages and inclusive line numbers in the financial statements and notes.
DOCUMENT_HASHES = {
    'SBH24': '5798aa8ede1029e7e7ee7e4b2e9137ada061b0e53c406df416f790fda642c142',
    'SBH25': 'fb539904acbb2ce00240120ad28d0f903e0a8aa0048776b8268d01799920933f',
    'JAM24': 'a3c367972e2c63ea524398bf1851c706c6f324fdac3174a09f17211694927534',
    'JAM25': 'f9e603de6794fc315dab8eda8d04ab16d3615b5e798d052986c5efcc479fb936',
    'WYC24': '58588e2eb5fa1a0e08fa7846226e98880c78d0f04df0a2e9a6a6fba21788e6fb',
}
WINDOWS = {
    'SBH24': {7: (1, 29), 11: (24, 33), 19: (13, 24)},
    'SBH25': {7: (1, 29), 11: (9, 39), 19: (13, 24)},
    'JAM24': {8: (1, 22), 9: (35, 41), 14: (30, 41), 21: (12, 19)},
    'JAM25': {8: (1, 21), 9: (31, 36), 14: (14, 24), 20: (16, 41)},
    'WYC24': {8: (1, 24), 12: (6, 18), 32: (9, 32)},
}
# Include only approved financial terms, year labels and formatted money.
TERM = re.compile(
    r'\b(?:20[012]\d|accrued|accrual|add[- ]on|amounts?|same|respectively|total|approximately|net|gross|'
    r'patient|service|operating|receipts?|payments?|other|millions?|thousands?|fiscal|calendar|year|funds?|'
    r'grants?|revenues?|income|loss|subsidies|subsidy|support|expenses?|excess|deficiency|cash|flows?|'
    r'medicaid|medicare|directed|dpt|sdp|dpp|state|recognized|recognition|receivables?|received|'
    r'supplemental|vapap|vap|qip|vbp|dsrip|dsh|advances?|safety[- ]net|included|includes|'
    r'financing|financed|repaid|paid|repayment|recoupments?|recouped|refunded|deferred|forgiven|'
    r'long[- ]term|principal|interest|liabilities|liability|due|owed|payable|outstanding|balance|'
    r'care|enhanced|plans?|organizations?|managed|mcos?|third[- ]party|insur(?:ance|ers?)|'
    r'commercial|self[- ]pay|uninsured|capitation|premium|claims?|distributions?|uncompensated|'
    r'offset|reconciled|reconciliation|estimated|actual|portion|increase|decrease|distribution|'
    r'cumulative|payments?|disbursed|disbursements?|applied|earned|increased|reduced|earned|'
    r'effective|payors?|payers?|operations|activities|changes|assets|december|march|april|'
    r'for|and|from|in|as|of|at|on|to|or|during|after|before|but|no|not|subsequent|'
    r'hospital|medical|center|system|consolidated|combined|affiliates?|barnabas|jamaica|wyckoff|'
    r'heights|health|related|entities|subsidiaries|foundation|inc)\b|'
    r'\(?\$\s?\d+(?:,\d{3})*(?:\.\d+)?\)?|\(?\b\d{1,3}(?:,\d{3})+\b\)?|(?<=\s)[–—-](?=\s|$)', re.I)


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
        digest = sha256(path.read_bytes()).hexdigest()
        if DOCUMENT_HASHES[key] != digest:
            print(key, 'Changed source, review required')
            continue
        pdf = subprocess.run(['pdftotext', '-layout', str(path), '-'], capture_output=True, timeout=35)
        if pdf.returncode:
            print(key, 'Extraction failed')
            continue
        pages = pdf.stdout.decode(errors='replace').split('\f')
        print(key, 'DIGEST', digest, len(pages)-1)
        for i, (start, end) in WINDOWS[key].items():
            lines = pages[i-1].splitlines()
            for j in range(start-1, min(len(lines), end)):
                row = ' '.join(f'{m.start()}@{m[0]}' if re.search(r'[,\d–—-]', m[0])
                               else m[0] for m in TERM.finditer(lines[j])).replace('\t', ' ')
                if row:
                    print(key, f'p{i}.{j+1}', row[:240])
        checked += 1
    if checked != len(REPORTS):
        raise ValueError('Some audits were unavailable. Review per-report status.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('cache', type=Path)
    parser.add_argument('--fetch', action='store_true')
    options = parser.parse_args()
    review(options.cache, options.fetch)
