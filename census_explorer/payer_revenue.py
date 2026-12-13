"""Reconstruct payer amounts before unallocated deductions from audited NY ICRs."""
import argparse
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import re
from zipfile import ZipFile

PINS = Path(__file__).resolve().parents[1]/'config/ny_icr_payers.json'
# Each allowance is paired by position with a gross-charge field, 301 through 317.
ALLOW = (202,204,203,350,351,209,352,353,212,213,215,354,355,206,367,368,369)


def reconcile(a, net, gross):
    """Use sparse amounts only when all relevant source subtotals reconcile."""
    if net is None or net<=0 or gross is None or gross<=0:
        return 'missing base'
    if a.get(300)!=net or a.get(200)!=gross or a.get(330)!=gross:
        return 'scope'
    if sum(a.get(i,0) for i in range(301,318))!=gross:
        return 'gross'
    if sum(a.get(i,0) for i in ALLOW)!=a.get(366):
        return 'allowances'
    if a.get(290)!=gross-net or a.get(249,0)+a.get(289,0)+a.get(395,0)!=a[290]:
        return 'deductions'
    base=gross-a[366]
    observed=any(a.get(i,0)>0 for i in (303,304,308))
    delta={i:a.get(i,0)-a.get(j,0) for i,j in enumerate(ALLOW,301)}
    core=delta[303]+delta[304]+delta[308]
    other=delta[307]
    # 305 has inconsistent summary text. Use the explicit service-level Medicare HMO
    # definition, paired with 351. Medicaid managed care is 306 less 209.
    md=delta[302]+delta[306]
    mc=delta[301]+delta[305]
    if min(core,other,md,mc)<0 or core+other>net or base<=0 or core+other+md+mc>base:
        return 'out of range'
    return [int(base),core if observed else None,other,md,mc]


def fields(raw,stem,year):
    prefix=f'{stem},{year},36,'.encode()
    a={}
    for line in raw.splitlines():
        if not line.startswith(prefix):
            continue
        k,x,_=line[len(prefix):].split(b',',2)
        if int(k) in a or not re.fullmatch(rb'-?[0-9]+',x):
            raise ValueError('Duplicate or invalid Exhibit 46 cell')
        a[int(k)]=int(x)
    return a


def build(db,folder):
    pins=json.loads(PINS.read_bytes())
    lookup=db.execute("""SELECT year,report,certificate,net,gross,margin FROM icr
        WHERE certificate IN (SELECT certificate FROM sites)
        ORDER BY year,certificate""").fetchall()
    result=[]
    counts={}
    for y,pin in pins.items():
        path=folder/pin['file']
        if sha256(path.read_bytes()).hexdigest()!=pin['sha256']:
            raise ValueError('Review archive digest for '+y)
        seen=set()
        count=Counter()
        with ZipFile(path) as z:
            if len(set(z.namelist()))!=len(z.namelist()):
                raise ValueError('Duplicate ICR filename')
            for year,name,cert,net,gross,margin in lookup:
                if year!=int(y):
                    continue
                if name!=f'{y}_{cert[:7]}_ICR_Audited.csv' or cert in seen:
                    raise ValueError('Filing identity mismatch')
                seen.add(cert)
                a=fields(z.read(name),cert[:7],year)
                v=reconcile(a,net,gross)
                if isinstance(v,str) or margin is None:
                    count[v if isinstance(v,str) else 'no margin']+=1
                    continue
                count['included' if v[1] is not None else 'mixed only']+=1
                result.append((cert,year,int(net),float(margin),*v))
        counts[y]=dict(count)
    return result,counts


def analyze(rows):
    import numpy as np
    from scipy.stats import t
    def fit(records,change=False):
        ids,yr,share,margin=map(np.asarray,zip(*records))
        terms=[np.ones(len(ids)),share]
        if change:
            terms.extend(yr==y for y in sorted(set(yr))[1:])
        X=np.column_stack(terms)
        b,_,rank,_=np.linalg.lstsq(X,margin,rcond=None)
        if rank!=X.shape[1]:
            raise ValueError('No independent variation')
        u=margin-X@b
        inv=np.linalg.inv(X.T@X)
        df=len(ids)-rank
        if change:
            groups,idx=np.unique(ids,return_inverse=True)
            scores=np.zeros((len(groups),rank))
            np.add.at(scores,idx,X*u[:,None])
            scores*=np.sqrt(len(groups)/(len(groups)-1)*(len(ids)-1)/df)
            df=len(groups)-1
        else:
            scores=X*(u/(1-((X@inv)*X).sum(1)))[:,None]
        half=t.ppf(.975,df)*np.sqrt((inv@scores.T@scores@inv)[1,1])
        return dict(n=len(share),entities=len(set(ids)),pp=round(10*float(b[1]),3),
                    interval=[round(10*float(b[1]+s*half),3) for s in (-1,1)],
                    pearson=round(float(np.corrcoef(share,margin)[0,1]),4))
    out={}
    for broad in (False,True):
        vals={(c,y):((a+(b if broad else 0))/n,m) for c,y,net,m,n,a,b,*_ in rows if a is not None}
        current=[(c,y,x,m) for (c,y),(x,m) in vals.items() if y==2024]
        diffs=[(c,y,x-vals[c,y-1][0],m-vals[c,y-1][1])
               for (c,y),(x,m) in vals.items() if (c,y-1) in vals]
        out['expanded' if broad else 'core']={'cross_section':fit(current),'changes':fit(diffs,True)}
    return out


def publishable(rows):
    """Four newly calculated, rounded metrics. Never export filing amounts."""
    def bp(x,base):
        return None if x is None else round(x*10000/base)
    metrics={}
    for c,y,_,_,base,a,b,md,mc in rows:
        if y!=2024:
            continue
        # Round the two alternatives independently.
        vals=[bp(x,base) for x in (a,(a or 0)+b,md,mc)]
        if vals[1]+vals[2]+vals[3]>10000 or c in metrics:
            raise ValueError('Invalid rounded allocation')
        metrics[c]=vals
    return metrics


def main():
    import duckdb
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('warehouse',type=Path)
    p.add_argument('archives',type=Path)
    p.add_argument('output',type=Path)
    p.add_argument('--metrics',type=Path)
    args=p.parse_args()
    if any(p and p.resolve().is_relative_to(PINS.parents[1]) for p in (args.output,args.metrics)):
        p.error('Store generated outputs outside the repository')
    with duckdb.connect(str(args.warehouse),read_only=True) as db:
        rows,counts=build(db,args.archives)
    summary=analyze(rows)
    print(counts,summary)
    if args.metrics:
        with args.metrics.open('x',encoding='utf8',newline='\n') as dest:
            dest.write(json.dumps(publishable(rows),separators=(',',':'),sort_keys=True)+'\n')
    with args.output.open('x',encoding='utf8') as out:
        json.dump(dict(rows=rows,counts=counts,summary=summary),out)


if __name__=='__main__':
    main()
