/* Test the Pages loader with the existing export and the seven-file overlay. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { hydrateAtlas } = require('../web/atlas-pages.js');
const { changes,usingPayer } = require('../web/atlas.js');
const [root, patch] = process.argv.slice(2);
const read = file => fs.readFileSync([patch,root].map(d=>path.join(d,file)).find(f=>fs.existsSync(f)));
const hash = b=>crypto.createHash('sha256').update(b).digest('hex');

async function check() {
  const index=JSON.parse(read('data/digests.json'));
  for(const [k,v] of Object.entries(index.files)) assert.equal(hash(read(k)),v,k);
  const page=read('atlas.html').toString();
  const seed=JSON.parse(page.match(/id="records">(.+?)<\/script>/s)[1]);
  assert.ok(!seed.mix && !seed.icr);
  assert.ok(Object.values(seed.sites).every(s=>!s.diagnoses&&!s.stay&&!s.infections));
  assert.equal((read('hospitals/index.html').toString().match(/atlas\.html#profile\//g)||[]).length,218);
  const data=await hydrateAtlas(seed,({file,sha256})=>{
    const raw=read(file);
    assert.equal(hash(raw),sha256);
    return JSON.parse(raw);
  });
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
