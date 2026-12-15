'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const V=require('../../web/hospital-visuals.js');
test('distribution preserves zero, negative amounts and reported percentages; excludes suppressed or ambiguous rows',()=>{
  const data=[[0],['-2'],['$10,000.00'],['2.5%'],['Not Available'],[''],[null],[30,'duplicate']];
  const s=V.summary(data,0,r=>r.length===1);
  assert.equal(s.min,-2);assert.equal(s.max,10000);assert.equal(s.count,4);assert.equal(s.bins.reduce((a,b)=>a+b,0),4);
  assert.deepEqual(V.summary([[0],[0]],0,()=>true).bins,[2]);assert.deepEqual(V.summary([],0,()=>true).bins,[]);
});
test('each category contains distinct datasets and organization-level data cannot map to campus points',()=>{
  const keys=Object.values(V.groups).flat();
  assert.equal(new Set(keys).size,keys.length);assert.equal(keys.length,33);
  for(const k of ['payer','cms_outcomes','hcahps','spending','finance','owners','affiliations'])assert.equal(V.siteScopes.has(k),false);
  for(const k of ['safety','infection','readmissions','beds'])assert.equal(V.siteScopes.has(k),true);
});
test('signed axis represents both directions and handles only negatives, zero and single positives',()=>{
  const both=V.signedScale([-30,10]);assert.equal(both.zero,75);
  assert.deepEqual(both.bar(-30),{left:0,width:75});assert.deepEqual(both.bar(10),{left:75,width:25});
  assert.equal(V.signedScale([-2,-1]).zero,100);assert.equal(V.signedScale([0]).bar(0).width,0);
});
test('unit formatting follows the source column and keeps signs on dollars',()=>{
  assert.equal(V.formatStat('finance',6,-1234567),'-$1,234,567');assert.equal(V.number('($1,235.50)'),-1235.5);
  assert.equal(V.number('-$500'),-500);assert.equal(V.formatStat('costs',6,12),'12');
  assert.equal(V.formatStat('prices_eastern',9,14.48),'$14.48');assert.equal(V.formatStat('payer',3,24.175,{9:'%'}),'24.18%');
  assert.equal(V.formatStat('infection',15,2,{9:'per 100 procedures'}),'2');
});
test('audited payer mix reconciles one service and preserves omitted, unidentified and disputed cells',()=>{
  const row=(payer,count,total=20)=>['0000001H','A','Service · Discharges · '+payer,null,total,count,'','',count===null?'Source omitted payer cell':'Published payer cell','%','','','','Verified filing'];
  const rows=[row('Medicare',7),row('HMO/Medicare',3),row('Medicaid',5),row('HMO/PSHP Other',5),row('Self Insured',null)];
  assert.deepEqual(V.payerParts(rows[0][2]),['Service · Discharges','Medicare']);
  const out=V.payerMix(rows,'payer');assert.equal(out.denominator,20);assert.equal(out.blank,1);
  assert.equal(out.groups.find(g=>g.name==='Medicare').count,10);
  assert.equal(out.groups.find(g=>g.name==='Other').count,5);
  assert.equal(out.groups.find(g=>g.name==='Commercial').known,0);
  for(const bad of [[...rows,rows[0]],rows.slice(0,2),[...rows,row('Other',0,50)]])assert.ok(V.payerMix(bad,'payer').error);
  const disputed=rows.map(r=>r.slice());disputed[0][13]='Disputed filing';assert.ok(V.payerMix(disputed,'payer').error);
});
test('facility primary payer counts include unspecified discharges without inferring an insurer',()=>{
  const rows=[['1','Hospital','Blue Cross/Blue Shield',2],['1','Hospital','Private Health Insurance',3],['1','Hospital','',5]];
  const mix=V.payerMix(rows,'sparcs');assert.equal(mix.denominator,10);assert.deepEqual(mix.groups.map(g=>g.count),[5,5]);
  assert.ok(V.payerMix([...rows,['2','Hospital','Medicaid',1]],'sparcs').error);
});
