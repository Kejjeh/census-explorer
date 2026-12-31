'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const bm=require('../../intelligence/benchmarks');
const contracts=require('../../intelligence/contracts.json');
const benchmarks=require('../../intelligence/benchmarks.json');
const sites=Object.fromEntries(contracts.sites.map(k=>[k,{name:k,certificate:'7000014H'}]));
const data={contracts,benchmarks,release:benchmarks.release,sites,lab:{links:{}},icrSources:{}};

test('verified inpatient prices preserve every earlier dollar, reference and code',()=>{
  assert.equal(contracts.release,benchmarks.release);
  let n=0,linked=0;
  const codes=new Set();
  for(const [site,services] of Object.entries(contracts.inpatient)){
    for(const code of Object.keys(services)){
      assert.match(code,/^\d{3}$/);
      codes.add(code);
      const [ref,plans]=bm.rates(data,site,code);
      const count=Object.keys(plans).length;
      n+=count;
      if(ref)linked+=count;
    }
    for(const [code,prior] of Object.entries(benchmarks.contracts[site])){
      assert.deepEqual(bm.rates(data,site,code),prior);
    }
  }
  assert.deepEqual([n,linked,codes.size],[8110,3711,772]);
  const bad=structuredClone(data);
  bad.contracts.inpatient['245']['470'].push(0,999);
  assert.equal(bm.rates(bad,'245','470'),undefined);
  bad.contracts.release='different';
  assert.deepEqual(bm.rates(bad,'245','470'),benchmarks.contracts['245']['470']);
});

test('assumed cost is bounded to cents and contributes no automatic margin estimate',()=>{
  for(const v of ['','1e3','-10','0.009','5.123','1000000000'])assert.equal(bm.assumption(v),null);
  assert.equal(bm.assumption('0'),0);
  assert.equal(bm.assumption('999999999.99'),99999999999);
  const render=x=>bm.contractPanel(data,'245','470',x);
  assert.match(render('40000'),/\$5,321\.00/);
  assert.match(render('45321.01'),/-\$0\.01/);
  assert.match(render('45321'),/1 of 1/);
  assert.match(render(''),/Enter a variable cost/);
  assert.doesNotMatch(bm.contractPanel(data,'891','470','100'),/×/);
});

test('all outpatient basket indices agree with a direct product of exact-service ratios',()=>{
  const c=contracts;
  assert.deepEqual(c.sites,['245','889','891']);
  assert.equal(c.outpatient.length,372);
  assert.equal(new Set(c.outpatient.map(r=>r[0])).size,89);
  for(const pair of new Set(c.outpatient.map(r=>r[2]+'-'+r[3]))){
    const group=c.outpatient.filter(r=>r[2]+'-'+r[3]===pair);
    const metrics=bm.opIndex(c,pair);
    assert.equal(metrics.length,3);
    metrics.forEach(({site,n,score},i)=>{
      const factor=group.reduce((p,r)=>p*(r[4+i]/r.slice(4).sort((a,b)=>a-b)[1]),1);
      assert.equal(site,c.sites[i]);
      assert.equal(n,group.length);
      assert.ok(Math.abs(score-100*Math.pow(factor,1/n))<1e-9);
    });
    const [code,rc]=group[0];
    assert.match(bm.opPanel(data,'245',pair,code+':'+rc),/Basket index/);
    assert.deepEqual(bm.opIndex({...c,outpatient:group.concat([group[0]])},pair),[]);
  }
  const bad=structuredClone(c);
  bad.outpatient[0][5]=null;
  assert.deepEqual(bm.opIndex(bad,'3-1'),[]);
});

test('charge-dollar definitions are visible together and selected independently',()=>{
  assert.deepEqual(Object.keys(contracts.broad).sort(),Object.keys(benchmarks.realization).sort());
  assert.equal(Object.values(contracts.broad).filter(Number.isInteger).length,118);
  assert.match(bm.profile(data,'245'),/Broad commercial proxy · Selected/);
  assert.match(bm.profile({...data,commercialMode:'core'},'245'),/Narrow commercial · Selected/);
  assert.match(bm.profile(data,'245'),/30\.00¢/);
  assert.doesNotMatch(bm.profile({...data,contracts:{release:'different'}},'245'),/30\.00¢/);
});
