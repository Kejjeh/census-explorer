"""Opt-in public CMS CSV retrieval for independent review. Never promotes data."""
import argparse
import json
import re
import tempfile
from pathlib import Path
from urllib.request import HTTPRedirectHandler, Request, build_opener

from . import cms_history as cms


YEARS = tuple(str(y) for y in range(2011, 2024))
LIMIT = 20 * 1024 * 1024
INVENTORY = '1eec5086c66feac15839e95970d66c9c83be8d6680b9d4dc05946cf3f50d2bff'


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        raise ValueError('CMS redirects require source review')


def retrieve(opener, url, year):
    if not re.fullmatch(r'https://data\.cms\.gov/sites/default/files/\d{4}-\d{2}/'
                        r'[a-f0-9-]{36}/CostReport_' + re.escape(year) + r'_Final\.csv', url):
        raise ValueError('Invalid CMS file URL')
    request = Request(url, headers={'Accept-Encoding': 'identity'})
    with opener.open(request, timeout=60) as response:
        if response.status != 200 or response.geturl() != url:
            raise ValueError('Unexpected CMS response')
        length = response.headers.get('Content-Length')
        if length is not None and not 0 < int(length) <= LIMIT:
            raise ValueError('Invalid CMS response size')
        raw = response.read(LIMIT + 1)
        if not raw or len(raw) > LIMIT or (length is not None and len(raw) != int(length)):
            raise ValueError('Truncated or oversized CMS response')
        return raw


def acquire(out, years=YEARS, *, fetch=False):
    if not fetch:
        raise ValueError('Explicit --fetch is required')
    if not years or len(set(years)) != len(years) or set(years) - set(YEARS):
        raise ValueError('Choose unique CMS editions from 2011 to 2023')
    if out.exists() or out.is_symlink():
        raise FileExistsError(out)
    inventory = cms.SOURCES.read_bytes().replace(b'\r\n', b'\n')
    if cms.sha(inventory) != INVENTORY:
        raise ValueError('Review the changed CMS inventory before downloading')
    sources = json.loads(inventory, object_pairs_hook=cms.unique_fields)['sources']
    opener = build_opener(NoRedirect())
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out.parent) as temp:
        stage = Path(temp) / 'candidate'
        stage.mkdir()
        pins, coverage, seen = {}, {}, set()
        for year in years:
            meta = sources[year]
            url = meta['url']
            raw = retrieve(opener, url, year)
            stamp = cms.utc_now().isoformat()
            reports, stats = cms.parse(raw, int(year), meta)
            keys = {r['report_id'] for r in reports}
            if keys & seen:
                raise ValueError('Review repeated CMS reports across editions')
            seen.update(keys)
            path = stage / url.rsplit('/', 1)[1]
            with path.open('xb') as fh:
                fh.write(raw)
            pins[year] = dict(url=url, sha256=cms.sha(raw), retrieved_utc=stamp)
            coverage[year] = dict(stats, bytes=len(raw))
        candidate = dict(status='UNREVIEWED', pins=pins, coverage=coverage,
                         inventory_sha256=INVENTORY)
        with (stage / 'candidate.json').open('x', encoding='utf8') as stream:
            json.dump(candidate, stream, indent=2, sort_keys=True)
            stream.write('\n')
        if out.exists() or out.is_symlink():
            raise FileExistsError(out)
        stage.rename(out)
    return candidate


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--fetch', action='store_true', required=True)
    cli.add_argument('--out', required=True, type=Path)
    cli.add_argument('--years', nargs='+', choices=YEARS, default=YEARS)
    result = acquire(**vars(cli.parse_args()))
    print('UNREVIEWED CMS editions', sorted(result['pins']))
