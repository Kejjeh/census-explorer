/* Test the Pages loader and model lab with the existing export and additive overlay. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { hydrateAtlas,openAtlas } = require('../web/atlas-pages.js');
const { changes,usingPayer } = require('../web/atlas.js');
const [root, patch] = process.argv.slice(2);
const read = file => fs.readFileSync([patch,root].map(d=>path.join(d,file)).find(f=>fs.existsSync(f)));
const hash = b=>crypto.createHash('sha256').update(b).digest('hex');

async function check() {
  const index=JSON.parse(read('data/digests.json'));
  for(const [k,v] of Object.entries(index.files)) assert.equal(hash(read(k)),v,k);
  const page=read('atlas.html').toString();
  const seed=JSON.parse(page.match(/id="records">(.+?)<\/script>/s)[1]);
  seed.hfis=JSON.parse(page.match(/id="hfis">(.+?)<\/script>/s)[1]);
  seed.parts.hfis=seed.hfis.certification;
  assert.ok(page.includes('models/#site='));
  for(const name of ['index.html','engine.js','style.css','app.js'])
    assert.ok(index.files['models/'+name]);
  assert.ok(read('models/app.js').toString().includes(seed.parts.mix.sha256));
  assert.ok(!seed.mix && !seed.icr);
  assert.ok(Object.values(seed.sites).every(s=>!s.diagnoses&&!s.stay&&!s.infections));
  assert.equal((read('hospitals/index.html').toString().match(/atlas\.html#profile\//g)||[]).length,218);
  const checked=({file,sha256})=>{
    const raw=read(file);
    assert.equal(hash(raw),sha256);
    return JSON.parse(raw);
  };
  const data=await hydrateAtlas(structuredClone(seed),checked);
  // Render each cold route both ways. Use local source, never scripts from a remote page.
  const code=['intelligence/links','web/atlas-analysis','web/atlas-markets','web/atlas-exports','web/atlas'].map(k=>fs.readFileSync(require.resolve('../'+k+'.js'),'utf8')).join('\n');
  const view=(state,hash)=>{
    const ctx={URLSearchParams,TextEncoder,Blob,console};
    require('node:vm').runInNewContext(code,ctx);
    const els={};
    const el=id=>els[id]??={addEventListener(){},focus(){},innerHTML:''};
    Object.assign(ctx,{location:{protocol:'https:',hash},document:{getElementById:el,querySelectorAll:()=>[],addEventListener(){}},
      window:{scrollTo(){},addEventListener(){}},localStorage:{getItem:()=>null}});
    ctx.startAtlas(state);
    assert.ok(el('main').innerHTML.includes('<h1>'),hash);
    return el('main').innerHTML;
  };
  for(const route of ['explore','profile/1176','markets/1176','map/1176','compare/1176','data','systems/1176',
        'timeline/1176','funding/1176','reports/1176','prices/1176','workforce/1176','costs/1176','ed/1176',
        'explore?from=2019&to=2021&county=Bronx&payer=Medicaid']){
    const calls=[],hash='#'+route;
    const once=await openAtlas(structuredClone(seed),part=>{calls.push(part.file);return checked(part)},hash);
    assert.equal(view(once,hash)===view(data,hash),true,'Page differs from full load on '+route);
    if(route==='explore'||route.startsWith('markets')){
      assert.equal(calls.length,route==='explore'?3:2);
      await Promise.all([once.ensure('export'),once.ensure('profile'),once.ensure('markets')]);
      assert.equal(new Set(calls).size,22);assert.equal(calls.length,22);
      for(const k of ['counties','mix','icr','sites'])assert.deepEqual(once[k],data[k],k);
    }
  }
  let mapReads=0;
  const retry=await openAtlas(structuredClone(seed),part=>{
    if(part.file===seed.parts.map.file&&++mapReads===1)throw Error('Interrupted map');
    return checked(part);
  },'#explore');
  await assert.rejects(retry.ensure('markets'),/Interrupted map/);
  assert.equal(retry.ensure('explore'),null);
  await Promise.all([retry.ensure('markets'),retry.ensure('map')]);
  assert.equal(mapReads,2);
  assert.equal(retry.ensure('markets'),null);
  console.log('All 14 routes and a filtered view match the original full load. Export, retry and overlapping navigation verified.');
  const ids=Object.keys(data.sites);
  const patients=changes(ids.filter(x=>data.sites[x].county==='Bronx'),data.mix,'2023','2024',2);
  assert.equal(patients.length,10);
  assert.equal(patients.reduce((a,b)=>a+b.delta,0),-1447);
  for(const period of Object.values(data.mix)) for(const r of Object.values(period)){
    assert.ok(r[0]>=11);
    for(let i=0;i<r[1].length;i++)assert.ok(!usingPayer(r,i)||usingPayer(r,i)>=11);
  }
  assert.equal(data.sites['1176'].stay[0],3);
  assert.equal(data.icr['2024']['7000014H'].result,-82733986);
  assert.ok(Object.values(data.counties).every(c=>c.shape));
  assert.ok(data.sites['1176'].diagnoses.length>0 && data.sites['1176'].infections.length>0);
  assert.equal(Object.keys(data.icr).length,15);
  console.log('Verified',Object.keys(index.files).length,'digests,',Object.keys(data.parts).length,'linked tables,',ids.length,'profiles, 15 ICR years, suppression, Bronx paired counts.');
}
check().catch(err=>{console.error(err);process.exitCode=1});
