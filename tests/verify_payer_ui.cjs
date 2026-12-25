'use strict';
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const [site,overlay]=process.argv.slice(2),dir=path.resolve(__dirname,'../intelligence');
global.fetch=async url=>{
  assert.match(url,/^\.\.?\//);
  const name=url.split('?')[0];
  return new Response(fs.readFileSync(name==='../atlas.html'?path.join(overlay,'atlas.html'):name.startsWith('../')?path.join(site,name.slice(3)):path.join(dir,name.slice(2))));
};
require('../intelligence/source');
const p=require('../intelligence/payers'),s=require('../intelligence/scenarios');
(async()=>{
  const data=await AtlasSource.open();
  await p.load(data);
  assert.equal(Object.keys(data.payerMix).length,121);
  assert.equal(Object.keys(data.payerRates.sites).length,11);
  const seen=new Set(),core=new Set();
  for(const [id,{certificate:c}] of Object.entries(data.sites)){
    const v=p.lookup(data,id);
    if(!v)continue;
    seen.add(c);
    for(const mode of ['core','expanded']){
      const w=p.weights(v,mode);
      if(!w)continue;
      if(mode==='core')core.add(c);
      const f=data.icr[2024][c],r=s.finance(f,{...w,commercial:5});
      assert.ok(Math.abs(r.commercialImpact-Math.round(f.net*w.commercialWeight*.0005))<=1);
    }
  }
  // 121 and 105 before the link review: 7002002H (Mount Sinai Beth Israel) covers no current site.
  assert.deepEqual([seen.size,core.size],[120,104]);
  const sbh=data.icr[2024][data.sites['1176'].certificate];
  const base=p.lookup(data,'1176');
  assert.equal(s.finance(sbh,{...p.weights(base,'core'),commercial:5}).commercialImpact,647752);
  assert.equal(s.finance(sbh,{...p.weights(base,'expanded'),commercial:5}).commercialImpact,905860);
  assert.equal(s.finance(sbh,{...p.weights(base,'core'),volume:-4,medicaid:5,medicare:-2,wages:6,funding:-10}).balance,-115502240);
  const checks=require('../config/ny_rate_checks.json');
  for(const id of Object.keys(data.payerRates.sites)){
    assert.equal(data.sites[id].certificate,checks[id].certificate);
    assert.ok(data.sites[id]);
    assert.equal(data.payerRates.sites[id].flat().filter(x=>Number.isSafeInteger(x)&&x>0).length,60);
  }
  for(const group of ['prices','prices_southampton','prices_eastern']){
    const refs=data.lab.tables[group];
    const key=Object.keys(refs).find(k=>k.endsWith(' | Cigna | Commercial'));
    const rows=await AtlasSource.rateFile(refs[key]);
    assert.equal(p.dollar(rows,'MS-DRG','470'),4471);
    assert.equal(p.dollar(rows,'CPT','70551'),2328);
  }
  console.log('All four shares, scenario effects and comparison groups checked.');
})();