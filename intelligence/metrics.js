'use strict';
// Pure browser/Node calculations on an already verified Atlas release.
(() => {
  const years=series=>Object.keys(series).filter(y=>/^\d{4}$/.test(y)).map(Number).sort((a,b)=>a-b);
  const finite=Number.isFinite;
  const sum=a=>a.reduce((s,x)=>s+x,0);
  const mean=a=>a.length?sum(a)/a.length:null;
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  const median=a=>{
    if(!a.length)return null;
    const s=a.slice().sort((x,y)=>x-y),j=s.length>>1;
    return s.length%2?s[j]:(s[j-1]+s[j])/2;
  };
  const margin=r=>r&&finite(r.net)&&r.net>0&&finite(r.result)?r.result/r.net:null;
  const volume=r=>Number.isSafeInteger(r?.[0])&&r[0]>=11?r[0]:null;
  const group=(kind,v)=>kind==='volume'?(v<5000?0:v<15000?1:2):(v<2e8?0:v<1e9?1:2);
  const levels=[.5,.8,.95];

  function robust(values,current,min){
    const center=median(values);
    if(values.length<min)return {center:null,z:null};
    const mad=median(values.map(v=>Math.abs(v-center)));
    return {center,z:mad>1e-12 ? .67448975*(current-center)/mad : null};
  }
  function alerts({icr,mix,sites}){
    const out=[];
    for(const kind of ['volume','margin']){
      const hospital=kind==='volume',series=hospital?mix:icr;
      const history=new Map();
      for(const year of years(series)){
        const rows=[];
        for(const [id,current] of Object.entries(series[year])){
          const past=series[year-1]?.[id];
          const value=hospital?volume(current):margin(current),prior=hospital?volume(past):margin(past);
          if(value===null||prior===null||hospital&&prior<500)continue;
          const name=hospital?sites[id]?.name:current.name;
          const change=hospital?value/prior-1:value-prior;
          const band=group(kind,hospital?prior:past.net);
          const partial=Boolean(hospital&&sites[id]?.opened&&sites[id].opened>String(year-1)+'-01-01');
          rows.push({kind,id,name:name||id,year,value,prior,change,band,partial});
        }
        for(const r of rows){
          const peers=rows.filter(a=>a!==r&&a.band===r.band).map(a=>a.change);
          const past=history.get(r.id)||new Map(),own=[];
          for(let t=year-1;t>=year-5&&past.has(t);t--)own.push(past.get(t));
          const {center:peerMedian,z:peerZ}=robust(peers,r.change,10);
          const {center:historyMedian,z:historyZ}=robust(own,r.change,4);
          const strength=Math.max(Math.abs(peerZ??0),Math.abs(historyZ??0));
          const flag=strength>=3.5&&Math.abs(r.change)>=(hospital ? .1 : .05)-1e-12;
          out.push({...r,peerMedian,peerZ,historyMedian,historyZ,peerN:peers.length,historyN:own.length,strength,flag});
          past.set(year,r.change);
          history.set(r.id,past);
        }
      }
    }
    return out.sort((a,b)=>Number(b.flag)-Number(a.flag)||b.year-a.year||b.strength-a.strength);
  }

  function solve(a,b){
    const n=b.length,m=a.map((r,i)=>r.concat(b[i]));
    for(let k=0;k<n;k++){
      let pivot=k;
      for(let j=k+1;j<n;j++)if(Math.abs(m[j][k])>Math.abs(m[pivot][k]))pivot=j;
      [m[k],m[pivot]]=[m[pivot],m[k]];
      const scale=m[k][k];
      if(Math.abs(scale)<1e-12)throw Error('Singular ridge logistic system');
      for(let j=k;j<=n;j++)m[k][j]/=scale;
      for(let i=0;i<n;i++)if(i!==k){
        const mult=m[i][k];
        for(let j=k;j<=n;j++)m[i][j]-=mult*m[k][j];
      }
    }
    return m.map(r=>r[n]);
  }
  const features=['Last service margin','Earlier service margin','Log net revenue','Log revenue growth'];
  const sigmoid=x=>1/(1+Math.exp(-x));
  function fit(train){
    const outcomes=train.map(r=>r.y),events=sum(outcomes);
    if(train.length<100||events<10||train.length-events<10)return null;
    const mu=features.map((_,j)=>mean(train.map(r=>r.x[j])));
    const sd=mu.map((m,j)=>Math.sqrt(mean(train.map(r=>(r.x[j]-m)**2)))||1);
    const scale=x=>[1,...x.map((v,j)=>(v-mu[j])/sd[j])];
    const X=train.map(r=>scale(r.x)),beta=Array(features.length+1).fill(0);
    const penalty=.02*train.length;
    for(let s=0;s<40;s++){
      const H=beta.map((_,i)=>beta.map((_,j)=>i&&i===j?penalty:0));
      const g=beta.map((v,i)=>i?-penalty*v:0);
      for(let i=0;i<X.length;i++){
        const z=X[i],p=sigmoid(sum(z.map((v,j)=>v*beta[j])));
        for(let j=0;j<beta.length;j++){
          g[j]+=(outcomes[i]-p)*z[j];
          for(let k=0;k<beta.length;k++)H[j][k]+=z[j]*z[k]*p*(1-p);
        }
      }
      const step=solve(H,g),max=Math.max(...step.map(Math.abs));
      beta.forEach((v,j)=>{beta[j]=v+step[j]/Math.max(1,max/2)});
      if(max<1e-9)break;
      if(s===39)throw Error('Ridge logistic fit did not converge');
    }
    const baseline=[false,true].map(loss=>{
      const past=train.filter(r=>(r.margin<0)===loss);
      return (sum(past.map(r=>r.y))+1)/(past.length+2);
    });
    return {intercept:beta[0],predict:r=>{
      const z=scale(r.x);
      const drivers=features.map((label,j)=>({label,logOdds:z[j+1]*beta[j+1]}))
        .sort((a,b)=>Math.abs(b.logOdds)-Math.abs(a.logOdds));
      return {p:sigmoid(beta[0]+sum(drivers.map(d=>d.logOdds))),baseline:baseline[Number(r.margin<0)],
        margin:r.margin,priorMargin:r.priorMargin,drivers};
    }};
  }
  function score(rows){
    const positives=rows.filter(r=>r.y),negatives=rows.filter(r=>!r.y);
    let auc=null;
    if(positives.length&&negatives.length){
      let wins=0;
      for(const pos of positives)for(const neg of negatives)wins+=pos.p===neg.p ? .5 : Number(pos.p>neg.p);
      auc=wins/(positives.length*negatives.length);
    }
    return {n:rows.length,events:positives.length,auc,predicted:mean(rows.map(r=>r.p)),observed:mean(rows.map(r=>r.y)),
      brier:mean(rows.map(r=>(r.p-r.y)**2)),baselineBrier:mean(rows.map(r=>(r.baseline-r.y)**2))};
  }
  function risk(icr){
    const dates=years(icr),asOf=dates.at(-1)??null,target=asOf===null?null:asOf+1;
    const records=[];
    for(const t of dates){
      for(const [cert,row] of Object.entries(icr[t])){
        const prev=icr[t-1]?.[cert],m=margin(row),prior=margin(prev);
        if(m===null||prior===null)continue;
        const future=margin(icr[t+1]?.[cert]);
        records.push({cert,year:t+1,margin:m,priorMargin:prior,y:future===null?null:Number(future<0),
          x:[clamp(m,-1,1),clamp(prior,-1,1),Math.log(row.net),clamp(Math.log(row.net/prev.net),-1,1)]});
      }
    }
    const folds=[],scored=[],sites=Object.create(null);
    let intercept=null,trainN=0;
    for(const year of dates.filter(y=>y>=2019).concat(target===null?[]:[target])){
      const train=records.filter(r=>r.year<year&&r.y!==null),model=fit(train);
      if(!model)continue;
      const test=records.filter(r=>r.year===year);
      if(year===target){
        trainN=train.length;intercept=model.intercept;
        for(const r of test)sites[r.cert]=model.predict(r);
      }else{
        const valid=test.filter(r=>r.y!==null).map(r=>({...model.predict(r),y:r.y}));
        folds.push({year,eligible:test.length,train:train.length,...score(valid)});
        scored.push(...valid);
      }
    }
    const calibration=Array.from({length:5},(_,i)=>{
      const bin=scored.filter(r=>Math.min(4,Math.floor(5*r.p))===i);
      return {lo:i/5,hi:(i+1)/5,n:bin.length,predicted:mean(bin.map(r=>r.p)),observed:mean(bin.map(r=>r.y))};
    });
    const metrics=score(scored),last=folds.at(-1);
    const flags=[];
    if(!metrics.n||!trainN||!last?.n)flags.push('Limited backtest history.');
    else{
      if(metrics.brier>=metrics.baselineBrier)flags.push('No pooled improvement over the historical transition rate.');
      if(last.brier>=last.baselineBrier)flags.push('The historical baseline matched or beat the model in '+last.year+'.');
      if(Math.abs(last.predicted-last.observed)>.05)flags.push('Average risk missed the latest observed rate by more than 5 percentage points.');
      if(calibration.some(b=>b.n>=20&&Math.abs(b.predicted-b.observed)>.1))flags.push('Calibration gap above 10 points in a probability band.');
    }
    return {asOf,target,sites,intercept,trainN,folds,calibration,...metrics,
      flag:flags.join(' ')||'Retrospective evidence only. A future release is needed for validation.'};
  }

  // Every historical prediction uses only residuals with target dates through its origin.
  function forecasts(mix){
    const dates=years(mix),asOf=dates.at(-1),output=Object.create(null),performance=[];
    for(const horizon of [1,2,3]){
      const history=[],folds=[],future=[];
      for(const origin of dates){
        const year=origin+horizon;
        const past=history.filter(r=>r.year<=origin&&r.actual!==null);
        const useTrend=past.length>=60&&sum(past.map(r=>Math.abs(r.trend-r.actual)))<sum(past.map(r=>Math.abs(r.base-r.actual)));
        const method=useTrend?'Damped trend':'Carry forward';
        const bands=[0,1,2].map(g=>{
          const peers=past.filter(r=>r.band===g),calibration=peers.length>=60?peers:past;
          if(calibration.length<60)return null;
          const scores=calibration.map(r=>Math.abs(Math.log(r.actual/(useTrend?r.trend:r.base)))).sort((a,b)=>a-b);
          return levels.map(level=>({level,q:scores[Math.ceil((scores.length+1)*level)-1],calibrationN:scores.length,
            scope:peers.length>=60?'Volume band':'All eligible sites'}));
        });
        const annual=[];
        for(const id of Object.keys(mix[origin])){
          const n=[0,1,2,3].map(j=>volume(mix[origin-j]?.[id]));
          if(n.some(v=>v===null||v<500))continue;
          const base=n[0],band=group('volume',base);
          const growth=clamp(median([0,1,2].map(j=>Math.log(n[j]/n[j+1]))),-.1,.1);
          const trend=Math.round(base*Math.exp(.5*horizon*growth)),estimate=useTrend?trend:base;
          const actual=volume(mix[year]?.[id]);
          const intervals=(bands[band]||[]).map(({level,q,calibrationN,scope})=>({
            level,lo:Math.floor(estimate*Math.exp(-q)),hi:Math.ceil(estimate*Math.exp(q)),calibrationN,scope
          }));
          const record={id,origin,year,horizon,base,band,trend,estimate,actual,intervals,method};
          history.push(record);
          if(origin===asOf&&intervals.length)future.push(record);
          if(year>=2019&&year<=asOf&&intervals.length)annual.push(record);
        }
        if(annual.length)folds.push({year,method,eligible:annual.length,...summarize(annual)});
      }
      const stats=summarize(history.filter(r=>r.year>=2019&&r.year<=asOf&&r.intervals.length));
      performance.push({horizon,folds,...stats});
      for(const {id,year,base,estimate,method,intervals} of future){
        (output[id]??=[]).push({year,horizon,base,estimate,method,...stats,
          intervals:intervals.map((r,i)=>({...r,coverage:stats.coverage[i],
            belowTarget:stats.coverage[i]===null?null:stats.coverage[i]<r.level}))});
      }
    }
    return {forecasts:output,performance};
  }
  function summarize(rows){
    const valid=rows.filter(r=>r.actual!==null),errors=valid.map(r=>r.estimate-r.actual);
    return {n:valid.length,mae:mean(errors.map(Math.abs)),bias:mean(errors),
      baselineMae:mean(valid.map(r=>Math.abs(r.base-r.actual))),
      coverage:levels.map((_,j)=>mean(valid.map(r=>Number(r.actual>=r.intervals[j].lo&&r.actual<=r.intervals[j].hi))))};
  }
  function analyze(data){
    return {risk:risk(data.icr),alerts:alerts(data),...forecasts(data.mix)};
  }
  const api={analyze,alerts,risk,forecasts};
  globalThis.AtlasMetrics=api;
  if(typeof module!=='undefined')module.exports=api;
})();
