'use strict';
// Rebuild the comparison from the exact page inputs and the browser engine.
const fs=require('node:fs'),path=require('node:path'),f=require('./five_year.js');
const html=fs.readFileSync(path.join(__dirname,'../intelligence/five-year.html'),'utf8');
const {rows}=JSON.parse(html.match(/id="pack">(.+?)<\/script>/s)[1]);
const scenarios={flat:{},pressure:{pay:2,cost:4},recovery:{pay:4,cost:2},withdrawal:{cut:100}};
const out=rows.map(r=>{
 const row={code:r.code,certificate:r.certificate,filer:r.filer,report_end:r.end,
  directory:r.link,watchlist:r.flags.length>0,signals:r.flags.join(' | '),
  operating:r.operating,verified_targeted_grants:r.target};
 for(const [name,options] of Object.entries(scenarios)){
  const p=f.model(r,{...f.base,...options});
  row[name+'_2030_operating']=Math.round(p.years[4].operating);
  row[name+'_5y_operating_gap']=Math.round(p.gap);
  row[name+'_5y_cash_injection']=p.ready?Math.round(p.bridge):null;
 }
 // The original flat-2025-bridge method, kept for comparison. Flat and withdrawal cases do not depend on timing.
 for(const name of ['pressure','recovery']){
  const p=f.model(r,{...f.base,...scenarios[name],timing:'bridge'});
  row[name+'_bridge_2030_operating']=Math.round(p.years[4].operating);
  row[name+'_bridge_5y_operating_gap']=Math.round(p.gap);
  row[name+'_bridge_5y_cash_injection']=p.ready?Math.round(p.bridge):null;
 }
 return row;
});
const cell=v=>v==null?'':typeof v==='string'?'"'+v.replaceAll('"','""')+'"':String(v);
const lines=[Object.keys(out[0]).join(','),...out.map(x=>Object.values(x).map(cell).join(','))];
process.stdout.write(lines.join('\n')+'\n');
