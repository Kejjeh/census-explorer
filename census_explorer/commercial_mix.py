"""Descriptive commercial share and NY patient service margin comparisons."""
import argparse
import json
from pathlib import Path

SQL = """WITH raw AS (
 SELECT s.certificate, p.year, count(*) campus_count,
   sum(p.discharges) stays, sum(c.discharges) commercial
 FROM sites s JOIN sparcs p ON s.pfi=p.pfi AND p.payer='All'
 JOIN sparcs c ON s.pfi=c.pfi AND c.year=p.year AND c.payer='Commercial'
 WHERE s.certificate IS NOT NULL
 GROUP BY 1,2
 HAVING count(*)=count(c.discharges) AND count(*)=count(p.discharges)
 AND count(*)=(SELECT count(*) FROM sites d WHERE d.certificate=s.certificate)
)
SELECT certificate,year,commercial/stays AS share,margin,stays,campus_count
FROM raw JOIN icr USING(certificate,year)
WHERE stays>=500 AND net>0 AND margin IS NOT NULL"""


def analyze(db):
    import numpy as np
    from scipy.stats import spearmanr, t
    rows = db.execute(SQL+' ORDER BY 1,2').fetchall()
    # Group changes by actual certificate identifier and consecutive filing years.
    prior = {}
    changes = []
    for cid, year, share, margin, n, campuses in rows:
        if (cid, year-1) in prior:
            old_share, old_margin, old_n = prior[cid, year-1]
            changes.append((cid,year,share-old_share,margin-old_margin,np.log(n/old_n)))
        prior[cid, year] = share,margin,n

    def fit(obs, adjusted=False, change=False):
        cid,yr,x,y,n = map(np.asarray, zip(*[r[:5] for r in obs]))
        design = [np.ones(len(x)),x]
        if adjusted:
            design.append(n if change else np.log(n))
        if change:
            design.extend(yr==v for v in sorted(set(yr))[1:])
        X = np.column_stack(design)
        beta,_,rank,_ = np.linalg.lstsq(X,y,rcond=None)
        if rank < X.shape[1]:
            raise ValueError('Insufficient independent variation')
        u = y - X @ beta
        inv = np.linalg.inv(X.T @ X)
        if change:
            # CR1, clustered by filing certificate.
            groups,idx = np.unique(cid,return_inverse=True)
            df = len(groups)-1
            scores = np.zeros((len(groups),rank))
            np.add.at(scores,idx,X*u[:,None])
            scores *= np.sqrt(len(groups)/df * (len(y)-1)/(len(y)-rank))
        else:
            # HC3 robust standard errors in a single cross-section.
            df = len(y)-rank
            leverage = ((X @ inv)*X).sum(1)
            scores = X*(u/(1-leverage))[:,None]
        se = np.sqrt((inv @ scores.T @ scores @ inv)[1,1])
        half = t.ppf(.975,df)*se
        return dict(n=len(y),certificates=len(set(cid)),effect_pp=round(float(10*beta[1]),3),
                    interval_pp=[round(float(10*(beta[1]+s*half)),3) for s in (-1,1)])

    annual = {}
    for year in sorted(set(r[1] for r in rows)):
        obs = [r for r in rows if r[1]==year]
        x,y = zip(*[(r[2],r[3]) for r in obs])
        annual[year] = dict(**fit(obs),pearson=round(float(np.corrcoef(x,y)[0,1]),4),
                            spearman=round(float(spearmanr(x,y).statistic),4))
    now = [r for r in rows if r[1]==2024]
    return dict(annual=annual,adjusted_2024=fit(now,True),
                single_site_2024=fit([r for r in now if r[5]==1]),
                changes=fit(changes,True,True),total=len(rows))


if __name__=='__main__':
    import duckdb
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('warehouse',type=Path)
    args=parser.parse_args()
    with duckdb.connect(str(args.warehouse),read_only=True) as db:
        print(json.dumps(analyze(db)))
