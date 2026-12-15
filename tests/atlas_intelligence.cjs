'use strict';
// Never fetch a remote file. Only relabel the offline release paths used by the app.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const [site,overlay,report]=process.argv.slice(2);
if(!site||!overlay)throw Error('Supply the reviewed site root and directory containing the deployed atlas.html');
let requests=0,corrupt=false;
global.fetch=async url=>{
  assert.match(url,/^\.\.\/(?:atlas\.html|data\/(?:geography|hospitals)\/[\w./-]+\.json)$/);
  assert.equal(url.slice(3).includes('..'),false);
  const name=url.slice(3);
  const b=fs.readFileSync(path.join(name==='atlas.html'?overlay:site,name));
  requests++;
  if(corrupt&&name.endsWith('.json'))b[0]^=1;
  return new Response(b);
};
require('../intelligence/source.js');
const engine=require('../intelligence/metrics.js');
const {fixture}=require('../intelligence/app.js');
const brief=require('../intelligence/brief.js');
const scenarios=require('../intelligence/scenarios.js');
assert.equal(requests,0);
const valid=(html,key)=>{
  assert.ok(html.length>100,key);
  assert.doesNotMatch(html,/NaN|undefined|Infinity|\[object Object\]/,key);
};
async function verify(){
  const s=global.AtlasSource,d=await s.open(),ids=Object.keys(d.sites);
  assert.equal(requests,17);
  assert.equal(ids.length,218);
  assert.equal(Object.keys(d.icr).length,15);
  assert.equal(Object.values(d.icr).reduce((sum,rows)=>sum+Object.keys(rows).length,0),2721);
  assert.equal(d.icr[2024]['7000014H'].result,-82733986);
  await s.geometry(d);assert.equal(Object.keys(d.counties).length,62);
  const m=engine.analyze(d);
  const checkMask=block=>{
    for(const year of Object.values(block))for(const [n,a,,ok] of Object.values(year)){
      assert.ok(n>=11);
      a.forEach((v,i)=>assert.ok((v===null&&!ok[i])||v===0||v>=11));
      const rem=n-a.reduce((t,x)=>t+(x??0),0);
      assert.ok(rem===0||rem>=11,'small residual '+rem);
    }
  };
  checkMask(d.mix);
  for(const id of ids){
    for(const k of ['overview','finance','outlook'])valid(fixture(d,m,id,k),k+id);
    valid(brief.markup(brief.snapshot(d,id,m)),id);
  }
  for(const name of ['methods','signals'])valid(fixture(d,m,'1176',name),name);
  const services=await s.services(d);assert.equal(services.length,43);
  for(const ref of services){
    const a=await s.service(ref);checkMask(a);
    for(const id of ['1176','1169','37'])valid(fixture(d,m,id,'services',a,ref),ref.label+id);
  }
  assert.equal(m.risk.n,1001);
  assert.equal(Object.keys(m.forecasts).length,166);
  assert.ok(m.performance.every(t=>t.coverage[1]<.8));
  assert.equal(m.alerts.filter(a=>a.flag&&a.year===2024).length,23);
  assert.equal(d.mix[2024]['1176'][0],14411);
  assert.equal(typeof scenarios.closure,'function');
  corrupt=true;
  await assert.rejects(s.open(),/source release has changed/);
  if(report)fs.writeFileSync(report,JSON.stringify({risk:m.risk,performance:m.performance,forecasts:m.forecasts,
    flags:m.alerts.filter(a=>a.flag).map(a=>[a.id,a.kind,a.year])}),{flag:'wx'});
  console.log('218 site profiles, filing scopes, outlooks and briefs, 43 service histories, masks, signals, missing reports and tamper rejection verified.');
}
verify().catch(e=>{console.error(e);process.exitCode=1});
