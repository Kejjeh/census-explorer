// Offline integration check. Supply the pinned public release directory.
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const engine=require('../models/engine');
const read=f=>fs.readFileSync(path.join(__dirname,'../models',f),'utf8');
for(const file of ['app.js','style.css']){
  const buf=Buffer.from(read(file).replace(/\r\n/g,'\n'));
  const version=crypto.createHash('sha1').update('blob '+buf.length+'\0').update(buf).digest('hex').slice(0,8);
  assert.ok(read('index.html').includes(file+'?v='+version),'Update the asset version for '+file);
}
const sha='f9b74292adbfd028b33fcb0597aa821b29fbcf66d62b3d556f8315f051b2fc96';
const raw=fs.readFileSync(path.join(process.argv[2],'data/hospitals/compare/mix-sparcs-'+sha.slice(0,16)+'.json'));
assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),sha);
const mix=JSON.parse(raw);
const els={};
for(const [,id] of read('index.html').matchAll(/id="(\w+)"/g))els[id]={addEventListener(){},value:'',innerHTML:''};
const ctx={URLSearchParams,document:{getElementById:id=>els[id],querySelectorAll:()=>[]},history:{replaceState(){}},location:{hash:''}};
vm.createContext(ctx);
vm.runInContext(read('app.js'),ctx);
assert.equal(vm.runInContext('pairedRange([3,3,3,3]).join(",")',ctx),'3,3');
assert.equal(vm.runInContext('pairedRange([-1,1]).join(",")',ctx),'-1,1');
for(const task of ['All','Medicaid','Medicare','Commercial']){
  const result=engine.run(mix,task);
  assert.equal(result.folds.length,6);
  const f=result.folds.at(-1);
  assert.equal(f.year,2024);
  const k=['All','Medicaid','Medicare','Commercial'].indexOf(task);
  assert.equal(f.rows.length,[161,154,159,154][k]);
  const col=[-1,2,3,0][k],count=r=>k?r[1][col]:r[0];
  const diffs=f.rows.map(({id})=>count(mix[2024][id])-count(mix[2023][id]));
  assert.equal(f.scores.baseline.mae,diffs.reduce((s,v)=>s+Math.abs(v),0)/diffs.length);
  for(const fold of result.folds){
    assert.equal(fold.peers.length,fold.eligible);
    assert.equal(new Set(fold.peers.map(p=>p.group)).size,4);
    for(const key of engine.methods){
      const s=fold.scores[key];
      assert.ok(Number.isFinite(s.mae)&&s.brier>=0&&s.brier<=1);
      assert.ok(fold.rows.every(r=>r.volume[key]>=0&&r.risk[key]>=0&&r.risk[key]<=1));
    }
  }
  ctx.fitted=result;
  vm.runInContext(`source={sites:{}};result=fitted;for(const v of views)for(const yr of years){
    year=yr;view=v;render();if(/NaN|Infinity|undefined/.test($('results').innerHTML))throw Error(v+yr);
  }`,ctx);
  console.log(task,'2024',f.rows.length,'scored, baseline MAE',f.scores.baseline.mae.toFixed(2),
    'peers',[0,1,2,3].map(i=>f.peers.filter(p=>p.group===i).length),'validation picks',result.selection);
}
