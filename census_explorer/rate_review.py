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
BASKET = {'APR-DRG': {'540-1','560-1','194-1','139-1','302-1','301-1','140-1','720-1','045-1','249-1'},
          'CPT': {'70551','74177','71046','99284','99285','70450','73721','45378','80053','72148'}}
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
        if r[9].lower()!=('inpatient' if typ=='APR-DRG' else 'outpatient'):
            continue
        plans.add((r[14],r[15]))
        if (r[14],r[15]) not in PLANS or r[23]!='Case Rate' or typ!='APR-DRG':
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
        print('CHECK',pfi,json.dumps([identity,n,h.hexdigest(),expected,at,len(result),conflicts]),flush=True)
        if pfi in ('1165','1438'):
            print('TITLES',pfi,json.dumps(titles))

        for key in sorted(set(v[1] for v in result)):
            print('PRICE',pfi,key,json.dumps([v[2:] for v in result if v[1]==key],separators=(',',':')),flush=True)


if __name__ == '__main__':
    with ThreadPoolExecutor(3) as pool:
        jobs=[pool.submit(review,(k,url)) for k,url in SOURCES.items() if 'nychh.pt.panaceainc.com/' in url]
        for job in jobs:
            job.result()
