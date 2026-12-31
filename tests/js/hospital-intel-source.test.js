'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
require('../../intelligence/source.js');
const {mask,filings}=global.AtlasSource;
test('standalone assets are local, cache-versioned and parse as browser scripts',()=>{
  const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),vm=require('node:vm');
  const root=path.resolve(__dirname,'../../intelligence');
  const read=p=>fs.readFileSync(path.join(root,p),'utf8').replace(/\r\n/g,'\n');
  const html=read('index.html');
  const refs=Array.from(html.matchAll(/<(?:script|link)\b[^>]*?(?:src|href)="([^"]+)"/g),m=>m[1]);
  const files=fs.readdirSync(root).filter(p=>/\.(?:css|js)$/.test(p));
  assert.equal(refs.length,files.length);
  assert.ok(files.length>=12);
  for(const file of files){
    const code=read(file),v=crypto.createHash('sha256').update(code).digest('hex').slice(0,10);
    assert.ok(refs.includes(file+'?v='+v),file+' needs a matching SHA-256 prefix in index.html');
    if(file.endsWith('.js'))new vm.Script(code,{filename:file});
  }
});
test('a slow map retains its deep link and cannot share a partial selection',async()=>{
  const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
  const el={},writes=[],tabs=[],events={};
  const loc={hash:'#markets?site=1176&year=2024&payer=Medicaid&zip=104'};
  const node=k=>el[k]??={addEventListener(){},querySelectorAll(){return []}};
  const context={URLSearchParams,location:loc,
    window:{addEventListener(k,f){events[k]=f},scrollTo(){}},
    document:{getElementById:node,addEventListener(){}},
    history:{replaceState(a,b,url){writes.push(url)}},
    navigator:{clipboard:{async writeText(){}}},
    AtlasMetrics:{analyze:()=>({})},
    AtlasSource:{open:async()=>({sites:{1176:{name:'Example'}}}),
      geometry:()=>new Promise(done=>tabs.push(done))},
    AtlasMarkets:{mount:(root,data,id,q)=>{context.chosen=Object.fromEntries(q)},
      filters:()=>context.chosen}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../intelligence/app.js'),'utf8'),context);
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  await tick();
  assert.equal(el.share.disabled,true);
  await el.share.onclick();assert.equal(writes.length,0);
  loc.hash='#markets?site=1176&year=2024&payer=Medicare&zip=100';
  events.hashchange();
  tabs[0]();await tick();assert.equal(el.share.disabled,true);
  const expected=loc.hash;
  loc.hash='#panel';
  tabs[1]();await tick();assert.equal(el.share.disabled,false);
  await el.share.onclick();assert.deepEqual(writes,[expected]);
});
test('mask single and multiple small payer groups and respect source status',()=>{
  const make=a=>[a.reduce((s,x)=>s+x,0),a,[],a.map(()=>true)];
  const year={a:make([40,2,5,12,50]),b:make([1,2,0,0,0]),c:make([31,0,0,5,41]),d:make([45,25,0,0,0])};
  year.d[3][1]=false;mask({2024:year});
  assert.deepEqual(year.a[1],[40,null,null,null,50]);
  assert.equal(year.b,undefined);assert.deepEqual(year.c[1],[null,0,0,null,41]);
  assert.equal(year.d[1][1],null);
});
test('verified filings retain blanks and exclude duplicate certificate years',()=>{
  const r=['0001','Sample','input',null,'','2',0,' ','1','Verified filing'];
  assert.equal(filings([r],0)['0001'].net,null);
  assert.equal(filings([r],0)['0001'].result,0);
  assert.deepEqual(filings([r,r],2),{});
  assert.throws(()=>filings([r,r],0),/mismatch/);
});
