'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {panel,masked,scaler,regression,auc,score,cluster,evaluate,methods}=require('../../models/engine');
function row(n){return [n,[200,0,350,300,n-850],[],[true,true,true,true,true]]}
function fixture(){
  const mix={};
  for(let y=2009;y<=2024;y++){
    mix[y]={};
    for(let i=1;i<=25;i++)mix[y][i]=row(1000+i*17+(i*y%7)*29);
  }
  return mix;
}
test('payer masking respects flags, small cells and the next-smallest complement',()=>{
 const a=row(1000);a[1]=[150,5,350,195,300];
 assert.equal(masked(a)[3],null);
 a[3][2]=false;assert.equal(masked(a)[1],null);
 assert.equal(masked(row(10)),null);
});
test('only prior years enter features, a 5% drop counts, and missing outcomes are unscored',()=>{
 const mix=fixture();
 mix[2023][1]=row(1000);mix[2024][1]=row(950);
 delete mix[2024][2];delete mix[2022][3];
 const rows=panel(mix,'All').filter(r=>r.year===2024);
 const a=rows.find(r=>r.id==='1');
 assert.equal(a.event,1);assert.equal(a.x[0],Math.log(1000));
 assert.equal(rows.find(r=>r.id==='2').actual,null);
 assert.ok(!rows.find(r=>r.id==='3'));
 assert.throws(()=>panel(mix,'unrecognized'));
});
test('standardization, tied ROC ranks, squared probability loss and directional error',()=>{
 const scale=scaler([[1,8],[3,8]]);
 assert.deepEqual(scale([1,8]),[-1,0]);assert.deepEqual(scale([5,8]),[3,0]);
 assert.equal(auc([.5,.5],[0,1]),.5);assert.equal(auc([.9,.4,.2],[1,1,0]),1);
 assert.equal(auc([.5,.4],[1,1]),null);
 const s=score([{actual:30,volume:{k:40},risk:{k:.25},event:0},{actual:80,volume:{k:60},risk:{k:.75},event:1}],'k');
 assert.equal(s.mae,15);assert.equal(s.bias,-5);assert.equal(s.brier,.0625);
 assert.equal(s.wape,30/110);
});
test('ridge linear and logistic predictions respect fitted direction',()=>{
 const X=[[-1],[-1],[1],[1]],y=[0,0,1,1];
 for(const binary of [true,false]){
   const f=regression(X,y,binary);
   assert.ok(f([-1])<.2&&f([1])>.8);
   assert.ok(Math.abs(f([0])-.5)<1e-8);
 }
});
test('changing every final outcome cannot change any final prediction or peer assignment',()=>{
 const mix=fixture(),a=panel(mix,'All');
 for(const id in mix[2024])mix[2024][id]=row(9000);
 const b=panel(mix,'All'),f=evaluate(a,2024),g=evaluate(b,2024);
 assert.notEqual(f.rows[0].actual,g.rows[0].actual);
 assert.deepEqual(cluster(a.filter(r=>r.year===2024)),cluster(b.filter(r=>r.year===2024)));
 for(let i=0;i<f.rows.length;i++)for(const k of methods){
   assert.equal(f.rows[i].volume[k],g.rows[i].volume[k]);
   assert.equal(f.rows[i].risk[k],g.rows[i].risk[k]);
   assert.ok(f.rows[i].risk[k]>=0&&f.rows[i].risk[k]<=1);
   assert.ok(Number.isFinite(f.rows[i].volume[k]));
 }
});
