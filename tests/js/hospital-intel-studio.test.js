'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const s=require('../../intelligence/studio');
require('../../intelligence/release');
const ask=q=>s.question(q,['Bronx','Queens','New York'],2024);
const site=(certificate,county)=>({name:'A',certificate,county});
const row=(net,expense)=>({net,expense,result:net-expense,name:'=X,"Y"'});
const d={sites:{1:site('a','Bronx'),2:site('a','Bronx'),3:site('b','Queens'),4:site('b','Bronx'),5:site('c','Bronx')},
  icr:{2024:{a:row(100,120),b:row(900,450),c:row(0,0),d:row(100,0)}},payerMix:{a:[0,0],b:[null,null]}};
test('reviewed public packs have matching pins, LF byte convention and source membership',()=>{
  for(const [key,hash] of Object.entries(AtlasRelease.pins)){
    const b=fs.readFileSync(path.join(__dirname,'../../intelligence',key+'.json'),'utf8').replaceAll('\r\n','\n');
    assert.equal(crypto.createHash('sha256').update(b).digest('hex'),hash);
  }
  const a=require('../../intelligence/access.json');
  assert.equal(Object.keys(a.counties).length,62);
  assert.equal(a.product,'ACS 5-year');
  for(const [code,vals] of Object.entries(a.counties)){
    assert.match(code,/^36\d{3}$/);
    for(const [p,m] of [vals.poverty_share,vals.no_vehicle_share])assert.ok(p>=0&&p<=100&&m>0);
  }
});
test('reject corrupt content without caching any partial data',async()=>{
  const original=global.fetch,data={};
  try{
    global.fetch=async()=>new Response('{}');
    await assert.rejects(AtlasRelease.load(data,'funding'),/Source changed/);
    await assert.rejects(AtlasRelease.load(data,'constructor'),/Unknown/);
    assert.deepEqual(data,{});
  }finally{global.fetch=original}
});
test('one current certificate once, exclude geographic ambiguity, keep denominators explicit',()=>{
  const {rows,rejected}=s.cohort(d,ask('lowest margins'));
  assert.deepEqual(rows.map(r=>r.cert),['a','b']);
  assert.deepEqual(rejected,{ambiguous:0,invalid:1,unlinked:1,unavailable:0});
  assert.deepEqual(s.summary(rows),{net:1000,n:2,result:430,margin:.43,loss:1,known:0,reversal:0});
  assert.equal(s.cohort(d,ask('margins Bronx')).rejected.ambiguous,1);
  assert.equal(s.cohort(d,ask('margins'),['1','2']).rows.length,1);
  assert.equal(s.cohort(d,ask('margins'),[]).rows.length,0);
  assert.equal(s.summary([]).margin,null);
  assert.equal(rows[0].commercial,0);
  assert.equal(rows[1].commercial,null);
  assert.ok(s.csv(rows,2024).includes("\"'=X,\"\"Y\"\"\""));
});
test('question compiler validates geographies, aggregate wording, signs and measure windows',()=>{
  assert.equal(ask('Which hospitals had the lowest margins in Bronx in 2024?').county,'Bronx');
  assert.equal(ask('2021 commercial share').year,2021);
  assert.equal(ask('Lowest losses 2024').desc,true);
  assert.equal(ask('Largest losses 2024').desc,false);
  assert.equal(ask('highest negative margins').desc,true);
  assert.equal(ask('most negative margins').desc,false);
  assert.equal(ask('highest net income New York State').county,'');
  assert.equal(ask('commercial revenue share 2024').sort,'commercial');
  for(const bad of ['commercial revenue','highest margins Bronx and Queens','why are margins falling','who will close','net income 2025','lowest and highest revenue','2020 2021 expenses'])assert.throws(()=>ask(bad));
});
