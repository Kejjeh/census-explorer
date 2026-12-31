"""Read public NYC Health + Hospitals CMS v3 tall files. Retain a fixed basket only."""
import csv
import hashlib
import json
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import urlopen

SOURCES = json.loads((Path(__file__).resolve().parents[1]/'config/ny_rate_sources.json').read_text())
BASKET = {'APR-DRG': {'540-1','560-1','194-1','139-1','302-1','301-1','140-1','720-1','045-1','249-1'}}
PLANS = {('ANTHEM','Blue Access Large Group'),('ANTHEM','Blue Access Small Group'),
         ('ANTHEM','Small Group EPO_PPO'),('Healthfirst','Small Group'),
         ('Anthem HealthPlus','EXCHANGE'),('Healthfirst','EXCHANGE')}
FIELDS = ['description','code|1','code|1|type','code|2','code|2|type','code|3','code|3|type',
          'modifiers','billing_class','setting','drug_unit_of_measurement','drug_type_of_measurement',
          'standard_charge|gross','standard_charge|discounted_cash','payer_name','plan_name',
          'standard_charge|negotiated_dollar','standard_charge|negotiated_algorithm',
          'standard_charge|negotiated_percentage','median_amount','10th_percentile','90th_percentile',
          'count','standard_charge|methodology']


def extract(rows):
    names, identity, header = next(rows), next(rows), next(rows)
    if header[:24]!=FIELDS or names[:7]!=['hospital_name','last_updated_on','as_of_date','version',
                                        'location_name','hospital_address','license_number|NY'] or identity[3]!='3.0.0':
        raise ValueError('Unexpected rate schema')
    plans, amounts, titles = set(), {}, {}
    n = 0
    for r in rows:
        if not r or r==['']:
            continue
        if len(r)!=len(header):
            raise ValueError(f'Wrong field count {len(r)} for {identity[4]} at {n+1}')
        n+=1
        if r[8].lower()!='facility' or r[7]:
            continue
        code, typ = r[1], r[2]
        if code not in BASKET.get(typ,()):
            continue
        if r[9].lower()!='inpatient':
            continue
        plans.add((r[14],r[15]))
        if (r[14],r[15]) not in PLANS or r[23]!='Case Rate':
            continue
        if not re.fullmatch(r'[0-9]+(?:\.[0-9]+)?',r[16]) or r[17] or r[18]:
            continue
        price=Decimal(r[16])
        if not 0<price<10000000 or price!=price.quantize(Decimal('0.01')):
            continue
        key = (typ,code,r[14],r[15],r[23])
        amounts.setdefault(key,set()).add(int(price*100))
        titles[code] = r[0][:90]
    result = [list(k)+[min(v)] for k,v in sorted(amounts.items()) if len(v)==1]
    return identity[1:7],n,result,sorted(plans),titles,len(amounts)-len(result)


def review(item):
    pfi, url = item
    with TemporaryDirectory() as folder:
        path=Path(folder)/'prices.csv'
        h=hashlib.sha256()
        with urlopen(url,timeout=110) as r, path.open('wb') as out:
            expected=int(r.headers['Content-Length'])
            while block:=r.read(1024*1024):
                h.update(block)
                out.write(block)
                if out.tell()>900000000:
                    raise ValueError('Over review budget')
            if out.tell()!=expected:
                raise ValueError('Incomplete file')
        at=datetime.now(timezone.utc).isoformat(timespec='seconds')
        with path.open(encoding='utf-8-sig',errors='replace',newline='') as src:
            identity,n,result,plans,titles,conflicts=extract(csv.reader(src))
        pin=json.loads((Path(__file__).resolve().parents[1]/'config/ny_rate_checks.json').read_bytes())[pfi]
        if (identity[0],identity[1],identity[5],n,h.hexdigest(),expected)!=(
                pin['updated'],pin['as_of'],pin['certificate']+'|NY',pin['rows'],pin['sha256'],pin['bytes']):
            raise ValueError('Source changed for '+pfi)
        if not titles or not plans or conflicts:
            raise ValueError('Insufficient rate evidence')
        print('Verified',pfi,at,n,len(result),h.hexdigest())
        return pfi,result


def comparison(reviews):
    codes=sorted(BASKET['APR-DRG'])
    plans=sorted(' · '.join(p) for p in PLANS)
    sites={}
    for pfi,rows in reviews:
        if pfi in sites:
            raise ValueError('Duplicate site')
        data={(code,payer+' · '+plan):amount for typ,code,payer,plan,method,amount in rows
              if typ=='APR-DRG' and method=='Case Rate'}
        if len(data)!=len(codes)*len(plans) or len(data)!=len(rows):
            raise ValueError('Missing or repeated rates')
        sites[pfi]=[[data[c,p] for p in plans] for c in codes]
    return dict(codes=codes,plans=plans,sites=sites)


def serialize(obj):
    return (json.dumps(obj,ensure_ascii=False,separators=(',',':'))+'\n').encode()


def bundle(mix,rates):
    obj=dict(release='hospitals-20261212T234725+0000',payerMix=mix,payerRates=rates)
    raw=serialize(obj)
    if hashlib.sha256(raw).hexdigest()!='27717ff2919d9fb72c0470a84c80a3912772e171720c562f2b42d95346dd6f4f':
        raise ValueError('Unexpected payer release. Review both sources before changing any pins.')
    return raw


def main():
    import argparse
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--fetch',action='store_true',required=True)
    parser.add_argument('--metrics',type=Path)
    parser.add_argument('--out',type=Path)
    args=parser.parse_args()
    if bool(args.metrics)!=bool(args.out):
        parser.error('Supply both --metrics and --out to create a local package')
    if args.out and args.out.resolve().is_relative_to(Path(__file__).resolve().parents[1]):
        parser.error('Keep the generated file outside the repository')
    with ThreadPoolExecutor(3) as pool:
        items=sorted((k,u) for k,u in SOURCES.items() if u.startswith('https://nychh.pt.panaceainc.com/MRFDownload/nychh/'))
        actual=comparison(pool.map(review,items))
    if hashlib.sha256(serialize(actual)).hexdigest()!='42353732b59ff0fd05b250bb4d6497ca475c7a84ad0acb81c0e4fdf3a525d224':
        raise ValueError('Rate table changed')
    if args.out:
        raw=bundle(json.loads(args.metrics.read_bytes()),actual)
        with args.out.open('xb') as out:
            out.write(raw)
    print('Verified every plan, code, location and amount')


if __name__ == '__main__':
    main()
