'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const p=require('../../intelligence/payers'),s=require('../../intelligence/scenarios');
const data={release:'test',icrSources:{2024:'https://health.data.ny.gov/'},sites:{'1':{certificate:'c',name:'A'}},icr:{2024:{c:{name:'A',net:100000000,result:10000000,expense:90000000}}},payerMix:{c:[700,950,4600,3200]}};
test('reconciled payer weights, unavailable shares, and scenario impact',()=>{
  const v=p.lookup(data,1);
  assert.equal(p.lookup({...data,payerMix:{c:[3000,3200,4600,3200]}},1),null);
  assert.equal(p.lookup(data,2),null);
  assert.equal(p.weights([null,950,4600,3200],'core'),null);
  assert.equal(p.weights(v,'expanded').commercialWeight,9.5);
  assert.equal(s.finance(data.icr[2024].c,{...p.weights(v,'core'),commercial:5}).commercialImpact,350000);
  const root={querySelector(){return this},addEventListener(){},innerHTML:''};
  s.mount(root,data,'1');
  assert.match(s.assumptions('1'),/NY ICR 2024 proxy/);
  assert.match(s.assumptions('1'),/Commercial revenue share 7%/);
  assert.match(p.profile(data,1),/9.50%/);
});
test('exact facility rates only, duplicates collapse, ambiguous rows excluded',()=>{
  const row=['a','b','Commercial','MS-DRG','470','procedure','inpatient','','facility','123','',''];
  assert.equal(p.dollar([row,row],'MS-DRG','470'),123);
  for(const [i,v] of [[6,'outpatient'],[7,'26'],[8,'professional'],[9,''],[10,'25'],[11,'formula']])
    assert.equal(p.dollar([row.with(i,v)],'MS-DRG','470'),null);
  assert.equal(p.dollar([row,row.with(9,'124')],'MS-DRG','470'),null);
  assert.match(p.grid([{amount:100,pfi:'1',name:'<test>'},{amount:200,pfi:'2',name:'B'}],'1'),/\$150.00/);
});
test('reviewed payer package verifies all cells and fails closed on a changed byte',async()=>{
  const fs=require('node:fs');
  const raw=fs.readFileSync(require.resolve('../../intelligence/NY-hospital-payers.json'),'utf8').replace(/\r\n/g,'\n');
  const d={release:'hospitals-20261212T234725+0000'};
  const original=global.fetch;
  try{
    global.fetch=async()=>new Response(raw);
    await p.load(d);
    assert.equal(Object.values(d.payerMix).filter(v=>v[0]!==null).length,105);
    assert.equal(Object.values(d.payerMix).filter(v=>v[0]===null).length,16);
    const values=Object.values(d.payerRates.sites).flat(2);
    assert.equal(values.length,660);
    assert.ok(values.every(n=>Number.isInteger(n)&&n>0));
    global.fetch=async()=>new Response(raw+' ');
    const bad={release:d.release};
    await p.load(bad);
    assert.equal(bad.payerMix,undefined);assert.equal(bad.payerRates,undefined);
  }finally{global.fetch=original}
});
