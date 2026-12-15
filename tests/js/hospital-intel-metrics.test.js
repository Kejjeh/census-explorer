'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {analyze,alerts,risk,forecasts}=require('../../intelligence/metrics.js');
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,actual+' vs '+expected);
function example(){
  const mix={},icr={},sites={};
  for(let year=2009;year<=2024;year++){
    mix[year]={};icr[year]={};
    for(let i=0;i<40;i++){
      const cert='C'+(i%20),net=1000000+1000*(year-2009);
      sites[i]={name:'Site '+i,certificate:cert};
      mix[year][i]=[Math.round((8000+10*i)*1.04**(year-2009))];
      if(i<20)icr[year][cert]={net,result:net*(i<12?-.06:.07),name:'Filer '+i};
    }
  }
  return {mix,icr,sites};
}
test('financial event scoring is certificate-level, including calibration and driver identity',()=>{
  const data=example(),m=analyze(data),r=m.risk;
  assert.equal(Object.keys(r.sites).length,20);
  assert.equal(r.n,120);
  assert.equal(r.events,72);
  assert.equal(r.trainN,280);
  assert.equal(r.calibration.reduce((s,b)=>s+b.n,0),120);
  assert.equal(r.folds.at(-1).train,260);
  const cert=r.sites.C1;
  close(cert.baseline,(14*12+1)/(14*12+2));
  close(Math.log(cert.p/(1-cert.p)),r.intercept+cert.drivers.reduce((s,d)=>s+d.logOdds,0));
  assert.ok(cert.p>r.sites.C16.p);
  assert.ok(r.brier<.25&&r.auc===1);
});
test('changing held-out financial outcomes does not change their predictions or the fit on earlier years',()=>{
  const data=example(),before=risk(data.icr);
  for(const r of Object.values(data.icr[2024]))r.result=-r.result;
  const after=risk(data.icr);
  assert.deepEqual(before.folds.slice(0,-1),after.folds.slice(0,-1));
  assert.equal(before.folds.at(-1).predicted,after.folds.at(-1).predicted);
  assert.notEqual(before.folds.at(-1).observed,after.folds.at(-1).observed);
  assert.ok(after.flag.includes('latest observed rate'));
});
test('missing rates, gaps, bad revenue and unreported test outcomes stay outside the denominators',()=>{
  const {icr}=example();
  delete icr[2024].C0;
  icr[2024].C1.net=0;
  icr[2024].C2.result=null;
  icr[2023].C3.net=-1;
  const r=risk(icr);
  assert.equal(Object.keys(r.sites).length,16);
  assert.equal(r.folds.at(-1).n,16);
  assert.equal(r.folds.at(-1).eligible,19);
  assert.equal(r.folds.at(-1).events,8);
  assert.equal(risk({2023:{},2024:{}}).brier,null);
  assert.equal(risk({}).n,0);
});
test('financial baseline is smoothed within status and returns no probabilities for a one-class fit',()=>{
  const {icr}=example();
  for(const d of Object.values(icr))for(const f of Object.values(d))f.result=0;
  const r=risk(icr);
  assert.equal(r.n,0);assert.equal(r.auc,null);assert.equal(r.sites.C0,undefined);
});
test('volume and margin alerts use other reporters, consecutive history, minimum size and partial-year flags',()=>{
  const data=example();
  for(let i=0;i<40;i++){
    data.mix[2023][i]=[8000];data.mix[2024][i]=[8000+(i-20)*8];
  }
  data.mix[2024][0]=[16000];data.sites[0].opened='2023-05-01';
  data.mix[2023][1]=[499];data.mix[2024][2]=[10];delete data.mix[2022][0];
  const m=alerts(data).filter(r=>r.year===2024);
  const a=m.find(r=>r.id==='0');
  assert.equal(a.peerN,37);close(a.peerMedian,.001);
  assert.equal(a.historyZ,null);assert.equal(a.flag,true);assert.equal(a.partial,true);
  assert.equal(m.find(r=>r.id==='1'||r.id==='2'),undefined);
  assert.ok(m.filter(r=>r.kind==='margin').every(r=>!r.flag&&r.historyZ===null&&r.peerZ===null));
});
test('horizon selection and calibration are anchored to origin dates with nested empirical intervals',()=>{
  const {mix}=example(),r=forecasts(mix);
  const one=r.forecasts[0][0];
  assert.equal(one.year,2025);assert.equal(one.method,'Damped trend');assert.ok(one.mae<one.baselineMae);
  for(const p of r.forecasts[0]){
    assert.equal(p.year,2024+p.horizon);
    assert.equal(p.intervals[0].calibrationN,(2024-2012-p.horizon+1)*40);
    assert.ok(p.intervals.every(v=>v.lo<=p.estimate&&v.hi>=p.estimate&&v.coverage>=0&&v.coverage<=1));
    assert.ok(p.intervals[0].lo>=p.intervals[1].lo&&p.intervals[1].lo>=p.intervals[2].lo);
    assert.ok(p.intervals[0].hi<=p.intervals[1].hi&&p.intervals[1].hi<=p.intervals[2].hi);
  }
  for(const row of Object.values(mix[2024]))row[0]=900;
  const s=forecasts(mix);
  for(let h=0;h<3;h++){
    const before=r.performance[h].folds,after=s.performance[h].folds;
    assert.deepEqual(before.slice(0,-1),after.slice(0,-1));
    assert.equal(before.at(-1).method,after.at(-1).method);
    assert.notEqual(before.at(-1).mae,after.at(-1).mae);
  }
});
test('volume forecasts and retrospective scores do not impute incomplete years or suppress a real drop',()=>{
  const {mix}=example();
  delete mix[2022][0];mix[2023][1]=[499];mix[2024][2]=[10];mix[2024][3]=[11];
  const r=forecasts(mix);
  for(const i of [0,1,2,3])assert.equal(r.forecasts[i],undefined);
  assert.equal(r.performance[0].folds.at(-1).eligible,38);
  assert.equal(r.performance[0].folds.at(-1).n,37);
  assert.deepEqual(Object.keys(forecasts({2024:{1:[1000]}}).forecasts),[]);
});
test('constant volume ties select carry-forward and include the exact endpoint',()=>{
  const {mix}=example();
  for(const d of Object.values(mix))for(const row of Object.values(d))row[0]=8000;
  const r=forecasts(mix);
  for(const f of r.forecasts[0]){
    assert.equal(f.method,'Carry forward');assert.equal(f.mae,0);assert.equal(f.bias,0);
    assert.ok(f.intervals.every(x=>x.lo===8000&&x.hi===8000&&x.coverage===1));
  }
});

// Explicit local-only release regression. Keep the external data out of the source repository.
if(process.env.ATLAS_BASE_RELEASE&&process.env.ATLAS_OVERLAY)test('reviewed Atlas December 2026 release',async()=>{
  const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto');
  const {hydrateAtlas}=require('../../web/atlas-pages.js');
  const page=fs.readFileSync(path.join(process.env.ATLAS_OVERLAY,'atlas.html'),'utf8');
  const seed=JSON.parse(page.match(/id="records">(.+?)<\/script>/s)[1]);
  const root=path.resolve(process.env.ATLAS_BASE_RELEASE);
  const data=await hydrateAtlas(seed,p=>{
    const file=path.resolve(root,p.file);
    assert.ok(file.startsWith(root+path.sep));
    const buf=fs.readFileSync(file);
    assert.equal(crypto.createHash('sha256').update(buf).digest('hex'),p.sha256);
    return JSON.parse(buf);
  },Object.keys(seed.parts).filter(k=>k==='mix'||/^\d{4}$/.test(k)));
  const m=analyze(data),r=m.risk;
  assert.equal(r.n,1001);assert.equal(r.events,897);assert.equal(Object.keys(r.sites).length,160);
  close(r.brier,.06277409440524719);close(r.baselineBrier,.0643225859833007);
  close(r.sites['7000014H'].p,.9481725769528853);
  assert.equal(Object.keys(m.forecasts).length,166);
  assert.deepEqual(m.performance.map(f=>f.n),[1015,1019,1026]);
  for(const [i,x] of m.performance.entries()){
    close(x.mae,[812.184236453202,1149.6368989205102,1397.672514619883][i]);
    close(x.coverage[1],[.723152709359606,.7360157016683022,.7251461988304093][i]);
  }
  const flags=m.alerts.filter(a=>a.flag&&a.year===2024);
  assert.equal(flags.filter(r=>r.kind==='volume').length,10);
  assert.equal(flags.filter(r=>r.kind==='margin').length,13);
});
