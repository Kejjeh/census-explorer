"""Independent 2024 check using CSV reader and an alternate total."""
import json
import csv
import io
from zipfile import ZipFile
import sys
from pathlib import Path

from census_explorer.commercial_mix import SQL


def verify(folder,lake,out):
    import duckdb
    import numpy as np
    from scipy.stats import spearmanr, linregress
    record=json.loads(out.read_bytes())
    reported={c:(n,base,core,hmo,md,mc) for c,y,n,m,base,core,hmo,md,mc in record['rows'] if y==2024}
    with duckdb.connect(str(lake),read_only=True) as db, ZipFile(folder/'2024-reports.zip') as z:
        mix={r[0]:r[2] for r in db.execute(SQL).fetchall() if r[1]==2024}
        pairs=[]
        cohort=[]
        for c,(n,base,core,hmo,md,mc) in reported.items():
            name,margin=db.execute('SELECT report,margin FROM icr WHERE year=2024 AND certificate=?',[c]).fetchone()
            with io.TextIOWrapper(z.open(name),encoding='cp1252',newline='') as src:
                rows=[r for r in csv.reader(src) if r[2]=='36']
            assert all(r[0]==c[:7] and r[1]=='2024' for r in rows)
            a={int(r[3]):int(r[4]) for r in rows}
            assert len(a)==len(rows)
            def s(*keys):
                return sum(a.get(k,0) for k in keys)
            assert md==s(302,306)-s(204,209) and mc==s(301,305)-s(202,351)
            assert hmo==s(307)-s(352)
            assert (core or 0)==s(303,304,308)-s(203,350,353)
            assert base==n+s(249,289,395)-s(366)
            if core is not None:
                cohort.append((core/base,(core+hmo)/base,margin))
            if core is not None and c in mix:
                pairs.append((mix[c],core/base,(core+hmo)/base,margin))
        print('Matched',len(pairs),np.corrcoef(np.array(pairs).T)[:-1,-1])
        assert len(reported)==121 and len(cohort)==105 and len(pairs)==80
        for name,j in [('core',0),('expanded',1)]:
            x,y=np.array(cohort).T[[j,2]]
            fit=linregress(x,y)
            cross=record['summary'][name]['cross_section']
            assert round(fit.slope*10,3)==cross['pp'] and round(fit.rvalue,4)==cross['pearson']
            slopes=[10*linregress(np.delete(x,i),np.delete(y,i)).slope for i in range(len(x))]
            print(name,'Spearman',spearmanr(x,y).statistic,'leave-one-out range',min(slopes),max(slopes))


if __name__=='__main__':
    verify(*map(Path,sys.argv[1:]))
