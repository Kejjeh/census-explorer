const fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const [site,overlay]=process.argv.slice(2),dir=path.resolve('intelligence');
global.fetch=async url=>{
  assert.match(url,/^\.\.?\//);
  const name=url.split('?')[0];
  return new Response(fs.readFileSync(name==='../atlas.html'?path.join(overlay,'atlas.html'):name.startsWith('../')?path.join(site,name.slice(3)):path.join(dir,name.slice(2))));
};
require('../intelligence/source');
const pay=require('../intelligence/payers');
(async()=>{const d=await AtlasSource.open();await pay.load(d);
require('../intelligence/support');
const s=require('../intelligence/studio');
require('../intelligence/release');
for(const key of Object.keys(AtlasRelease.pins))await AtlasRelease.load(d,key);
require('../intelligence/funding');
const named=Object.keys(d.sites).filter(id=>AtlasFunding.rateView(d,id));
// 42 before the link review: PFI 15897 opened 2025-12-18 and no longer inherits Montefiore's schedule.
assert.equal(named.length,41);
assert.equal(d.sites['1324'].certificate,null);
assert.equal(d.sites['1324'].hfisCertificate,'7002002H');
assert.ok(AtlasLinks.note('1324').includes('7001041H'));
assert.ok(!named.includes('208')&&!named.includes('1186'));
assert.equal(Object.keys(d.directed.namedPFI).filter(k=>d.sites[d.directed.namedPFI[k]]?.certificate===k+'H').length,10);
const counties=Array.from(new Set(Object.values(d.sites).map(v=>v.county)));
let n=0,comparisons=0;
for(let year=2010;year<=2024;year++){
  for(const county of ['',...counties]){
    const rows=s.cohort(d,{year,county,sort:'margin',limit:'all'}).rows;
    const refs=Object.entries(d.icr[year]).filter(([cert,r])=>{
      const sites=Object.entries(d.sites).filter(([k,v])=>v.certificate===cert&&AtlasLinks.covers(k,year)).map(([,v])=>v);
      return sites.length&&(!county||sites.every(v=>v.county===county))&&r.net>0&&Number.isFinite(r.result)&&Math.abs(r.net-r.expense-r.result)<=1;
    });
    assert.deepEqual(rows.map(v=>v.cert).sort(),refs.map(v=>v[0]).sort());
    assert.equal(s.summary(rows).result,refs.length?refs.reduce((total,[,v])=>total+v.result,0):null);
    comparisons++;
    if(!county)n+=rows.length;
  }
}
// 1881 before the link review: 7002002H (Mount Sinai Beth Israel) covers no current site in any of 15 years.
assert.equal(n,1866);
const c=s.question('Lowest margins',counties,2024);
const rows=s.cohort(d,c).rows;
// Before the link review: n 127, net 101159603588, result -18230185576, loss and known 115. The difference is
// Mount Sinai Beth Israel's 2024 filing (7002002H), which no longer counts as a linked certificate.
assert.deepEqual(s.summary(rows),{n:126,net:100613471241,result:-17932851522,margin:-17932851522/100613471241,loss:114,known:114,reversal:69});
assert.equal(rows.filter(v=>v.commercial!==null).length,120);
assert.equal(rows.filter(v=>v.op<0).length,50);
assert.equal(rows.filter(v=>v.income<0).length,45);
assert.equal(rows.filter(v=>v.op<0&&v.commercial!==null).length,46);
d.commercialMode='core';
const narrow=s.cohort(d,c).rows;
assert.equal(narrow.filter(v=>v.commercial!==null).length,104);
assert.equal(narrow.filter(v=>v.op<0&&v.commercial!==null).length,37);
d.commercialMode='expanded';
assert.equal(rows.find(v=>v.cert==='7000014H').op,17329697/596425330);
assert.equal(rows.find(v=>v.cert==='7000014H').income,17329697);
assert.equal(d.counties['36005'].poverty_share[0],26.947);
assert.equal(d.counties['36005'].no_vehicle_share[0],60.583);
assert.equal(Object.values(d.accounts.byCert).filter(v=>v.cms?.gap===0).length,44);
console.log({comparisons,certificates:n,year2024:s.summary(rows)});
})();
