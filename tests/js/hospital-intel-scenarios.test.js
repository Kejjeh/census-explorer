'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {finance,closure,allocate,miles,mount,snapshot,summary,assumptions}=require('../../intelligence/scenarios.js');
const filing={net:100000000,expense:90000000,result:10000000,name:'Shared & verified'};
const fixture=()=>({
  release:'fixture',
  sites:{
    '1':{certificate:'A',name:'One',point:[42,-74],beds:50},
    '2':{certificate:'A',name:'Two',point:[42.05,-74],beds:35},
    '3':{certificate:'B',name:'Three',point:[42.07,-74],beds:45},
    '4':{name:'Tiny',point:[42.12,-74],beds:1},
    '5':{name:'Unknown',point:null,beds:0},
    '6':{name:'Distant',point:[44,-75],beds:80},
    '7':{name:'ED',point:[42.04,-74],type:'Rural Emergency Hospital',beds:20}
  },
  mix:{2024:{'1':[1000],'2':[3000],'3':[6000],'4':[8],'5':[50],'6':[2000],'7':[1500]}},
  icr:{2024:{A:filing}}
});
test('neutral ledger reproduces filing with no movement or uncertainty when shocks are zero',()=>{
  const f=finance(filing,{spread:0});
  assert.equal(f.source,f.balance);
  assert.equal(f.gap,0);
  assert.equal(f.delta,0);
  assert.deepEqual(f.bridge,[0,0,0,0,0]);
  assert.deepEqual(f.quantiles,[f.source,f.source,f.source]);
  assert.equal(f.negativeFraction,0);
});
test('interactions use the updated activity and funding stays outside revenue',()=>{
  const changes={volume:10,medicaid:5,medicare:-3,medicaidWeight:50,medicareWeight:20,
    wages:8,labor:60,variable:25,funding:-20};
  const f=finance(filing,changes);
  assert.equal(f.net,112090000);
  assert.equal(f.expense,96678000);
  assert.equal(f.balance,-4588000);
  assert.equal(f.gap,4588000);
  assert.equal(f.margin,f.service/f.net);
  assert.equal(f.delta,f.bridge.reduce((a,b)=>a+b,0));
  assert.deepEqual(f,finance(filing,changes));
  assert.ok(f.quantiles[0]<f.quantiles[1]&&f.quantiles[1]<f.quantiles[2]);
});
test('commercial prices affect only commercial revenue and are included once',()=>{
  const v=finance(filing,{commercial:5,spread:0});
  assert.equal(v.commercialImpact,1250000);
  assert.equal(v.balance,11250000);
  assert.equal(v.sensitivity.find(([k])=>k==='Commercial rate')[1],250000);
  assert.equal(v.otherShare,10);
  assert.deepEqual(v.quantiles,[11250000,11250000,11250000]);
  assert.equal(finance(filing,{commercial:-5,commercialWeight:30,volume:10}).commercialImpact,-1650000);
  assert.equal(finance(filing,{commercial:20,commercialWeight:0}).commercialImpact,0);
  assert.equal(finance(filing,{commercialWeight:35}).otherShare,0);
  assert.throws(()=>finance(filing,{commercialWeight:36}),/100%/);
  assert.throws(()=>finance(filing,{commercial:26}));
});
test('invalid inputs, incomplete filings and unsupported source volumes fail closed',()=>{
  assert.throws(()=>finance({...filing,result:100}));
  assert.throws(()=>finance({...filing,net:null}));
  assert.throws(()=>finance(filing,{wages:NaN}));
  assert.throws(()=>finance(filing,{medicaidWeight:80,medicareWeight:21}));
  assert.throws(()=>closure(fixture(),'1',{days:0}));
  assert.throws(()=>closure(fixture(),'4'));
  assert.throws(()=>closure(fixture(),'5'));
  assert.throws(()=>allocate(10,[{id:1,weight:1,cap:1},{id:1,weight:1,cap:10}]));
});
test('capacity binds before proportional reallocation, with stable rounding and unmet demand',()=>{
  const sites=[{id:'z',cap:2,weight:99},{id:'b',cap:8,weight:1},{id:'a',cap:8,weight:1}];
  const z=allocate(11,sites);
  assert.deepEqual(z.destinations.map(s=>[s.id,s.added]),[['a',5],['b',4],['z',2]]);
  assert.equal(z.unallocated,0);
  assert.equal(allocate(30,sites).unallocated,12);
  assert.equal(allocate(30,[]).unallocated,30);
  assert.equal(allocate(0,sites).assigned,0);
  assert.equal(sites[0].added,undefined);
  for(let i=0;i<200;i++){
    const ls=Array.from({length:i%16},(_,j)=>({id:j,weight:(j+1)**2/(1+i%3),cap:(7*j+3*i)%19}));
    const out=allocate(i,ls);
    assert.equal(out.assigned,Math.min(i,ls.reduce((s,r)=>s+r.cap,0)));
    assert.ok(out.destinations.every(d=>d.added<=d.cap&&Number.isInteger(d.added)));
    assert.deepEqual(out,allocate(i,ls.reverse()));
  }
});
test('diversion respects radius, staffed bed constraints, growth caps and missing data',()=>{
  assert.equal(miles([42,-74],[42,-74]),0);
  assert.ok(Math.abs(miles([0,0],[0,1])-69.094)<.01);
  const data=fixture();
  const a=closure(data,'1',{spare:10,growth:10,days:5});
  assert.equal(a.capacity,255+328);
  assert.equal(a.assigned,a.capacity);
  assert.equal(a.unallocated,417);
  assert.deepEqual(a.excluded,{missing:1,coordinates:1,category:1,outside:1});
  assert.deepEqual(a.destinations.map(s=>s.id),['3','2']);
  assert.equal(closure(data,'1',{spare:0}).unallocated,1000);
  assert.equal(closure(data,'1',{radius:1}).assigned,0);
  assert.equal(closure(data,'1',{growth:1}).capacity,90);
  const b=closure(data,'1',{decay:0,diversion:12});
  assert.deepEqual(b.destinations.map(s=>s.added),[80,40]);
  assert.equal(b.demand,120);
  assert.equal(closure(data,'1',{diversion:0}).weightedMiles,null);
});
test('mount keeps distinct finance and site scopes, summaries and unavailable states',()=>{
  const el=()=>({innerHTML:'',querySelector(){return this},addEventListener(){}});
  const root=el(),d=fixture();
  const fin=el(),div=el(),report=el(),map=el();
  root.querySelector=s=>s==='[data-sc-finance]'?fin:s==='[data-sc-closure]'?div:root;
  fin.querySelector=()=>report;div.querySelector=()=>map;
  assert.equal(snapshot('1'),null);
  mount(root,d,'1');
  assert.match(fin.innerHTML,/2 linked sites/);assert.match(fin.innerHTML,/Shared &amp; verified/);
  assert.match(map.innerHTML,/modeled stays/);assert.doesNotMatch(map.innerHTML,/NaN|Infinity/);
  assert.match(summary('1'),/certificate A/);assert.match(assumptions('1'),/spare beds/);
  assert.match(assumptions('1'),/Commercial revenue share 25%/);
  assert.match(fin.innerHTML,/Commercial rate/);
  assert.match(fin.innerHTML,/unavailable or withheld/);
  const saved=snapshot('1');saved.finance.gap=100;
  assert.equal(snapshot('1').finance.gap,0);
  mount(root,d,'2');assert.equal(snapshot('2').closure.source,3000);
  assert.equal(snapshot('2').finance.balance,snapshot('1').finance.balance);
  d.icr[2024].B={...filing,result:7400,expense:99992600};
  mount(root,d,'3');assert.match(report.innerHTML,/0\.007%/);
  d.icr[2024].B={...filing,result:-40300,expense:100040300};
  mount(root,d,'3');assert.match(report.innerHTML,/-0\.040%/);
  mount(root,d,'4');assert.equal(summary('4'),'');assert.equal(assumptions('4'),'');
});
if(process.env.ATLAS_SCENARIO_SITE)test('December release reconciliation and constrained diversion',async()=>{
  const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
  const {hydrateAtlas}=require('../../web/atlas-pages');
  const site=process.env.ATLAS_SCENARIO_SITE,overlay=process.env.ATLAS_SCENARIO_OVERLAY||site;
  const html=fs.readFileSync(path.join(overlay,'atlas.html'),'utf8');
  const raw=html.match(/id="records">(.+?)<\/script>/s)[1];
  const digest=buf=>crypto.createHash('sha256').update(buf).digest('hex');
  require('../../intelligence/source.js');
  assert.equal(digest(raw),globalThis.AtlasSource.seedHash);
  const data=await hydrateAtlas(JSON.parse(raw),async ref=>{
    const b=fs.readFileSync(path.join(site,ref.file));
    assert.equal(digest(b),ref.sha256);
    return JSON.parse(b);
  },['2024','mix','map']);
  const linked=new Set();
  let n=0,m=0;
  for(const [id,s] of Object.entries(data.sites)){
    const f=data.icr[2024][s.certificate];
    if(f){
      assert.equal(finance(f).balance,f.result);
      linked.add(s.certificate);n++;
    }
    if(!s.point||!data.mix[2024][id])continue;
    const v=closure(data,id);
    assert.equal(v.unallocated+v.assigned,data.mix[2024][id][0]);
    assert.equal(v.assigned,Math.min(v.demand,v.capacity));
    for(const t of v.destinations){
      assert.notEqual(t.id,id);
      assert.ok(t.distance<=20&&t.added<=t.cap);
      assert.ok(t.added<=t.stays*.15&&t.added*5<=t.beds*365*.08);
    }
    m++;
  }
  assert.deepEqual([n,linked.size,m],[195,127,198]);
  const t=closure(data,'1176',{radius:2,spare:1,days:9,diversion:75,decay:3});
  assert.deepEqual([t.demand,t.assigned,t.unallocated],[10808,687,10121]);
  const f=finance(data.icr[2024]['7000014H'],{volume:-4,medicaid:5,medicare:-2,wages:6,funding:-10});
  assert.equal(f.balance,-120708081);
});
