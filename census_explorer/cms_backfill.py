"""Verify and build all 14 CMS vintages in a new private directory."""
import argparse
import json
from pathlib import Path
from . import cms_acquire as acq, cms_history as cms


def backfill(out, *, fetch=False, inputs=None):
    if fetch == (inputs is not None):
        raise ValueError('Choose explicit --fetch or a local --inputs folder')
    if out.exists() or out.is_symlink():
        raise FileExistsError(out)
    out.mkdir(parents=True)
    catalog = json.loads(cms.SOURCES.read_bytes(), object_pairs_hook=cms.unique_fields)['sources']
    if set(catalog) != set(cms.REVIEW) or set(catalog) != {str(y) for y in range(2011, 2025)}:
        raise ValueError('Incomplete source inventory')
    if fetch:
        inputs = out / 'originals'
        inputs.mkdir()
        opener = acq.build_opener(acq.NoRedirect())
    pins = {}
    for year, desc in sorted(catalog.items()):
        url = desc['url']
        path = inputs / url.rsplit('/', 1)[1]
        raw = acq.retrieve(opener, url, year) if fetch else path.read_bytes()
        signature = cms.REVIEW[year]
        if cms.sha(raw) != signature['sha256'] or len(raw) != signature['bytes']:
            raise ValueError('CMS file changed, review required for ' + year)
        if fetch:
            with path.open('xb') as stream:
                stream.write(raw)
        _, coverage = cms.parse(raw, int(year), desc)
        if any(coverage[k] != signature[k] for k in ('rows','national_rows','ccn_count')):
            raise ValueError('CMS coverage mismatch in '+year)
        print('Verified', year, coverage['national_rows'], coverage['rows'], coverage['ccn_count'], flush=True)
        if fetch:
            pins[year] = dict(url=url, sha256=signature['sha256'], retrieved_utc=cms.utc_now().isoformat())
    pinfile = out / 'pins.json' if fetch else inputs.parent / 'pins.json'
    if fetch:
        pinfile.write_text(json.dumps(pins, indent=2)+'\n', encoding='utf8')
    elif set(json.loads(pinfile.read_bytes())) != set(catalog):
        raise ValueError('Local input requires complete original acquisition timestamps')
    panel = cms.build(out / 'panel', inputs=inputs, pins=pinfile)
    print('Verified panel', panel['rows'], 'New York reports in', len(panel['sources']), 'editions')
    return panel


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--out', type=Path, required=True)
    source = cli.add_mutually_exclusive_group(required=True)
    source.add_argument('--fetch', action='store_true')
    source.add_argument('--inputs', type=Path)
    backfill(**vars(cli.parse_args()))
