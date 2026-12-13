"""Manual format review of public hospital standard charges and state ICR sources."""
import csv
import json
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from urllib.request import Request, urlopen

SOURCES = json.loads((Path(__file__).resolve().parents[1]/'config/ny_rate_sources.json').read_text())
ICR = 'https://health.data.ny.gov/download/whw3-ek2d/application%2Fx-zip-compressed'


def review(item):
    pfi, url = item
    try:
        with urlopen(Request(url, headers={'Origin':'https://kejjeh.github.io'}), timeout=60) as r:
            size = r.headers.get('Content-Length')
            cors = r.headers.get('Access-Control-Allow-Origin')
            head = r.read(200000)
            print('SOURCE', pfi, size, cors, r.headers.get('Content-Type'), repr(head[:45]))
            if pfi in ('1176', '1165', '1438') and not head.startswith(b'PK'):
                lines = head.decode('utf-8-sig', errors='replace').splitlines()
                for i, row in enumerate(csv.reader(lines)):
                    if i == 4:
                        break
                    print('SCHEMA', pfi, i, len(row), repr(row[:24])[:800])
    except (OSError, ValueError, csv.Error) as e:
        print('Unavailable', pfi, type(e).__name__, getattr(e,'code',None))
        return False
    return True


if __name__ == '__main__':
    with ThreadPoolExecutor(3) as pool:
        if not all(list(pool.map(review, dict(ICR=ICR, **SOURCES).items()))):
            raise SystemExit('Some sources need review')
