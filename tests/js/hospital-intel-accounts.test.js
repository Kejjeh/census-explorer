'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {mount,valid,peerRows,output,bridge,current}=require('../../intelligence/accounts');
const accounts=require('../../intelligence/accounts.json'), by=accounts.byCert, a=by['7000014H'];

test('all linked accounts render finite signed balances and adjusted output',()=>{
  for(const r of Object.values(by)){
    assert.ok(valid(r,r));
    assert.equal(output(r),r.discharges*(r.gross/r.ipGross));
    assert.doesNotMatch(bridge(r),/NaN|undefined|Infinity/);
    for(const key of ['net','result','expense','other','nonOperating','income','fringe','fundBalance']){
      assert.ok(!valid({...r,[key]:(r[key]||0)+1},r));
    }
  }
  assert.match(bridge(a),/−\$82,733,986/);
  assert.match(bridge(a),/\+\$100,063,683/);
  assert.equal(current({...a,currentLiabilities:-1}),null);
  assert.equal(current({...a,currentAssets:-1}),null);
});
test('peer eligibility uses inclusive scale boundaries and fiscal dates',()=>{
  const pool=[.499,.5,1,1,1,2,2.01].map(m=>({...a,discharges:a.discharges*m}));
  pool[2].start='2023-12-31';
  for(const [mode,count] of [['scale',5],['period',6],['all',7]]){
    const html=peerRows(a,pool,mode);
    assert.equal(html.split('<td>'+count+'</td></tr>').length,9);
    assert.doesNotMatch(html,/NaN|undefined|Infinity/);
  }
  assert.match(peerRows(a,pool.slice(0,4),'all'),/<td>—<\/td><td>—<\/td><td>4<\/td>/);
});
test('stale, unlinked or invalid records fail closed and names remain escaped',()=>{
  const data={sites:{1176:{certificate:'7000014H'}},icr:{2024:{...by}},accounts};
  const root={querySelector:()=>({addEventListener(){}})};
  data.icr[2024]['7000014H']={...a,name:'<img onerror="test"> & system'};
  mount(root,data,'1176');
  assert.match(root.innerHTML,/&lt;img/);
  // Every filing stays in the peer pool. Only one certificate has a site in this synthetic directory.
  assert.match(root.innerHTML,/127 reconciled filings out of 165 archived hospital filings\. 1 link to a current directory site/);
  assert.doesNotMatch(root.innerHTML,/<img|undefined|NaN|Infinity/);
  data.icr[2024]['7000014H'].expense++;
  mount(root,data,'1176');
  assert.match(root.innerHTML,/No reconciled filing/);
  mount(root,data,'unknown');
  assert.match(root.innerHTML,/No reconciled filing/);
});

if(process.env.ATLAS_BASE_RELEASE&&process.env.ATLAS_OVERLAY){
  test('all 218 sites join only verified release filings',async()=>{
    const fs=require('node:fs'),path=require('node:path');
    const old=global.fetch;
    try{
      global.fetch=async url=>{
        assert.match(url,/^\.\.\//);
        return new Response(fs.readFileSync(path.join(url==='../atlas.html'?
          process.env.ATLAS_OVERLAY:process.env.ATLAS_BASE_RELEASE,url.slice(3))));
      };
      require('../../intelligence/source');
      const data=await AtlasSource.open();
      data.accounts=accounts;
      const seen=new Set(),root={querySelector:()=>({addEventListener(){}})};
      assert.equal(Object.keys(data.sites).length,218);
      for(const [id,site] of Object.entries(data.sites)){
        mount(root,data,id);
        if(by[site.certificate]){
          assert.match(root.innerHTML,/127 reconciled filings out of 165 archived hospital filings\. 126 link to a current directory site/);
          seen.add(site.certificate);
        }else assert.match(root.innerHTML,/No reconciled filing/);
      }
      // 7002002H (Mount Sinai Beth Israel) covers no current site since the link review.
      assert.equal(seen.size,126);
    }finally{global.fetch=old}
  });
}
