'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const mix=require('../../intelligence/mix');
const quality=require('../../intelligence/quality.json');
const {payerMix,release}=require('../../intelligence/NY-hospital-payers.json');
const d={quality,payerMix,release,sites:{1176:{certificate:'7000014H'}},icr:{2024:{}}};
test('payer sensitivity never silently imputes a missing narrow share',()=>{
  const r=quality.history['7000014H'].at(-1);
  assert.equal(mix.adjusted(r,0),261);
  assert.equal(mix.adjusted(r,100),365);
  assert.equal(mix.adjusted(r,50),313);
  for(const x of [101,-1,null,NaN])assert.equal(mix.adjusted(r,x),null);
  assert.equal(mix.adjusted(quality.history['7000002H'].at(-1),50),null);
  assert.match(mix.flags(d,'7000002H').join(' '),/Narrow share unavailable/);
  assert.match(mix.flags(d,'7002053H').join(' '),/Definitions differ/);
  assert.match(mix.flags(d,'7000014H',2022).join(' '),/transition/);
  assert.match(mix.flags(d,'0301001H').join(' '),/unavailable/);
});
test('every linked certificate renders both choices with explicit coverage and column counts',()=>{
  const els={},root={querySelector(k){return els[k]??={}}};
  for(const cert of Object.keys(quality.history)){
    const sites={x:{certificate:cert}};
    for(const mode of ['core','expanded']){
      mix.mount(root,{...d,sites,commercialMode:mode},'x');
      assert.doesNotMatch(root.innerHTML,/NaN|Infinity|undefined/);
      assert.match(root.innerHTML,mode==='core'?/Narrow commercial/:/Broad commercial proxy/);
    }
    const rows=mix.csv(d,cert).split('\r\n');
    assert.equal(rows.length,quality.history[cert].length+1);
    assert.ok(rows.every(line=>line.split(',').length===8));
  }
  mix.mount(root,d,'1176');
  els['#mix-weight'].value='50';
  els['#mix-weight'].oninput();
  assert.equal(els['#mix-share'].textContent,'3.13%');
  mix.mount(root,{...d,sites:{x:{}}},'x');
  assert.match(root.innerHTML,/no history/);
  assert.throws(()=>mix.mount(root,{...d,payerMix:{'7000014H':[999]}},'1176'),/Inconsistent/);
});
test('payer history leaves out years when the site filed separately',()=>{
  const els={},root={querySelector(k){return els[k]??={}}};
  // PFI 1306 (Brooklyn Methodist) joined the NewYork-Presbyterian certificate. Its 2010–22 filings were its own.
  const data={...d,sites:{1306:{certificate:'7002054H'},885:{certificate:null},1176:{certificate:'7000014H'}}};
  assert.deepEqual(mix.covered(data,'1306').map(r=>r[0]),[2023,2024]);
  assert.equal(mix.csv(data,'7002054H',mix.covered(data,'1306')).split('\r\n').length,3);
  mix.mount(root,data,'1306');
  assert.match(root.innerHTML,/Show all 2 filings and flags/);
  assert.match(root.innerHTML,/id="mix-withheld">Financial filings for 2010–2022 are withheld/);
  assert.doesNotMatch(root.innerHTML,/<td>2022<\/td>/);
  mix.mount(root,data,'885');
  assert.match(root.innerHTML,/Payer mix unavailable/);
  assert.match(root.innerHTML,/id="mix-withheld">/);
  mix.mount(root,data,'1176');
  assert.match(root.innerHTML,/Show all 15 filings and flags/);
  assert.doesNotMatch(root.innerHTML,/mix-withheld/);
});
