'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const core=require('../../intelligence/market-core');
const source=file=>fs.readFileSync(path.join(__dirname,'../..',file),'utf8').replace(/\r\n/g,'\n');
const groups=['Commercial','Other government','Medicaid','Medicare','Other'];
const references={2019:'4ny4-j5zv',2020:'nxi5-zj9x',2021:'tg3i-cinn',2022:'5dtw-tffi',2023:'46xm-urtu',2024:'sf4k-39ay'};
const url=y=>'https://health.data.ny.gov/d/'+references[y];
const mixture=()=>({'1':[100,[40,0,20,20,20],[],[true,true,true,true,true]]});
const dataset=()=>({
  sites:{1:{name:'Example <A>',point:[40.85,-73.9]}},groups,
  sparcsSources:Object.fromEntries(core.years.map(y=>[y,url(y)])),
  mix:Object.fromEntries(core.years.map(y=>[y,mixture()])),
  counties:{},lab:{anchors:{104:[40.85,-73.91]}}
});
const fixture=(y=2024)=>{
  const counts=y===2024?[635606,929267,521992,109872]:[648713,867570,506508,102963];
  return ['Medicaid','Medicare','Private Health Insurance','Self-Pay'].flatMap((p,i)=>{
    const site=[20,20,40,20][i];
    const row=(id,n)=>({[y===2024?'zip_code':'zip_code_3_digits']:'104',
      permanent_facility_id:id,payment_typology_1:p,n});
    return [row('00001',site),row('2',counts[i]-site)];
  });
};
test('market source validation and primary/complementary masking match the dashboard',()=>{
  const extract=source('intelligence/market-core.js');
  for(const [file,start,end] of [
    ['web/atlas.js','function usingPayer(','function changes('],
    ['web/atlas.js','function originMatrix(','function spreadsheet('],
    ['web/atlas-markets.js','// NYSDOH statewide','// Preserve small shares']
  ]){
    const src=source(file),i=src.indexOf(start),j=src.indexOf(end);
    assert.ok(i>=0&&j>i&&extract.includes(src.slice(i,j).trim()),'Reconcile changes in '+file);
  }
  const mix=mixture();
  mix[1][1]=[60,0,5,20,15];
  const row=core.maskedMix(mix)[1];
  assert.equal(row[1][2],null);assert.equal(row[1][4],null);
  assert.equal(row[1][0],60);assert.equal(mix[1][1][2],5);
});
test('queries are pinned and consist only of statewide grouped counts',()=>{
  for(const y of core.years){
    const target=new URL(core.query(y,url(y)));
    assert.equal(target.hostname,'health.data.ny.gov');
    assert.equal(target.searchParams.get('$where'),null);
    assert.equal(target.searchParams.get('$group'),(y==='2024'?'zip_code':'zip_code_3_digits')+',permanent_facility_id,payment_typology_1');
    assert.throws(()=>core.query(y,'https://example.com/d/'+references[y]));
  }
  assert.throws(()=>core.query('2018',url(2024)));
});
test('unlinked destinations stay in denominators; reject duplicates, truncation and changed totals',()=>{
  const d=dataset(),records=fixture(),m=core.aggregate(d,2024,records);
  assert.deepEqual(m.Medicaid.areas[104].sites,{1:20});
  assert.equal(m.Medicaid.areas[104].total,635606);
  assert.equal(m.Commercial.areas[104].sites[1],40);
  assert.equal(m.All.areas[104].total,2196737);
  assert.throws(()=>core.aggregate(d,2024,records.concat(records[0])));
  assert.throws(()=>core.aggregate(d,2024,records.slice(1)));
  assert.throws(()=>core.aggregate(d,2024,Array(50000).fill(records[0])));
  records[0].n++;
  assert.throws(()=>core.aggregate(d,2024,records));
});
test('concentration bounds retain unobserved destinations in the total',()=>{
  assert.deepEqual(core.concentration({total:100,sites:{a:50,b:30}}),{lower:3400,upper:3800,coverage:.8});
  assert.deepEqual(core.concentration({total:100,sites:{a:50,b:50}}),{lower:5000,upper:5000,coverage:1});
  for(const area of [{total:100,sites:{}},{total:100,sites:{a:90}},{total:100,sites:{a:104}},{total:100,sites:{a:5}}])
    assert.equal(core.concentration(area),null);
});
test('only concurrent reportable gains in paired loss areas count; no transfer inference',()=>{
  const now={totals:{1:200,2:400,3:50},areas:{
    100:{total:200,sites:{1:80,2:90}},101:{total:300,sites:{1:50,2:100}},102:{total:200,sites:{1:30,3:40}}
  }};
  const then={totals:{1:200,2:400,3:50},areas:{
    100:{total:100,sites:{1:50,2:30}},101:{total:300,sites:{1:40,2:90}}
  }};
  const v=core.competition(now,then,'1'),p=v.peers.find(r=>r.id==='2');
  assert.equal(v.paired,2);assert.equal(v.coverage,.65);assert.equal(v.shortfall,20);
  assert.equal(p.overlap,.475);assert.equal(p.pairedLossAreas,1);assert.equal(p.gainAreas,1);assert.equal(p.gain,30);
  assert.equal(v.peers.find(r=>r.id==='3').pairedLossAreas,0);
  assert.equal(core.competition(now,null,'1').shortfall,null);
  assert.equal(core.competition(now,then,'3').coverage,null);
  assert.equal(core.competition(now,then,'absent').rows.length,0);
});
test('synthetic UI does not fetch on mount and verifies both years after explicit load',async()=>{
  const events={},calls=[];
  const wrapper={addEventListener(k,f){events[k]=f},querySelector(){return null}};
  const root={replaceChildren(v){this.child=v},contains(v){return this.child===v}};
  const context={AtlasMarketCore:core,document:{createElement(){return wrapper}},URLSearchParams,clearInterval,AbortSignal,
    async fetch(url,config){calls.push(url);assert.equal(config.credentials,'omit');return Response.json(fixture(url.includes(references[2024])?2024:2023))}};
  vm.runInNewContext(source('intelligence/markets.js'),context);
  const d=dataset();
  context.AtlasMarkets.mount(root,d,'1');
  assert.equal(calls.length,0);assert.match(wrapper.innerHTML,/Load 2023 \+ 2024/);
  const click=key=>events.click({target:{closest:()=>({dataset:{mc:key}})}});
  click('pair');await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls.length,2);assert.match(wrapper.innerHTML,/2 of 6 years verified/);
  assert.match(wrapper.innerHTML,/Origin · ZIP 104/);
  assert.match(wrapper.innerHTML,/Destination concentration/);
  assert.match(wrapper.innerHTML,/Example &lt;A&gt;/);
  click('year-2023');context.AtlasMarkets.mount(root,d,'1');
  assert.equal(calls.length,2);assert.match(wrapper.innerHTML,/Origin · ZIP 104 · 2023/);
  assert.doesNotMatch(wrapper.innerHTML,/undefined|NaN|Infinity/);
});
test('market links restore a validated selection without requesting any remote records',async()=>{
  const wrapper={addEventListener(k,f){this[k]=f},querySelector(){return null}};
  const root={replaceChildren(v){this.child=v},contains(v){return this.child===v}};
  const calls=[];
  const context={AtlasMarketCore:core,document:{createElement(){return wrapper}},URLSearchParams,clearInterval,AbortSignal,
    async fetch(url){calls.push(url);return Response.json(fixture(url.includes(references[2024])?2024:2023))}};
  vm.runInNewContext(source('intelligence/markets.js'),context);
  const d=dataset(),api=context.AtlasMarkets;
  const visit=query=>api.mount(root,d,'1',new URLSearchParams(query));
  visit('payer=evil&zip=%3Cimg%3E&year=2019&base=2024&metric=bogus&extent=0&rank=0');
  assert.deepEqual({...api.filters(d,'1')},{payer:'All',year:'2019',metric:'change',extent:'area',rank:'overlap'});
  const expected={payer:'Medicaid',year:'2024',base:'2023',metric:'share',extent:'state',rank:'gain',zip:'104'};
  visit(expected);
  assert.deepEqual({...api.filters(d,'1')},expected);
  assert.deepEqual({...api.filters(d,'2')},{});
  assert.match(wrapper.innerHTML,/check ZIP 104/);
  assert.equal(calls.length,0);
  wrapper.click({target:{closest:()=>({dataset:{mc:'pair'}})}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(wrapper.innerHTML,/Origin · ZIP 104 · 2024/);
  visit({...expected,zip:'999'});
  assert.match(wrapper.innerHTML,/ZIP 999 has no reportable result here\. Showing ZIP 104/);
  assert.equal(calls.length,2);
});
test('navigation during a pending query leaves the replacement panel untouched',async()=>{
  const nodes=[],pending=[];
  const context={AtlasMarketCore:core,URLSearchParams,AbortSignal,clearInterval,
    document:{createElement(){
      const element={addEventListener(k,f){this[k]=f},querySelector(){return null}};
      nodes.push(element);return element;
    }},
    async fetch(q){return new Promise(resolve=>pending.push(()=>resolve(Response.json(fixture(q.includes(references[2024])?2024:2023)))))}
  };
  const root={replaceChildren(v){this.child=v},contains(v){return this.child===v}};
  vm.runInNewContext(source('intelligence/markets.js'),context);
  const d=dataset();
  context.AtlasMarkets.mount(root,d,'1');
  nodes[0].click({target:{closest:()=>({dataset:{mc:'pair'}})}});
  const oldText=nodes[0].innerHTML;
  nodes[0].isConnected=false;
  root.replaceChildren('other panel');
  pending.forEach(release=>release());
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(nodes[0].innerHTML,oldText);
  assert.equal(root.child,'other panel');
  context.AtlasMarkets.mount(root,d,'1');
  assert.match(nodes[1].innerHTML,/2 of 6 years verified/);
  assert.match(nodes[1].innerHTML,/&lt;0\.01%/);
  assert.equal(pending.length,2);
});
