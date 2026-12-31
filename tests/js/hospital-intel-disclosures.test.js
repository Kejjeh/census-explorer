'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {lookup,render,reports}=require('../../intelligence/disclosures');
const {sbh,wyckoff,jamaica,nyc,wmc}=reports;
const sites=Object.fromEntries(Object.values(reports).flatMap(report=>
 Object.entries(report.sites).map(([id,certificate])=>[id,{certificate}])));
test('all eleven entity-years balance and source locators are available',()=>{
 const ids=new Set(),urls=new Set();
 let n=0;
 for(const report of Object.values(reports)){
  const {result,revenue,expense,years,patient,other=[],cash,included}=report;
  n+=years.length;
  for(const id in report.sites){
   assert.ok(!ids.has(id));
   ids.add(id);
   assert.equal(lookup({sites},id),report);
   const html=render({sites},id);
   assert.doesNotMatch(html,/NaN|Infinity|undefined|�/);
   assert.equal(html.match(/data-target="disclosures"/g).length,4);
   assert.ok(html.includes(report.entity));
  }
  for(const [,url,pages] of report.sources){
   urls.add(url);
   assert.equal(new URL(url).protocol,'https:');
   assert.match(pages,/PDF pp\./);
  }
  for(const series of [revenue,expense,result,patient,included||[],...[...cash,...other].map(r=>r[1])]){
   if(!series.length)continue;
   assert.equal(series.length,years.length);
   assert.ok(series.every(v=>v===null||Number.isSafeInteger(v)));
  }
  years.forEach((year,i)=>{
   assert.equal(year,years[0]-i);
   assert.equal(revenue[i]-expense[i],result[i]);
   assert.ok(patient[i]>0&&patient[i]<revenue[i]);
  });
 }
 assert.equal(n,11);
 assert.equal(ids.size,16);
 assert.equal(urls.size,7);
});
test('SBH sensitivity removes only recognized DPT and leaves advances out',()=>{
 assert.deepEqual(sbh.cash[0][1],[98400,143900,null]);
 assert.deepEqual(sbh.included,[91430,81785,66435]);
 const html=render({sites},1176);
 assert.match(html,/≈\$98\.4M/);
 assert.match(html,/advances received/);
 assert.match(html,/27\.7% reduction/);
 for(const v of ['−$66.088M','−$76.369M','−$47.811M'])assert.ok(html.includes(v));
 assert.ok(!html.includes('−$73.058M'));
 assert.ok(html.includes('—'));
});
test('timing, financing and grant subcategories stay distinct',()=>{
 assert.deepEqual(jamaica.cash[0][1],[0,27380]);
 assert.deepEqual(jamaica.included,[112226,82118]);
 assert.deepEqual(jamaica.other[2][1],[17400,0]);
 const html=render({sites},1629);
 assert.match(html,/−\$198\.820M/);
 assert.match(html,/\$1,000 below/);
 assert.deepEqual(wyckoff.cash[0][1],[4600,18200]);
 assert.deepEqual(wyckoff.cash[1][1],[56600,70600]);
 for(const id of [1318,1139])assert.doesNotMatch(render({sites},id),/Result if excluded/);
});
test('system amounts use the correct columns and exclude nonoperating grants',()=>{
 assert.equal(nyc.end,'June 30');
 assert.equal(nyc.cash[0][1][0],522000+458000);
 assert.deepEqual(nyc.cash[1][1],[3189443,2568913]);
 assert.deepEqual(nyc.included,[585200,0]);
 for(let i=0;i<2;i++){
  const [expense,benefits,pension,adjustment]=wmc.other;
  assert.equal(expense[1][i]+benefits[1][i]+pension[1][i]+adjustment[1][i],wmc.expense[i]);
  assert.equal(nyc.patient[i]+nyc.included[i]+nyc.other.slice(1).reduce((s,r)=>s+r[1][i],0),nyc.revenue[i]);
 }
 assert.match(render({sites},1165),/−\$538\.830M/);
 assert.equal(render({sites},1165),render({sites},1692));
 assert.match(render({sites},1139),/nonoperating/);
});
test('directory requires the reviewed site and certificate pair and never interpolates untrusted values',()=>{
 const changed={sites:{...sites,1176:{certificate:'other'},999:{certificate:'7000014H',name:'<script>'}}};
 for(const id of ['1176','999','missing','<img>','toString']){
  const html=render(changed,id);
  assert.equal(lookup(changed,id),null);
  assert.match(html,/No reviewed audit/);
  assert.doesNotMatch(html,/data-focus="1176"|data-focus="999"|<script>|<img>|\$25\.342M/);
  assert.match(html,/data-focus="1318"/);
 }
});
if(process.env.ATLAS_OVERLAY){
 test('the verified site directory retains all 16 reviewed links',()=>{
  const fs=require('node:fs'),path=require('node:path');
  const html=fs.readFileSync(path.join(process.env.ATLAS_OVERLAY,'atlas.html'),'utf8');
  const all=JSON.parse(html.match(/id="records">(.+?)<\/script>/s)[1]);
  assert.equal(Object.keys(all.sites).filter(id=>lookup(all,id)).length,16);
  assert.equal(all.sites[1176].name,'SBH Health System');
  for(const id in nyc.sites)assert.equal(all.sites[id].system,'NYC Health + Hospitals');
 });
}
