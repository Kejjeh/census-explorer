'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const prices=require('../intelligence/benchmarks');
const payers=require('../intelligence/payers');
const benchmarks=require('../intelligence/benchmarks.json');
const {payerRates,release}=require('../intelligence/NY-hospital-payers.json');
const sites=Object.fromEntries(Object.keys(payerRates.sites).map(s=>[s,{name:s}]));
Object.assign(sites,{'245':{name:'Hospital A',county:'Suffolk',ccn:'330393'},'889':{name:'Hospital B',county:'Suffolk',ccn:'330393'},
  '891':{name:'Hospital C',county:'Suffolk',ccn:'330393'},'1176':{name:'SBH',county:'Bronx',ccn:'330399',certificate:'7000014H'}});
const data={benchmarks,payerRates,release,sites,lab:{links:{}},icrSources:{}};
test('coverage, tied ranks, and incompatible regional scope',()=>{
  assert.equal(prices.distribution([1,2,3,4],2).percentile,null);
  assert.equal(prices.distribution([1,2,2,2,4],2).percentile,50);
  assert.equal(prices.distribution([1,2,3,4,5],7).percentile,null);
  assert.equal(prices.regions(sites).get('330393'),'Long Island');
  assert.equal(prices.regions({...sites,more:{ccn:'330393',county:'Bronx'}}).get('330393'),'');
  const out=prices.claims(data,'1176','871',1,false);
  assert.match(out,/122 reporting providers/);
  assert.match(out,/\$38,420.02/);
  assert.match(prices.claims(data,'1176','470',1,false),/No comparable record/);
  assert.match(prices.profile(data,'1176'),/29.49¢/);
  assert.match(prices.claims(data,'245','470',2,true),/1 reporting providers/);
});
test('published basket, geographic peers, unavailable cells and product weighting',()=>{
  for(let plan=-1;plan<6;plan++){
    const rows=prices.basket(payerRates,plan);
    assert.equal(rows.length,11);
    assert.equal(rows[0].n,plan===-1?60:10);
    for(const {pfi,score} of rows){
      const ratios=[];
      payerRates.sites[pfi].forEach((x,i)=>x.forEach((value,j)=>{
        if(plan===-1||plan===j){
          const sorted=Object.values(payerRates.sites).map(row=>row[i][j]).sort((a,b)=>a-b);
          ratios.push(value/sorted[5]);
        }
      }));
      const check=100*Math.pow(ratios.reduce((x,y)=>x*y,1),1/ratios.length);
      assert.ok(Math.abs(check-score)<1e-10);
    }
  }
  const bad=structuredClone(payerRates);
  bad.sites['1165'][2][3]=null;
  assert.deepEqual(prices.basket(bad,-1),[]);
  assert.match(prices.nycPanel(data,'1176',-1),/outside/);
});
test('ratios, legacy per diem and ambiguous units',()=>{
  assert.match(prices.contractPanel(data,'245','470'),/1\.80×/);
  assert.doesNotMatch(prices.contractPanel(data,'891','470'),/×/);
  const items=[{name:'Example',amount:4471,pfi:'245'}];
  assert.match(payers.campusGrid(items,'245','Cigna','MS-DRG','470'),/per day of care/);
  assert.match(payers.campusGrid(items,'245','Cigna','CPT','70551'),/per unit/);
  assert.doesNotMatch(payers.campusGrid(items,'245','Other','MS-DRG','470'),/median/);
});
test('a release mismatch cannot render peer values',()=>{
  const root={};
  prices.mount(root,{...data,release:'other'},'245');
  assert.match(root.innerHTML,/unavailable/);
});
