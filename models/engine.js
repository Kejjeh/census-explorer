'use strict';

// One row per reporting hospital and target year. No current directory fields in X.
const tasks=['All','Medicaid','Medicare','Commercial'];
const methods=['baseline','regression','tree','forest','boost','knn'];
const sum=a=>a.reduce((s,v)=>s+v,0);
const mean=a=>sum(a)/a.length;
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const dist=(a,b)=>a.reduce((s,v,i)=>s+(v-b[i])**2,0);
const sigmoid=z=>1/(1+Math.exp(-z));
const bound=(x,a,b)=>Math.min(b,Math.max(a,x));
function random(seed){
  let s=seed>>>0;
  return ()=>((s=(Math.imul(1664525,s)+1013904223)>>>0)/4294967296);
}
function masked(row){
  if(!row||!Number.isSafeInteger(row[0])||row[0]<11)return null;
  const [n,counts,,flags]=row;
  if(!Array.isArray(counts)||counts.length!==5||!Array.isArray(flags))throw Error('Unexpected payer columns.');
  const small=counts.filter(v=>v>0&&v<11);
  const extra=small.length===1?counts.indexOf(Math.min(...counts.filter(v=>v>=11))):-1;
  return [n,...[2,3,0].map(j=>flags[j]&&j!==extra&&Number.isSafeInteger(counts[j])&&counts[j]>=11?counts[j]:null)];
}
function panel(mix,task){
  const k=tasks.indexOf(task);
  if(k<0)throw Error('Unknown target.');
  const rows=[];
  for(let year=2012;year<=2024;year++){
    for(const id of Object.keys(mix[year-1])){
      const [a,b,c]=[1,2,3].map(lag=>masked(mix[year-lag][id]));
      if([a,b,c].some(r=>!r||r[0]<500||r[k]<100)||a.includes(null))continue;
      const x=[Math.log(a[0]),a[0]/b[0]-1,b[0]/c[0]-1,...a.slice(1).map(n=>n/a[0])];
      if(k)x.push(Math.log(a[k]),a[k]/b[k]-1,b[k]/c[k]-1);
      const actual=masked(mix[year][id])?.[k]??null;
      rows.push({id,year,x,base:a[k],actual,
        growth:actual==null?null:actual/a[k]-1,event:actual==null?null:Number(100*actual<=95*a[k])});
    }
  }
  return rows;
}
function scaler(X){
  const mu=X[0].map((_,j)=>mean(X.map(x=>x[j])));
  const sd=mu.map((m,j)=>Math.sqrt(mean(X.map(x=>(x[j]-m)**2)))||1);
  return x=>x.map((v,j)=>(v-mu[j])/sd[j]);
}
function solve(A,b){
  const M=A.map((r,i)=>r.concat(b[i]));
  for(let i=0;i<b.length;i++){
    let pivot=i;
    for(let j=i+1;j<b.length;j++)if(Math.abs(M[j][i])>Math.abs(M[pivot][i]))pivot=j;
    [M[pivot],M[i]]=[M[i],M[pivot]];
    const scale=M[i][i];
    if(Math.abs(scale)<1e-12)throw Error('Singular model.');
    for(let k=i;k<=b.length;k++)M[i][k]/=scale;
    for(let j=0;j<b.length;j++)if(j!==i){
      const v=M[j][i];
      for(let k=i;k<=b.length;k++)M[j][k]-=v*M[i][k];
    }
  }
  return M.map(r=>r.at(-1));
}
// L2 penalty on standardized predictors only. Logistic fit uses damped Newton updates.
function regression(X,y,binary){
  const Z=X.map(x=>[1,...x]),lambda=.02*X.length;
  let beta=Z[0].map(()=>0);
  for(let step=0;step<(binary?40:1);step++){
    const H=beta.map((_,j)=>beta.map((_,k)=>j&&j===k?lambda:0));
    const g=beta.map((v,j)=>j?-lambda*v:0);
    for(let i=0;i<Z.length;i++){
      const z=Z[i],p=binary?sigmoid(dot(beta,z)):0,w=binary?p*(1-p):1;
      for(let j=0;j<z.length;j++){
        g[j]+=(y[i]-p)*z[j];
        for(let k=0;k<z.length;k++)H[j][k]+=w*z[j]*z[k];
      }
    }
    const d=solve(H,g),max=Math.max(...d.map(Math.abs));
    beta=beta.map((v,j)=>v+d[j]/(binary?Math.max(1,max/2):1));
    if(max<1e-8)break;
  }
  return x=>binary?sigmoid(dot(beta,[1,...x])):dot(beta,[1,...x]);
}

// CART. Squared error splits on a binary response are equivalent to Gini splits.
function cart(X,y,indices,depth,rng,binary=false){
  const minLeaf=24,cols=X[0].map((_,i)=>i);
  function fit(ids,level){
    const n=ids.length,s=ids.reduce((a,i)=>a+y[i],0);
    const leaf=binary?(s+1)/(n+2):s/n;
    if(!level||n<2*minLeaf)return leaf;
    const features=cols.slice();
    if(rng){
      for(let j=features.length-1;j>0;j--){
        const k=Math.floor(rng()*(j+1));
        [features[k],features[j]]=[features[j],features[k]];
      }
      features.length=Math.ceil(Math.sqrt(cols.length));
    }
    let gain=1e-10,feature=-1,cut;
    for(const j of features){
      const order=ids.slice().sort((a,b)=>X[a][j]-X[b][j]);
      let left=0;
      for(let i=1;i<=n-minLeaf;i++){
        left+=y[order[i-1]];
        const low=X[order[i-1]][j],high=X[order[i]][j];
        if(i<minLeaf||low===high)continue;
        const delta=left*left/i+(s-left)**2/(n-i)-s*s/n;
        if(delta>gain){gain=delta;feature=j;cut=(low+high)/2}
      }
    }
    if(feature<0)return leaf;
    const l=[],r=[];
    for(const i of ids)(X[i][feature]<=cut?l:r).push(i);
    if(!l.length||!r.length)return leaf;
    return {feature,cut,l:fit(l,level-1),r:fit(r,level-1)};
  }
  const root=fit(indices,depth);
  return x=>{
    let node=root;
    while(typeof node!=='number')node=x[node.feature]<=node.cut?node.l:node.r;
    return node;
  };
}
function models(X,y,binary,seed){
  const ids=y.map((_,i)=>i),rng=random(seed),prior=mean(y);
  const reg=regression(X,y,binary),tree=cart(X,y,ids,3,null,binary);
  const forest=Array.from({length:40},()=>cart(X,y,ids.map(()=>Math.floor(rng()*ids.length)),6,rng,binary));
  const init=binary?Math.log((sum(y)+1)/(y.length-sum(y)+1)):prior;
  const scores=y.map(()=>init),boost=[],rate=binary?.35:.07;
  for(let step=0;step<32;step++){
    const residual=y.map((v,i)=>v-(binary?sigmoid(scores[i]):scores[i]));
    const weak=cart(X,residual,ids,2);
    boost.push(weak);
    X.forEach((x,i)=>{scores[i]+=rate*weak(x)});
  }
  return x=>{
    const raw=init+rate*sum(boost.map(f=>f(x)));
    const near=ids.map(i=>[dist(x,X[i]),i]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]).slice(0,25);
    const ksum=sum(near.map(([,i])=>y[i]));
    return {baseline:binary?prior:0,regression:reg(x),tree:tree(x),forest:mean(forest.map(f=>f(x))),
      boost:binary?sigmoid(raw):raw,knn:binary?(ksum+1)/(near.length+2):ksum/near.length};
  };
}
function auc(p,y){
  const pos=p.filter((_,i)=>y[i]===1),neg=p.filter((_,i)=>!y[i]);
  if(!pos.length||!neg.length)return null;
  return mean(pos.map(v=>mean(neg.map(w=>v===w?.5:Number(v>w)))));
}
function score(rows,key){
  const errors=rows.map(r=>r.volume[key]-r.actual);
  const risk=rows.map(r=>r.risk[key]),labels=rows.map(r=>r.event);
  const abs=errors.map(Math.abs);
  return {mae:mean(abs),bias:mean(errors),wape:sum(abs)/sum(rows.map(r=>r.actual)),
    rmse:Math.sqrt(mean(errors.map(v=>v*v))),brier:mean(risk.map((p,i)=>(p-labels[i])**2)),
    auc:auc(risk,labels),logLoss:-mean(risk.map((v,i)=>Math.log(bound(labels[i]?v:1-v,1e-6,1-1e-6))))};
}
function compare(rows){
  return Object.fromEntries(methods.map(key=>[key,score(rows,key)]));
}
function evaluate(rows,year){
  const train=rows.filter(r=>r.year<year&&r.actual!==null),eligible=rows.filter(r=>r.year===year);
  if(train.length<100||eligible.length<10)throw Error('Insufficient site history.');
  const scale=scaler(train.map(r=>r.x)),X=train.map(r=>scale(r.x));
  const volume=models(X,train.map(r=>r.growth),false,year);
  const risk=models(X,train.map(r=>r.event),true,year+77);
  const predicted=eligible.map(r=>{
    const x=scale(r.x),g=volume(x);
    return {...r,volume:Object.fromEntries(methods.map(k=>[k,Math.max(0,Math.round(r.base*(1+g[k])))])),risk:risk(x)};
  });
  const valid=predicted.filter(r=>r.actual!==null);
  if(!valid.length)throw Error('No paired outcomes.');
  return {year,train:train.length,eligible:eligible.length,rows:valid,scores:compare(valid)};
}
function cluster(rows,k=4){
  if(rows.length<k)throw Error('Too few peers.');
  // Limit the influence of unusually large reporting changes on peer distances.
  const scale=scaler(rows.map(r=>r.x)),X=rows.map(r=>scale(r.x).map(v=>bound(v,-3,3)));
  const rng=random(8832);
  let best;
  for(let attempt=0;attempt<10;attempt++){
    let centers=[X[Math.floor(rng()*X.length)]];
    while(centers.length<k){
      const d=X.map(x=>Math.min(...centers.map(c=>dist(x,c))));
      let t=rng()*sum(d);
      const j=d.findIndex(v=>(t-=v)<0);
      if(j<0)throw Error('Insufficient distinct peer profiles.');
      centers.push(X[j]);
    }
    let labels=[];
    for(let iter=0;iter<80;iter++){
      const next=X.map(x=>{
        const d=centers.map(c=>dist(x,c));
        return d.indexOf(Math.min(...d));
      });
      if(next.every((v,i)=>v===labels[i]))break;
      labels=next;
      centers=centers.map((c,j)=>{
        const group=X.filter((_,i)=>labels[i]===j);
        return group.length?c.map((_,m)=>mean(group.map(x=>x[m]))):c;
      });
    }
    const loss=sum(X.map((x,i)=>dist(x,centers[labels[i]])));
    if(!best||loss<best.loss)best={labels,loss};
  }
  return rows.map((r,i)=>({id:r.id,x:X[i],group:best.labels[i],base:r.base,
    medicaid:r.x[3],medicare:r.x[4],commercial:r.x[5],total:Math.round(Math.exp(r.x[0]))}));
}
function run(mix,task,progress=()=>{}){
  const raw=panel(mix,task),folds=[];
  for(let year=2019;year<=2024;year++){
    progress(year);
    const fold=evaluate(raw,year);
    fold.peers=cluster(raw.filter(r=>r.year===year));
    folds.push(fold);
  }
  const early=folds.slice(0,-1).flatMap(f=>f.rows);
  const validation=compare(early);
  const pick=metric=>methods.slice().sort((a,b)=>validation[a][metric]-validation[b][metric])[0];
  return {task,folds,validation,selection:{volume:pick('mae'),risk:pick('brier')},validationN:early.length};
}
if(typeof module!=='undefined')module.exports={panel,masked,scaler,solve,regression,models,score,auc,cluster,evaluate,run,methods};
if(typeof self!=='undefined'&&typeof document==='undefined'){
  self.onmessage=({data})=>{
    try{self.postMessage({result:run(data.mix,data.task,year=>self.postMessage({year}))})}
    catch(e){self.postMessage({error:e.message})}
  };
}
