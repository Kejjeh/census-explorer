'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../../web/hospital-compare.js');
const sites={
  '01':{name:'North',system:'River',fips:'001',certificate:'AA'},
  '02':{name:'Lake',system:'River',fips:'003',certificate:'AA'},
  '03':{name:'East',system:'River Inc',fips:'001',certificate:'BB'},
  '04':{name:'Unknown',system:'',fips:'',certificate:''},
};
const cat={sites,categories:Object.fromEntries(['safety','infection','payer'].map(t=>
  [t,{measures:[{id:t+'0',label:'A'},{id:t+'1',label:'B'}]}]))};
const geoSites={
  '01':{...sites['01'],point:[43,-74],type:'Hospital',beds:176},
  '02':{...sites['02'],point:[43.1,-74],type:'Hospital',beds:100},
  '03':{...sites['03'],point:[43.05,-74],type:'Hospital',beds:0},
  '04':{...sites['04'],point:null,type:'Other',beds:null},
  '05':{...sites['03'],name:'West',point:[45,-74],type:'Other',beds:230,certificate:'CC'},
};
test('nearby uses miles across counties; preserves sites with zero beds and excludes unknowns',()=>{
  const s=C.readSelection('site=01&scope=nearby&radius=10&type=Hospital',{...cat,sites:geoSites});
  assert.ok(Math.abs(C.milesBetween([0,0],[0,1])-69.09)<0.1);
  assert.equal(C.milesBetween(null,[43,-74]),null);
  assert.deepEqual(C.cohortSites(geoSites,s),['03','02']);s.beds='0-49';
  assert.deepEqual(C.cohortSites(geoSites,s),['03']);assert.equal(C.milesBetween([43,-74],[43,-74]),0);
  assert.deepEqual(C.readSelection(C.queryFor(s),{...cat,sites:geoSites}),s);
  assert.deepEqual(C.cohortSites(geoSites,{...s,anchor:'04'}),[]);
  assert.deepEqual(C.cohortSites(geoSites,{...s,scope:'all',type:'Other',beds:'150-299'}),['05']);
});
test('CMS benchmarks count a shared CCN once and explain unlinked or excluded reporting entities',()=>{
  const registry={'1':{name:'Main',ccn:'A'},'2':{name:'Main campus',ccn:'A'},
    '3':{name:'Neighbor',ccn:'B'},'4':{name:'Neighbor campus',ccn:'B'},'5':{name:'Unlinked'}};
  const s={anchor:'1',peers:['2','3','4','5'],scope:'all',tab:'cms_outcomes'};
  const p='07/01/2024 through 06/30/2025';
  const b=C.annualBenchmarks(registry,s,[p],{[p]:{A:[99,''],B:[0,'']}})[p];
  assert.equal(b.count,1);assert.equal(b.possible,1);assert.equal(b.value,0);
  assert.deepEqual(b.details.find(r=>r.key==='B').ids,['3','4']);
  assert.match(b.details.find(r=>r.key==='A').why,/Shares/);
  assert.match(b.details.find(r=>!r.key).why,/No verified CCN/);
  assert.equal(C.seriesFor(registry,s).length,3);
});
test('annual median respects cohort filters, anchors, versions, zeros, and distinct filing entities',()=>{
  const s=C.readSelection('site=01&peer=02&scope=all',{...cat,sites:geoSites});
  const data={2023:{'01':[999,'a'],'02':[0,'a'],'03':[6,'a'],'04':[8,'b'],'05':[null,'unavailable']},
    2022:{'02':[0,'a'],'03':[8,'b']}};
  let b=C.annualBenchmarks(geoSites,s,[2022,2023,2024],data);
  assert.deepEqual([b[2023].count,b[2023].value,b[2023].possible],[2,3,4]);
  assert.equal(b[2022].value,null);assert.equal(b[2024].count,0);
  assert.equal(C.annualBenchmarks(geoSites,s,[2021],{2021:{'01':[9,''],'02':[1,'a']}})[2021].value,null);
  s.scope='nearby';s.radius=10;s.beds='0-49';
  assert.equal(C.annualBenchmarks(geoSites,s,[2023],data)[2023].value,6);
  s.scope='all';s.beds='';s.tab='payer';
  b=C.annualBenchmarks(geoSites,s,[2023],{2023:{AA:[99,''],BB:[0,''],CC:[10,'']}});
  assert.deepEqual([b[2023].value,b[2023].count,b[2023].possible],[5,2,2]);
});
test('same-system and local are independent, keep existing peers when switching',()=>{
  const s=C.readSelection('site=01',cat);
  assert.deepEqual(C.eligiblePeers(sites,s),['02']);
  s.peers.push('02');s.scope='local';
  assert.deepEqual(C.eligiblePeers(sites,s),['03']);
  s.scope='all';assert.deepEqual(C.eligiblePeers(sites,s),['03','04']);
  for(const scope of ['system','local'])assert.deepEqual(C.eligiblePeers(sites,{anchor:'04',scope,peers:[]}),[]);
});
test('share link restores the hospital roster, active tab and measure in all three tabs',()=>{
  const s=C.readSelection('site=01&peer=02&peer=03&peer=02&peer=01&peer=09&tab=payer&payer=payer1&infection=infection1&scope=local',cat);
  assert.deepEqual(s.peers,['02','03']);assert.equal(s.tab,'payer');
  assert.deepEqual(C.readSelection(C.queryFor(s),cat),s);
  assert.deepEqual(C.readSelection('site=absent&peer=01&tab=constructor',cat).peers,[]);
});
test('clinical trends use individual sites; payer deduplicates exact certificates and preserves missing ones',()=>{
  const s=C.readSelection('site=01&peer=02&peer=04',cat);
  assert.deepEqual(C.seriesFor(sites,s).map(g=>g.key),['01','02','04']);
  s.tab='payer';const g=C.seriesFor(sites,s);assert.deepEqual(g[0].ids,['01','02']);assert.equal(g.length,2);
  assert.equal(C.pointFor({'2023':{AA:[0,'']}},2023,g[0])[0],0);
  assert.equal(C.pointFor({},2022,g[0])[0],null);assert.match(C.pointFor({},2023,g[1])[1],/certificate/);
  assert.deepEqual(C.splitPayer('Acute · Days · Medicare'),['Acute · Days','Medicare']);
});
test('missing years, changed software, and unversioned infection observations cannot imply continuous trends',()=>{
  const r=[0,'v1'];assert.ok(C.canConnect('safety',2021,r,2022,r));
  for(const [year,a,b] of [[2023,r,r],[2022,r,[0,'v2']],[2022,[null],r],[2022,[0,''],[0,'']]])
    assert.equal(C.canConnect('safety',2021,a,year,b),false);
  assert.equal(C.canConnect('infection',2021,r,2022,r),false);
  assert.equal(C.canConnect('payer',2021,[0,''],2022,[4,'']),true);
});
