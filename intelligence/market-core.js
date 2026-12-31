'use strict';
// Shared validation functions are copied verbatim from the Atlas for a code-only
// Pages release. hospital-intel-markets.test.js checks source parity on every run.
(function(){
const available=Number.isFinite;
function usingPayer(row, index) {
  if (!row) return null;
  return index < 0 ? row[0] : row[3][index] ? row[1][index] : null;
}
function originMatrix(rows,total,siteTotals) {
  const byArea={},seen=new Set(), counts={};
  let n=0;
  for(const r of rows) {
    const zip=/^\d{3}$/.test(r.zip_code)?r.zip_code:'Other';
    const id=/^\d+$/.test(r.permanent_facility_id)?String(Number(r.permanent_facility_id)):'unknown';
    const key=JSON.stringify([r.zip_code,r.permanent_facility_id]);
    const count=Number(r.n);
    if(!Number.isSafeInteger(count)||count<1||seen.has(key))throw Error('Invalid or duplicate origin count.');
    seen.add(key); n+=count;
    const z=byArea[zip]??={total:0,sites:{}};
    z.total+=count;
    z.sites[id]=(z.sites[id]||0)+count;
    counts[id]=(counts[id]||0)+count;
  }
  if(n!==total||!Object.keys(byArea).some(k=>k!=='Other')||
     Object.entries(siteTotals).some(([id,v])=>counts[id]!==v[0]))throw Error('The source has changed or is incomplete. Review the release before joining it.');
  const hiddenBySite={};
  for(const area of Object.values(byArea)) {
    const hidden=Object.keys(area.sites).filter(id=>area.sites[id]<11);
    for(const id of hidden){delete area.sites[id];hiddenBySite[id]=(hiddenBySite[id]||0)+1}
    if(hidden.length===1){
      const least=Object.keys(area.sites).sort((a,b)=>area.sites[a]-area.sites[b])[0];
      if(least){delete area.sites[least];hiddenBySite[least]=(hiddenBySite[least]||0)+1}
    }
  }
  // A known hospital total can also reveal a single withheld origin.
  for(const [id,nHidden] of Object.entries(hiddenBySite)){
    if(nHidden!==1)continue;
    const least=Object.values(byArea).filter(area=>area.sites[id]).sort((a,b)=>a.sites[id]-b.sites[id])[0];
    if(least)delete least.sites[id];
  }
  for(const [z,area] of Object.entries(byArea))if(area.total<11)delete byArea[z];
  return byArea;
}
// NYSDOH statewide record counts reconciled to each year's archived SPARCS PFI totals.
const originTotals={2019:2339462,2020:2052408,2021:2135260,2022:2103433,2023:2125754,2024:2196737};
// Sums of the pinned primary-payer releases. Order matches marketGroups below.
const payerTotals={
  2019:[660213,927530,592832],2020:[602013,798585,524040],2021:[656204,841481,538611],
  2022:[653010,843332,514122],2023:[648713,867570,506508],2024:[635606,929267,521992]
};
const marketGroups=['Medicaid','Medicare','Commercial'];
const marketPayerNames=new Map([
  ['Medicaid','Medicaid'],['Medicare','Medicare'],['Blue Cross/Blue Shield','Commercial'],
  ['Private Health Insurance','Commercial']
]);
function marketQuery(year,source,withPayer=false){
  if(!Object.hasOwn(originTotals,year))throw Error('Unreviewed origin year.');
  const key=Number(year)===2024?'zip_code':'zip_code_3_digits';
  const fields=key+',permanent_facility_id'+(withPayer?',payment_typology_1':'');
  return 'https://health.data.ny.gov/resource/'+source.split('/').pop()+'.json?'+new URLSearchParams({
    '$select':fields+',count(*) as n',
    '$group':fields,'$order':fields,'$limit':'50000'
  });
}

function marketLayers(rows,year,mix,groups){
  const bucket={All:new Map(),Medicaid:new Map(),Medicare:new Map(),Commercial:new Map()};
  const seen=new Set();
  for(const row of rows){
    const z=row.zip_code??row.zip_code_3_digits,p=row.permanent_facility_id,category=row.payment_typology_1;
    const key=JSON.stringify([z,p]),raw=JSON.stringify([z,p,category]),n=Number(row.n);
    if(!Number.isSafeInteger(n)||n<1||seen.has(raw))throw Error('Invalid or repeated payer group.');
    seen.add(raw);
    for(const name of ['All',marketPayerNames.get(category)]){
      if(!name)continue;
      const table=bucket[name];
      if(!table.has(key))table.set(key,{zip_code:z,permanent_facility_id:p,n:0});
      table.get(key).n+=n;
    }
  }
  const out={All:originMatrix([...bucket.All.values()],originTotals[year],mix)};
  for(const [i,name] of marketGroups.entries()){
    const index=groups.indexOf(name);
    if(index<0)throw Error('Missing payer group.');
    const refs={};
    for(const [id,r] of Object.entries(mix)){
      const n=usingPayer(r,index);
      if(available(n)&&n>=11)refs[id]=[n];
    }
    const layer=originMatrix([...bucket[name].values()],payerTotals[year][i],refs);
    for(const [z,area] of Object.entries(layer)){
      if(area.total<11||out.All[z].total-area.total<11){delete layer[z];continue}
      for(const id of Object.keys(area.sites)){
        const all=out.All[z]?.sites[id];
        if(!refs[id]||!available(all)||all-area.sites[id]<11)delete area.sites[id];
      }
    }
    out[name]=layer;
  }
  // Prevent isolation of a small remainder by subtracting several visible payer groups.
  for(const [z,area] of Object.entries(out.All)){
    const totals=marketGroups.filter(k=>out[k][z]);
    const missing=area.total-totals.reduce((n,k)=>n+out[k][z].total,0);
    if(missing>0&&missing<11&&totals.length){
      const k=totals.sort((a,b)=>out[a][z].total-out[b][z].total)[0];
      delete out[k][z];
    }
    for(const [id,n] of Object.entries(area.sites)){
      const shown=marketGroups.filter(k=>available(out[k][z]?.sites[id]));
      const remainder=n-shown.reduce((v,k)=>v+out[k][z].sites[id],0);
      if(remainder>0&&remainder<11&&shown.length){
        const least=shown.sort((a,b)=>out[a][z].sites[id]-out[b][z].sites[id])[0];
        delete out[least][z].sites[id];
      }
    }
  }
  return out;
}

// Hold the initial hospital share fixed. Round once and balance the residual to whole stays.
function marketShift(a,b){
  if(![a.n,b.n,a.total,b.total].every(n=>Number.isSafeInteger(n)&&n>=11)||a.n>a.total||b.n>b.total)return null;
  const expected=Math.round(b.total*a.n/a.total);
  return {expected,demand:expected-a.n,share:b.n-expected,change:b.n-a.n,
    pp:100*(b.n/b.total-a.n/a.total)};
}

// Extend the Atlas analysis without exposing raw NYSDOH responses.
const years=Object.keys(originTotals);
const groups=['All',...marketGroups];
const reviewed=['4ny4-j5zv','nxi5-zj9x','tg3i-cinn','5dtw-tffi','46xm-urtu','sf4k-39ay'];
function query(y,url){
  const i=years.indexOf(String(y));
  if(i<0||url!=='https://health.data.ny.gov/d/'+reviewed[i])throw Error('Unreviewed source.');
  return marketQuery(y,url,true);
}
function maskedMix(mix){
  const safe={};
  for(const [id,[total,counts,unused,flags]] of Object.entries(mix)){
    if(!Number.isSafeInteger(total)||total<11)continue;
    const hidden=counts.filter(v=>v>0&&v<11).length;
    const second=hidden===1?counts.indexOf(Math.min(...counts.filter(v=>v>=11))):-1;
    const shown=counts.map((n,i)=>flags[i]&&i!==second&&Number.isSafeInteger(n)&&n>=11);
    safe[id]=[total,counts.map((v,i)=>shown[i]?v:null),[],shown];
  }
  return safe;
}
function aggregate(data,y,rows){
  if(!Array.isArray(rows)||!rows.length||rows.length>=50000)throw Error('Incomplete response.');
  const mix=maskedMix(data.mix[y]);
  const layers=marketLayers(rows,y,mix,data.groups);
  const output={};
  for(const k of groups){
    const index=k==='All'?-1:data.groups.indexOf(k);
    const totals={};
    for(const id of Object.keys(data.sites)){
      const n=usingPayer(mix[id],index);
      if(n>=11)totals[id]=n;
    }
    const areas={};
    for(const [z,r] of Object.entries(layers[k])){
      if(!/^\d{3}$/.test(z))continue;
      const sites={};
      for(const [id,n] of Object.entries(r.sites)){
        if(!totals[id])continue;
        if(n<11||n>totals[id])throw Error('Invalid flow.');
        sites[id]=n;
      }
      areas[z]={total:r.total,sites};
    }
    // Dropping out-of-directory rows must not isolate a small residual.
    for(const r of Object.values(areas)){
      const rest=r.total-Object.values(r.sites).reduce((a,b)=>a+b,0);
      if(rest<0)throw Error('Invalid origin reconciliation.');
      if(rest>0&&rest<11){
        const least=Object.keys(r.sites).sort((a,b)=>r.sites[a]-r.sites[b])[0];
        delete r.sites[least];
      }
    }
    output[k]={areas,totals};
  }
  // A payer layer must never disclose a cell hidden in the final all-payer view.
  for(const k of marketGroups)for(const [z,r] of Object.entries(output[k].areas)){
    for(const id of Object.keys(r.sites))if(!output.All.areas[z]?.sites[id])delete r.sites[id];
  }
  return output;
}
function concentration(area){
  if(!area||!Number.isSafeInteger(area.total)||area.total<11)return null;
  const counts=Object.values(area.sites);
  if(!counts.length||counts.some(n=>!Number.isSafeInteger(n)||n<11))return null;
  const shown=counts.reduce((a,n)=>a+n,0);
  const rest=area.total-shown;
  if(rest<0||(rest>0&&rest<11))return null;
  const lower=counts.reduce((s,n)=>s+n*n,0);
  const ratio=v=>10000*v/(area.total**2);
  return {lower:ratio(lower),upper:ratio(lower+rest**2),coverage:shown/area.total};
}
function origins(now,then,id){
  if(!now?.totals[id])return [];
  return Object.entries(now.areas).flatMap(([zip,area])=>{
    const n=area.sites[id];
    if(!n)return [];
    const total=area.total,from=then?.areas[zip];
    const shift=marketShift({n:from?.sites[id],total:from?.total},{n,total});
    return [{zip,n,total,share:n/total,shift,siteShare:n/now.totals[id]}];
  }).sort((a,b)=>b.n-a.n||a.zip.localeCompare(b.zip));
}
function competition(now,then,id){
  const rows=origins(now,then,id),peers={};
  let paired=0,matched=0,shortfall=0;
  for(const r of rows){
    if(r.shift){
      paired++;matched+=r.n;
      shortfall+=Math.max(0,-r.shift.share);
    }
    for(const [other,n] of Object.entries(now.areas[r.zip].sites)){
      if(other===id||!now.totals[other])continue;
      const p=peers[other]??={id:other,common:0,overlap:0,pairedLossAreas:0,gainAreas:0,gain:0};
      p.common++;
      p.overlap+=Math.min(r.siteShare,n/now.totals[other]);
      if(!(r.shift?.pp<0))continue;
      const before=then.areas[r.zip];
      const shift=marketShift({n:before.sites[other],total:before.total},{n,total:r.total});
      if(!shift)continue;
      p.pairedLossAreas++;
      if(shift.pp>0){p.gainAreas++;p.gain+=shift.share}
    }
  }
  return {rows,paired,coverage:paired?matched/now.totals[id]:null,shortfall:paired?shortfall:null,
    peers:Object.values(peers).sort((a,b)=>b.overlap-a.overlap||a.id.localeCompare(b.id))};
}
const core={years,groups,query,aggregate,maskedMix,concentration,origins,competition,marketShift};
if(typeof module!=='undefined')module.exports=core;
else globalThis.AtlasMarketCore=core;
})();
