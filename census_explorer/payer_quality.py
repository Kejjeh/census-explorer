"""Build aggregate, definition-aware payer diagnostics from pinned NY hospital inputs."""
import argparse
from collections import Counter
from datetime import date
from hashlib import sha256
import json
from pathlib import Path
from statistics import median
from zipfile import ZipFile

from . import payer_revenue as payer
from .commercial_mix import SQL

ROOT = Path(__file__).resolve().parents[1]
DETAIL = {
    'nonprofit': (303,), 'commercial': (304,), 'selfInsured': (308,), 'mixed': (307,),
    'medicare': (301,), 'medicareManaged': (305,), 'medicaid': (302,), 'medicaidManaged': (306,),
    'essential': (315, 316, 317), 'workers': (309,), 'auto': (310,), 'uninsured': (311,),
    'other': (312, 313, 314)
}


def bp(x, base):
    return round(10000*x/base) if x is not None else None


def detail(a, base):
    """Signed all-service amounts before shared adjustments. Preserve sparse cells."""
    totals = {}
    for key, items in DETAIL.items():
        value = sum(a.get(i, 0) - a.get(payer.ALLOW[i-301], 0) for i in items)
        totals[key] = value if any(i in a or payer.ALLOW[i-301] in a for i in items) else None
    if sum(v or 0 for v in totals.values()) != base:
        raise ValueError('Components do not reconcile')
    return [bp(totals[k], base) for k in DETAIL], any(v is not None and v < 0 for v in totals.values())


def annual(accounts):
    out = {}
    for cert, rows in accounts['history'].items():
        for values in rows:
            v = dict(zip(accounts['columns'], values, strict=True))
            key = (cert, v['year'])
            if key in out:
                raise ValueError('Duplicate account')
            if v['other'] is None or v['operating'] is None:
                out[key] = None
                continue
            revenue = v['net'] + v['other']
            if revenue - v['expense'] != v['operating']:
                raise ValueError('Scope mismatch')
            days = (date.fromisoformat(v['end']) - date.fromisoformat(v['start'])).days + 1
            out[key] = (v['net'], v['operating']/revenue if revenue > 0 and days in (365,366) else None)
    return out


def benchmark(rows, volume, accounts):
    from scipy.stats import pearsonr, spearmanr
    from threadpoolctl import threadpool_limits
    from .evidence import fixed_effects
    common, model = [], []
    for c, y, net, _, base, core, mixed, *_ in rows:
        if core is None:
            continue
        v = accounts[c, y]
        if v and v[0] != net:
            raise ValueError('Mismatched net patient revenue')
        if v and v[1] is not None:
            model.append((c, y, net, v[1], base, core, mixed))
        if y == 2024:
            common.append((core/base, (core+mixed)/base, volume.get((c,y)), mixed/base))
    matched = [r for r in common if r[2] is not None]
    columns = list(zip(*matched))
    corr = [[round(float(f(columns[i], columns[2]).statistic),4) for f in (pearsonr,spearmanr)]
            for i in (0,1)]
    panels = {}
    with threadpool_limits(limits=1):
        for start in (2010, 2022):
            usable = [r for r in model if r[1] >= start]
            counts = Counter(r[0] for r in usable)
            usable = [r for r in usable if counts[r[0]] > 1]
            panels[str(start)] = [fixed_effects(usable, b) for b in (False, True)]
    return dict(common=len(common), matched=len(matched), correlations=corr,
                medians=[round(median(v[i] for v in common)*100,2) for i in (0,1,3)],
                sensitive=sum(v[3] >= .1 for v in common), operating=panels)


def build(db, folder, source):
    from .evidence import PINS_REVIEWED, inputs
    rows, counts = payer.build(db, folder)
    _, _, meta = inputs(db, dict(rows=rows, counts=counts))
    if any(meta[k] != v for k,v in PINS_REVIEWED.items()):
        raise ValueError('Input release changed')
    normalized = json.loads(source.read_bytes())
    if normalized['release'] != meta['release']:
        raise ValueError('Different account release')
    accounts = annual(normalized)
    directory = db.execute("""SELECT certificate, year, report, net, gross FROM icr
                           WHERE certificate IN (SELECT certificate FROM sites)
                           ORDER BY certificate, year""").fetchall()
    if len(directory) != len(accounts) or set(accounts) != {(c,y) for c,y,*_ in directory}:
        raise ValueError('Account coverage changed')
    volumes = db.execute(SQL+' ORDER BY 1,2').fetchall()
    volume = {(c,y): share for c,y,share,*_ in volumes}
    if len(volume) != len(volumes) or len(volume) != 1543 or not all(0<=x<=1 for x in volume.values()):
        raise ValueError('Review SPARCS coverage')
    mix = db.execute("SELECT release_id,artifact_sha256 FROM sources WHERE source_id='mix'").fetchall()
    if mix != [(meta['release'], 'f9b74292adbfd028b33fcb0597aa821b29fbcf66d62b3d556f8315f051b2fc96')]:
        raise ValueError('Unexpected SPARCS mix')
    received = json.loads((ROOT/'intelligence/NY-hospital-payers.json').read_bytes())['payerMix']
    if payer.publishable(rows) != received:
        raise ValueError('Published payer summary changed')
    panel = {(c,y): [bp(a,n), bp((a or 0)+b,n), bp(md,n), bp(mc,n)]
             for c,y,net,m,n,a,b,md,mc in rows}
    pins = json.loads(payer.PINS.read_bytes())
    history, breakdown, signed, why = {}, {}, [], {}
    with ZipFile(folder/pins['2024']['file']) as summary:
        for cert,y,name,net,gross in directory:
            values = panel.get((cert,y), [None]*4)
            history.setdefault(cert,[]).append([y,*values,bp(volume.get((cert,y)),1)])
            if y != 2024:
                continue
            a = payer.fields(summary.read(name),cert[:7],y)
            checked = payer.reconcile(a,net,gross)
            if isinstance(checked,str):
                why[cert] = checked
                continue
            breakdown[cert], negative = detail(a, checked[0])
            if negative:
                signed.append(cert)
    if set(breakdown) != set(received):
        raise ValueError('2024 coverage mismatch')
    return dict(version=1,release=meta['release'], columns=list(DETAIL), history=history,
                detail=breakdown,signed=signed,excluded=why, matched=benchmark(rows,volume,accounts),
                historyHash=sha256(source.read_bytes().replace(b'\r\n', b'\n')).hexdigest())


def main():
    import duckdb
    parser=argparse.ArgumentParser(description=__doc__)
    for arg in ('warehouse','archives','history','output'):
        parser.add_argument(arg, type=Path)
    args=parser.parse_args()
    if args.output.resolve().is_relative_to(ROOT):
        parser.error('Use a fresh output path outside the repository')
    with duckdb.connect(str(args.warehouse),read_only=True) as db:
        data = build(db,args.archives,args.history)
    raw=(json.dumps(data,separators=(',',':'),sort_keys=True,allow_nan=False)+'\n').encode()
    with args.output.open('xb') as out:
        out.write(raw)
    print(len(raw),sha256(raw).hexdigest(),data['matched'])


if __name__=='__main__':
    main()
