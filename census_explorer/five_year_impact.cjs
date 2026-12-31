'use strict';
// Before-and-after table for the five-year growth timing fix. Offline; reads the old engine from Git.
// Usage: node census_explorer/five_year_impact.cjs > docs/platform/evidence/five_year_timing_impact.csv
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process'),Module=require('node:module');
const BEFORE='3d0b4c8b6b0722ed8aba7159f932cd7d9d3d8f20';
const root=path.join(__dirname,'..');
const src=execFileSync('git',['-C',root,'show',BEFORE+':census_explorer/five_year.js'],{encoding:'utf8'});
const old=new Module('five_year_before');old._compile(src,'five_year_before.js');
const OLD=old.exports,NEW=require('./five_year.js');
const html=fs.readFileSync(path.join(root,'intelligence/five-year.html'),'utf8');
const {rows}=JSON.parse(html.match(/id="pack">(.+?)<\/script>/s)[1]);
const scenarios={pressure:{pay:2,cost:4},recovery:{pay:4,cost:2}};
const out=rows.map(r=>{
 const row={code:r.code,certificate:r.certificate,filer:r.filer,report_end:r.end,growth_steps_2026:NEW.steps(r,2026),growth_steps_2030:NEW.steps(r,2030)};
 for(const [name,o] of Object.entries(scenarios)){
  const a=OLD.model(r,{...OLD.base,...o}),b=NEW.model(r,{...NEW.base,...o});
  row[name+'_2030_operating_before']=Math.round(a.years[4].operating);
  row[name+'_2030_operating_after']=Math.round(b.years[4].operating);
  row[name+'_5y_operating_gap_before']=Math.round(a.gap);
  row[name+'_5y_operating_gap_after']=Math.round(b.gap);
  row[name+'_5y_cash_injection_before']=a.ready?Math.round(a.bridge):null;
  row[name+'_5y_cash_injection_after']=b.ready?Math.round(b.bridge):null;
 }
 return row;
});
const cell=v=>v==null?'':typeof v==='string'?'"'+v.replaceAll('"','""')+'"':String(v);
process.stdout.write([Object.keys(out[0]).join(','),...out.map(x=>Object.values(x).map(cell).join(','))].join('\n')+'\n');
