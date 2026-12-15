'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const ctx={URLSearchParams,crypto:require('node:crypto').webcrypto,TextEncoder};
for(const name of ['atlas-markets','atlas'])
  vm.runInNewContext(fs.readFileSync(require.resolve('../../web/'+name+'.js'),'utf8'),ctx);
const groups=['Commercial','Other government','Medicaid','Medicare','Other'];
const row=(p,t,n,z='104')=>({permanent_facility_id:p,payment_typology_1:t,n,zip_code:z});
const mixture=(n=100)=>({'1':[n,[40,0,20,20,n-80],[],[true,true,true,true,true]]});
test('small market shares and movements retain direction and trends leave missing years blank',()=>{
 assert.equal(ctx.marketPercent(20/54500*100),'0.04%');
 assert.equal(ctx.marketPercent(11/2339462*100),'0.0005%');
 assert.equal(ctx.marketPercent(null),'—');
 assert.equal(ctx.marketPoints(-.003),'↓ <0.01');
 assert.equal(ctx.marketPoints(0),'0.00');
 const series=[[2019,35],[2020,null],[2021,21],[2022,86],[2023,undefined],[2024,54]];
 assert.equal(ctx.originSpark(series.slice(0,3)),'');
 const plot=ctx.originSpark(series);
 assert.equal((plot.match(/<circle /g)||[]).length,4);
 assert.equal((plot.match(/M\d/g)||[]).length,3);
 assert.equal((plot.match(/L\d/g)||[]).length,1);
 assert.match(plot,/2020 · unavailable/);
});
test('local markets retain only masked directory rows, expire and invalidate on damage or release change',async()=>{
 const d={sites:{1:{}},groups,release:'test',parts:{mix:{sha256:'fixture'}},mix:{}},layers={};
 for(let y=2019;y<=2024;y++){
   d.mix[y]=mixture();
   layers[y]=Object.fromEntries(['All','Medicaid','Medicare','Commercial'].map(k=>
     [k,{104:{total:100,sites:{1:k==='All'?57:12,2:20}},Other:{total:48,sites:{1:18}}}]));
 }
 const records=new Map();
 const storage={setItem:(k,v)=>records.set(k,v),getItem:k=>records.get(k),removeItem:k=>records.delete(k)};
 const now=Date.now(),save=()=>ctx.rememberMarkets(d,layers,storage,now);
 assert.equal(await ctx.recallMarkets(d,storage),null);
 await save();
 const restored=await ctx.recallMarkets(d,storage,now+1);
 assert.equal(restored.layers[2020].Medicaid[104].sites[1],12);
 assert.equal(restored.layers[2020].Medicaid[104].sites[2],undefined);
 assert.equal(restored.layers[2020].All.Other,undefined);
 assert.equal(await ctx.recallMarkets(d,storage,now+30*86400000),null);
 assert.equal(records.size,0);
 await save();
 assert.equal(await ctx.recallMarkets({...d,release:'next'},storage),null);
 await save();
 for(const [key,v] of records)records.set(key,v.replace('57','47'));
 assert.equal(await ctx.recallMarkets(d,storage),null);
 layers[2019].Medicaid[104].sites[1]=5;
 await assert.rejects(save(),/Invalid count/);
 delete layers[2019];
 await assert.rejects(save(),/Incomplete years/);
 assert.equal(records.size,0);
});
function fixture(rest=20){
 const data=[];
 for(const [label,first,total] of [['Medicaid',20,635606],['Medicare',20,929267],
   ['Blue Cross/Blue Shield',22,200000],['Private Health Insurance',18,321992],['Self-Pay',rest,109872]]){
   data.push(row('000001',label,first),row('002',label,total-first));
 }
 return data;
}
test('ZIP payer groups reconcile statewide, retain unlinked facilities and combine both commercial labels',()=>{
 const d=ctx.marketLayers(fixture(),'2024',mixture(),groups);
 assert.equal(d.Commercial['104'].sites['1'],40);
 assert.equal(d.Commercial['104'].total,521992);
 assert.equal(d.Medicaid['104'].total,635606);
 assert.equal(d.All['104'].total,2196737);
 assert.equal(d.All['104'].sites['2'],2196637);
 assert.equal(d.Medicaid['104'].sites['2'],undefined);
});
test('bad payer totals, hospital mismatches, truncated and duplicate groups fail closed',()=>{
 const a=fixture();
 const invalid=mixture();invalid[1][1][2]++;
 assert.throws(()=>ctx.marketLayers(a,'2024',invalid,groups));
 assert.throws(()=>ctx.marketLayers([...a,a[0]],'2024',mixture(),groups));
 assert.throws(()=>ctx.marketLayers(a.slice(1),'2024',mixture(),groups));
 a[0].payment_typology_1='unmapped';
 assert.throws(()=>ctx.marketLayers(a,'2024',mixture(),groups));
});
test('a suppressed payer or small residual cannot be isolated by subtracting displayed groups',()=>{
 const protectedMix=mixture();protectedMix[1][3][3]=false;
 const a=ctx.marketLayers(fixture(),'2024',protectedMix,groups);
 assert.equal(a.Medicare['104'].sites['1'],undefined);
 const b=ctx.marketLayers(fixture(5),'2024',mixture(85),groups);
 assert.equal(b.Medicaid['104'].sites['1'],undefined);
 assert.equal(b.All['104'].sites['1'],85);
});
test('a sole hidden origin is protected across ZIP prefixes and zeroes are not inferred',()=>{
 const d=ctx.originMatrix([row(1,'',5),row(2,'',27),row(1,'',30,'105'),row(1,'',55,'106')],117,{'1':[90]});
 assert.equal(d['104'].sites[1],undefined);
 assert.equal(d['105'].sites[1],undefined);
 assert.equal(d['106'].sites[1],55);
});
test('area volume plus share explains the exact change even when share declines and stays increase',()=>{
 const s=ctx.marketShift({n:50,total:200},{n:63,total:300});
 assert.deepEqual({...s},{change:13,expected:75,demand:25,share:-12,pp:s.pp});
 assert.ok(Math.abs(s.pp+4)<1e-9);
 for(let i=0;i<100;i++){
   const r=ctx.marketShift({n:42,total:132},{n:30+i,total:200+i});
   assert.equal(r.change,r.demand+r.share);
 }
 assert.equal(ctx.marketShift({n:10,total:150},{n:60,total:300}),null);
 assert.equal(ctx.marketShift({n:20,total:150},{}),null);
});
test('only statewide aggregated counts are requested, with all payer groups returned in one query',()=>{
 for(let y=2019;y<=2024;y++){
   const q=new URL(ctx.marketQuery(y,'https://health.data.ny.gov/d/test',true)).searchParams;
   assert.equal(q.get('$group'),(y===2024?'zip_code':'zip_code_3_digits')+',permanent_facility_id,payment_typology_1');
   assert.equal(q.get('$select'),q.get('$group')+',count(*) as n');
   assert.ok(!q.has('$where'));
 }
});
