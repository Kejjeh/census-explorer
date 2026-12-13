'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const markets=require('../../intelligence/markets');
const core=require('../../intelligence/market-core');
const scenarios=require('../../intelligence/scenarios');
const access=require('../../intelligence/access.json');
const source=fs.readFileSync(require.resolve('../../intelligence/markets'),'utf8');
const county=(name,f)=>({name,shape:{type:'Polygon',coordinates:[[[-74,40],[-74,41],[-73,41],[-74,40]]]},
  total_population:[5000,0],foreign_born_share:[7.4,null],...access.counties[f]});
function dataset(){
  return {release:'test',period:'2019-2023 ACS',vulnerabilitySource:access.sources,
    sites:{1:{name:'A',point:[40.8,-73.92],fips:'36005'},2:{name:'B <test>',point:[40.73,-73.98],fips:'36061',beds:40},
      3:{name:'C',point:[40.79,-73.92],fips:'36005',beds:25}},
    counties:{36005:county('Bronx','36005'),36061:county('New York','36061')},
    mix:Object.fromEntries(core.years.map(y=>[y,{1:[100,[100],[],[true]],2:[300,[300],[],[true]],3:[500,[500],[],[true]]}])),
    groups:['Medicaid'],lab:{anchors:{104:[40.86,-73.91],100:[40.74,-73.97]}},sparcsSources:{}};
}
test('peer lead requires two reportable shares with the same full denominator',()=>{
  const gap=(sites,total=200)=>markets.comparison({sites,total},'1','2');
  assert.deepEqual(gap({1:50,2:70}),{focus:.25,other:.35,gap:-10});
  assert.equal(gap({1:11,2:11}).gap,0);
  assert.deepEqual(gap({1:21,2:10}),{focus:.105,other:null,gap:null});
  assert.deepEqual(gap({2:31},0),{focus:null,other:null,gap:null});
  assert.equal(markets.comparison(undefined,'1','2').gap,null);
  assert.equal(markets.comparison({sites:{1:22},total:50},'1','1').gap,null);
});
test('diversion reconciles by receiving FIPS, retains unmet demand and rejects invalid joins',()=>{
  const d=dataset(),plan=scenarios.closure(d,'1',{growth:5});
  const f=markets.countyFlows(d,plan);
  assert.equal(f.counties['36005'].assigned,25);
  assert.equal(f.counties['36061'].assigned,15);
  assert.equal(plan.unallocated,60);
  assert.equal(f.distant,0);
  const distant={...plan,destinations:plan.destinations.map(s=>({...s,distance:s.id==='2'?10.001:10}))};
  assert.equal(markets.countyFlows(d,distant).distant,15);
  assert.throws(()=>markets.countyFlows(d,{...plan,unallocated:0}),/reconcile/);
  assert.throws(()=>markets.countyFlows(d,{...plan,capacity:0}),/reconcile/);
  assert.throws(()=>markets.countyFlows(d,{...plan,destinations:[...plan.destinations,plan.destinations[0]]}),/county/);
  delete d.sites[2].fips;
  assert.throws(()=>markets.countyFlows(d,plan),/county/);
});
test('access indicators cover exactly 62 counties, require matched vintage and source, preserve missing uncertainty',()=>{
  const d=dataset(),f='36005';
  assert.equal(access.period,'2019-2023');assert.equal(access.product,'ACS 5-year');assert.equal(access.confidence,90);
  assert.equal(access.geography,'2023 US county');
  assert.equal(Object.keys(access.counties).length,62);
  for(const [key,c] of Object.entries(access.counties)){
    assert.match(key,/^36\d{3}$/);
    for(const k of ['no_vehicle_share','poverty_share']){
      const [x,m]=c[k];
      assert.ok(x>=0&&x<=100&&Number.isFinite(m)&&m>=0);
      assert.deepEqual(markets.measure({...d,counties:access.counties},key,k),{x,moe:m});
    }
  }
  assert.deepEqual(markets.measure(d,f,'no_vehicle_share'),{x:60.583,moe:.564});
  assert.deepEqual(markets.measure(d,f,'foreign_born_share'),{x:7.4,moe:null});
  assert.equal(markets.measure({...d,vulnerabilitySource:{}},f,'no_vehicle_share'),null);
  assert.equal(markets.measure({...d,period:'2018-2022 ACS'},f,'poverty_share'),null);
  d.counties[f].poverty_share=[101,.5];
  assert.equal(markets.measure(d,f,'poverty_share'),null);
});
function harness(){
  // Mount already masked layers in a browser-like fragment. No NYSDOH requests.
  const d=dataset(),calls=[];
  const layers={
    2023:{totals:{1:100,2:300},areas:{100:{total:300,sites:{1:70,2:90}},104:{total:250,sites:{2:60}}}},
    2024:{totals:{1:100,2:300,3:500},areas:{104:{total:200,sites:{1:80,2:30,3:40}},100:{total:240,sites:{1:20,3:40}}}}
  };
  const root={replaceChildren(a,b){this.page=a;this.counties=b},contains(v){return v===this.page}};
  let tick;
  const context={AtlasMarketCore:{...core,query:y=>y,aggregate:(d,y)=>({All:layers[y]})},AtlasScenarios:scenarios,
    document:{createElement(){return {addEventListener(k,f){this[k]=f},querySelector(){return null}}}},
    URLSearchParams,AbortSignal,fetch:async y=>{calls.push(y);return Response.json({})},
    setInterval(cb){tick=cb;return 1},clearInterval(){}};
  vm.runInNewContext(source,context);
  const api=context.AtlasMarkets;
  const visit=q=>api.mount(root,d,'1',new URLSearchParams(q));
  const click=(k,node=root.page)=>node.click({target:{closest:()=>({dataset:{mc:k}})}});
  const change=(mc,value,node=root.page)=>node.change({target:{dataset:{mc},value}});
  return {root,d,calls,api,visit,click,change,tick:()=>tick()};
}
test('verified playback keeps the selected ZIP and peer across missing cells and restores them from links',async()=>{
  const {root,d,calls,api,visit,click,change,tick}=harness();
  visit('year=2024&base=2023&peer=2&zip=104&metric=gap');
  assert.equal(calls.length,0);click('pair');await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls.length,2);assert.match(root.page.innerHTML,/Lead \+25.00 pp/);
  assert.match(root.page.innerHTML,/B &lt;test&gt;/);
  change('peer','3');assert.match(root.page.innerHTML,/Lead \+20.00 pp/);
  click('play');assert.match(root.page.innerHTML,/No reportable focus-site share for this ZIP/);
  const q=api.filters(d,'1');assert.equal(q.peer,'3');assert.equal(q.zip,'104');assert.equal(q.year,'2023');
  tick();assert.match(root.page.innerHTML,/mcMoving/);
  visit(q);assert.match(root.page.innerHTML,/No reportable focus-site share for this ZIP/);
  assert.equal(calls.length,2);
});
test('county layer is available without ZIP data and rejects hostile state in URLs',()=>{
  const {root,d,calls,api,visit,click,change}=harness();
  visit('peer=1&county=__proto__&overlay=%3Cimg%3E');
  assert.equal(api.filters(d,'1').peer,undefined);
  const panel=root.counties;
  assert.match(panel.innerHTML,/Bronx County/);assert.match(panel.innerHTML,/B08201/);
  assert.match(panel.innerHTML,/B17001/);assert.match(panel.innerHTML,/60.6% ± 0.6 pp/);
  assert.doesNotMatch(panel.innerHTML,/undefined|NaN|Infinity|<img/);
  change('overlay','poverty_share',panel);click('county-36061',panel);click('zoom',panel);
  assert.match(panel.innerHTML,/New York County/);assert.match(panel.innerHTML,/Show state/);
  const q=api.filters(d,'1');
  assert.equal(q.county,'36061');assert.equal(q.overlay,'poverty_share');assert.equal(q.diversion,undefined);
  assert.equal(calls.length,0);
});
// Explicit local release check. Normal CI exercises the browser fixtures above.
if(process.argv[2]==='--verify-release')test('pinned Atlas county and diversion release audit',()=>{
  const path=require('node:path'),crypto=require('node:crypto');
  require('../../intelligence/source');
  const [site,overlay=site]=process.argv.slice(3);
  const digest=v=>crypto.createHash('sha256').update(v).digest('hex');
  const raw=fs.readFileSync(path.join(overlay,'atlas.html'),'utf8').match(/id="records">(.+?)<\/script>/s)[1];
  assert.equal(digest(raw),global.AtlasSource.seedHash);
  const d=JSON.parse(raw);
  function part(k){
    const {file,sha256}=d.parts[k];
    const bytes=fs.readFileSync(path.join(site,file));
    assert.equal(digest(bytes),sha256);
    return JSON.parse(bytes);
  }
  d.mix=global.AtlasSource.mask(part('mix'));
  d.vulnerabilitySource=access.sources;
  const seen=new Set();
  for(const {id,geometry} of part('map').features){
    assert.ok(!seen.has(id)&&d.counties[id]&&access.counties[id]);
    seen.add(id);Object.assign(d.counties[id],access.counties[id],{shape:geometry});
    for(const k of ['total_population','bachelors_plus_share_all','foreign_born_share','no_vehicle_share','poverty_share']){
      assert.ok(Number.isFinite(markets.measure(d,id,k)?.moe));
    }
  }
  assert.equal(seen.size,62);assert.equal(Object.keys(d.counties).length,62);
  let valid=0,excluded=0;
  for(const [id,s] of Object.entries(d.sites)){
    assert.ok(seen.has(s.fips));
    if(!s.point||!d.mix[2024][id]){excluded++;continue}
    const p=scenarios.closure(d,id),f=markets.countyFlows(d,p);
    const counties=Object.values(f.counties);
    assert.equal(counties.reduce((sum,c)=>sum+c.assigned,0)+p.unallocated,p.demand);
    assert.equal(counties.reduce((sum,c)=>sum+c.capacity,0),p.capacity);
    assert.equal(f.distant,p.destinations.filter(x=>x.distance>10).reduce((sum,x)=>sum+x.added,0));
    valid++;
    if(id==='1176')assert.deepEqual([p.demand,p.unallocated,f.counties['36005'].assigned,f.distant],[14411,0,7349,1421]);
  }
  assert.deepEqual([valid,excluded],[198,20]);
});
