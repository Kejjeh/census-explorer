'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const model=require('../../intelligence/support');
const d={icr:{},sites:{},history:require('../../intelligence/history.json'),
  funding:require('../../intelligence/funding.json'),quality:require('../../intelligence/quality.json')};
for(const cert of Object.keys(d.history.history))d.sites[cert]={certificate:cert,name:cert};
const rows=model.cohort(d);
test('named amounts, loss crossings, and distinct certificate gaps tie to independent source extraction',()=>{
 const t=model.totals(rows);
 assert.equal(rows.length,127);
 assert.deepEqual([t.n,t.removed,t.base,t.gap,t.known,t.persistent],[23,190495883,304597808,450892460,23,12]);
 assert.equal(t.tested.filter(x=>x.trend.losses===3&&x.trend.observed===3).length,9);
 assert.deepEqual(['cross','covers','existing'].map(k=>rows.filter(x=>x.group===k).length),[6,10,7]);
 assert.equal(model.totals(model.cohort(d,{fraction:.5})).gap,370344728);
 assert.match(model.budgetText(t,300),/150,892,460/);
 assert.match(model.budgetText(t,500),/49,107,540/);
 assert.equal(model.totals(model.cohort(d,{year:2010})).n,0);
});
test('signed reversals, grant totals, invalid records and declining scopes',()=>{
 const r={year:2024,net:900,other:100,expense:800,operating:200};
 const f={193:90,196:-40,90:80};
 assert.equal(model.screen(r,f).adjusted,150);
 assert.equal(model.screen(r,f,'grants').adjusted,120);
 for(const invalid of [{193:90,90:80},{193:-1,90:5},{193:0},{196:77},null]){
   const row=model.screen(r,invalid);
   assert.equal(row.aid,null);
   assert.equal(model.group({...row,full:true}),'unknown');
 }
 assert.equal(model.screen({...r,grantMismatch:true},f).aid,null);
 assert.equal(model.screen({...r,otherMismatch:true},f).aid,null);
 assert.equal(model.screen(r,{90:1000,193:1000}).gap,null);
 assert.throws(()=>model.screen(r,f,'target',null));
 assert.throws(()=>model.screen(r,f,'target',1,1));
 assert.equal(model.group({...model.screen(r,f),full:false}),'excluded');
});
test('every available bridge ties and substitutions are transparent',()=>{
 let n=0,valid=0;
 for(const cert in d.history.history){
   const series=model.series(d,cert);n+=series.length;
   for(const [i,x] of series.entries()){
     const a=series[i-1],terms=model.bridge(a,x);
     if(terms){
       assert.ok(Math.abs(terms.reduce((s,t)=>s+t[1],0)+a.operating-x.operating)<.01);
       valid++;
     }
   }
 }
 assert.equal(n,1883);assert.equal(valid,1718);
 assert.equal(model.bridge(null,rows[0]),null);
});
test('positive target reserves a margin on all new revenue and does not double count spending',()=>{
 const r={full:true,revenue:1000,removed:100,adjusted:-100,expense:1000,net:800,share:.25};
 const p=model.plan(r,.05,{extra:10,rate:.1,save:.03,cases:3,contribution:25,yieldPerCase:100});
 const restoredRevenue=890+20+300+p.gap;
 assert.ok(Math.abs((restoredRevenue-(970+225))/restoredRevenue-.05)<1e-10);
 assert.equal(p.cases,8);
 assert.equal(p.proxy,200);
 assert.equal(model.plan({...r,share:null},0,{rate:.1}),null);
 assert.equal(model.plan(r,0,{extra:601}),null);
 assert.equal(model.plan(r,0,{contribution:25,yieldPerCase:20}),null);
 assert.equal(model.plan(r,0,{cases:.1}),null);
 assert.equal(model.plan(r,.05,{yieldPerCase:100,contribution:5}).cases,null);
 assert.equal(model.plan(r,0,{save:.1}).gap,0);
});
test('all budgets and standalone thresholds across paired commercial definitions',()=>{
 for(const mode of ['core','expanded']){
   const data={...d,commercialMode:mode};
   const t=model.totals(model.cohort(data));
   const lift=t.tested.filter(r=>r.gap>0).map(r=>model.plan(r,0).threshold).filter(Number.isFinite).sort((a,b)=>a-b);
   assert.equal(lift.length,12);assert.equal(lift.filter(x=>x>.1).length,9);
   assert.equal(lift.filter(x=>x>1).length,mode==='core'?4:2);
   for(const r of t.tested){
     const a=model.plan(r,.02);
     if(a.threshold!=null)assert.ok(model.plan(r,.02,{rate:a.threshold}).gap<.01);
     assert.ok(model.plan(r,.02,{save:a.cut}).gap<.01);
   }
   const csv=model.csv([{...rows[0],name:'=1+1'},...rows.slice(1)],{scope:'target',fraction:1,margin:0},data);
   assert.match(csv,/"'=1\+1"/);
   assert.equal(csv.split('\r\n').length,128);
   assert.match(csv,mode==='core'?/Narrow commercial/:/Broad commercial proxy/);
 }
});

test('three-year repeated pressure, funding retained, and combined action totals',()=>{
 for(const [fraction,margin,amount,retained,missing] of [
   [0,0,304597808,190495883,7],[.5,0,370344728,95247941.5,10],[1,0,450892460,0,13],
   [0,.02,395214227,190495883,10],[.5,.02,469022811,95247941.5,14],[1,.02,552286316,0,14]
 ]){
   const o={fraction,margin};
   const v=model.policy(model.totals(model.cohort(d,o)),o);
   assert.equal(Math.round(v.gap),amount);
   assert.equal(v.retained,retained);assert.equal(v.remaining,missing);
   assert.equal(v.total,v.gap+v.retained);
 }
 for(const commercialMode of ['core','expanded']){
   const v=model.policy(model.totals(model.cohort({...d,commercialMode})),{strategy:'both',margin:0});
   assert.deepEqual([v.remaining,v.complete,v.recurring,v.floor,v.latest,v.missing],[9,14,9,361003464,380839823,1]);
   assert.equal(Math.round(v.gap),commercialMode==='core'?357776682:353261188);
 }
});
// Real PFIs, so the reviewed link table applies. 7002054H is NewYork-Presbyterian and 7002002H is Mount Sinai Beth Israel.
const linked={...d,sites:{1306:{name:'Brooklyn Methodist',certificate:'7002054H'},1286:{name:'Brookdale',certificate:'7001002H'},1324:{name:'Mount Sinai Brooklyn',certificate:null}}};
function render(id,choose={}){
 const els={},root={innerHTML:'',querySelector:k=>!root.innerHTML.includes('id="'+k.slice(1)+'"')?null:els[k]??={addEventListener(){},setAttribute(){},focus(){},scrollIntoView(){},checkValidity:()=>true,value:'0',valueAsNumber:0}};
 model.mount(root,linked,id);
 for(const [k,value] of Object.entries(choose))els['#su-'+k].onchange({target:{value}});
 const html=root.innerHTML;
 els['#su-filter'].onchange({target:{value:'all'}});
 const table=els['#su-table'].innerHTML;
 els['#su-reset'].onclick();
 return {html,table};
}
test('portfolio rows open only a site that the filing covers in that year',()=>{
 const row=(cert,year)=>model.cohort(linked,{year}).find(r=>r.cert===cert);
 assert.equal(row('7002054H',2024).site,'1306');
 assert.equal(row('7002054H',2022).site,undefined);
 assert.equal(row('7002002H',2024).site,undefined);
 // Every filing stays in the totals. Only its link changes.
 assert.equal(model.cohort(linked).length,127);
 assert.equal(model.totals(model.cohort(linked)).gap,450892460);
 const {html,table}=render('1286');
 assert.match(html,/104 of 127 certificate filings remain outside this test\. 2 of 127 link to a current directory site for 2024/);
 assert.doesNotMatch(html+table,/undefined/);
 assert.match(table,/7002002H · No current directory site/);
 assert.match(table,/data-focus="1306"/);
});
test('a site never shows a filing from a year when it filed separately',()=>{
 const now=render('1306').html;
 assert.match(now,/id="su-file"/);
 assert.match(now,/Review 2 filings through 2024/);
 assert.match(now,/Three contiguous full periods are unavailable/);
 assert.match(now,/id="su-withheld">Financial filings for 2010–2022 are withheld/);
 const before=render('1306',{year:'2020'}).html;
 assert.doesNotMatch(before,/id="su-file"/);
 assert.match(before,/No linked filing for the selected hospital and year/);
 assert.match(render('1286').html,/Review 15 filings through 2024/);
 assert.doesNotMatch(render('1286').html,/su-withheld/);
});
