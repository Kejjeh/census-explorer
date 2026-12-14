"""Explicit statewide ICR source review. Only financial summaries leave the cache."""
import argparse
import json
from pathlib import Path
import re
from urllib.request import urlopen

from . import funding, annual_accounts as aa

KEYS = 'start end net other expense operating income cash currentAssets currentLiabilities longTerm depreciation capex capitalPrincipal balanceGap grantMismatch otherMismatch'.split()


def emit(*r):
    print('STATE',json.dumps(r, separators=(',',':')), flush=True)


def review(folder, year, fetch):
    if folder.resolve().is_relative_to(aa.ROOT):
        raise ValueError('Use an external cache')
    folder.mkdir(exist_ok=True, parents=True)
    pins = [json.loads((funding.CONFIG/name).read_bytes())[str(year)]
            for name in ['ny_icr_dictionary.json','ny_icr_payers.json']]
    for p in pins:
        path = folder/p['file']
        if fetch and not path.exists():
            with urlopen(p['url'],timeout=80) as r:
                data = r.read(p['bytes']+1)
            if len(data)!=p['bytes']:
                raise ValueError('Source size changed')
            path.write_bytes(data)
    with funding.checked_archive(folder,pins[0]) as z:
        spec = aa.schema(z,year)
        funding.check_dictionary(z,year)
    with funding.checked_archive(folder,pins[1]) as z:
        names = z.namelist()
        if len(names)!=len(set(names)):
            raise ValueError('Duplicate ZIP member')
        for name in sorted(names):
            m = re.fullmatch(str(year)+r'_(\d{7})_ICR_Audited\.csv',name)
            if not m:
                emit('other',name)
                continue
            stem = m[1]
            raw = z.read(name)
            try:
                a = aa.extract(raw,stem,year,spec)
                v = dict(zip(aa.COLUMNS,aa.reconcile(a)))
            except ValueError as exc:
                emit('exception',year,stem,str(exc))
                continue
            try:
                fund = funding.summarize(funding.fields(raw,stem,year),year,v['net'],v['gross'])[-1]
            except ValueError as exc:
                emit('funding_exception',year,stem,str(exc))
                fund = {}
            emit('row',year,stem,[v[k] for k in KEYS],
                 [fund.get(k) for k in (90,193,196,370,'scope')],a['assets'],a['liabilities'])


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('folder',type=Path)
    parser.add_argument('year',type=int)
    parser.add_argument('--fetch',action='store_true')
    review(**vars(parser.parse_args()))
