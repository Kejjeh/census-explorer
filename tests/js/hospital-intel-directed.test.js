'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
require('../../intelligence/funding');
const {quote,rateView}=globalThis.AtlasFunding;
const pack=require('../../intelligence/directed.json');
test('qualifying units, effective years and unverified observations stay separate',()=>{
 const sbh=(year,i,n)=>quote(pack,'7000014H','1176',year,i,n);
 assert.deepEqual([0,1,2,3,4].map(i=>sbh(2024,i,1).price),[337,1687,422,12624,2160]);
 assert.deepEqual([0,1,2].map(i=>sbh(2025,i,1).price),[354,2658,444]);
 assert.equal(sbh(2025,3,1),null);
 assert.equal(sbh(2026,0,1),null);
 assert.equal(sbh(2025,2,10).product,4440);
 for(const v of [NaN,-1,1.25,Number.MAX_SAFE_INTEGER])assert.equal(sbh(2024,1,v).product,null);
 assert.equal(quote(pack,'7003001H','1628',2024,4,1),null);
 assert.equal(Object.keys(pack.schedule).length,19);
 assert.deepEqual(Object.keys(pack.schedule).sort(),Object.keys(pack.safety25).sort());
});
test('protect shared certificate, unmatched provider, leading zero and billing scope',()=>{
 const acr=id=>quote(pack,'7000002H',id,2025,1,1);
 assert.equal(acr('1165').price,6706);
 assert.equal(acr('1186'),null);
 assert.equal(quote(pack,'0602001H','102',2024,0,1).price,225);
 assert.equal(quote(pack,'602001H','102',2024,0,1),null);
 const d={directed:pack,sites:{208:{certificate:'1401014H'},1186:{certificate:'7000002H'}}};
 assert.equal(rateView(d,'208'),'');
 assert.equal(rateView(d,'1186'),'');
});
