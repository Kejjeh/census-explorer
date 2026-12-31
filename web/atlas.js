'use strict';
const available = Number.isFinite;
const sum = a => a.reduce((t, x) => t + x, 0);
const pct = (a,b) => available(a) && b > 0 ? a/b*100 : null;
const ratio = (a,b) => available(a) && b > 0 ? a/b : null;
const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = (n, places=0) => available(n) ? n.toLocaleString('en-US',{minimumFractionDigits:places,maximumFractionDigits:places}) : '—';
const money = n => !available(n) ? '—' : (n < 0 ? '−' : '')+'$'+fmt(Math.abs(n));
const short = n => !available(n) ? '—' : Math.abs(n)<1e6 ? money(n) : (n<0?'−':'')+'$'+fmt(Math.abs(n)/1e6,1)+'M';
const percent = n => available(n) ? fmt(n,1)+'%' : '—';
const sign = (n,fn=fmt) => (n>0?'+':'')+fn(n);
const diff = (n,fn=fmt) => `<b class="${n<0?'down':'up'}">${sign(n,fn)}</b>`;
function usingPayer(row, index) {
  if (!row) return null;
  return index < 0 ? row[0] : row[3][index] ? row[1][index] : null;
}
function changes(ids,mix,a,b,index) {
  return ids.map(id => {
    const before=usingPayer(mix[a]?.[id],index), after=usingPayer(mix[b]?.[id],index);
    if(!available(before)||!available(after)) return null;
    return {id,before,after,delta:after-before,all:mix[b][id][0]-mix[a][id][0]};
  }).filter(Boolean).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta)||a.id.localeCompare(b.id));
}
function benchmark(v,values) {
  const sorted = values.filter(available).sort((a,b)=>a-b), n=sorted.length, i=Math.floor(n/2);
  const median=n ? (n%2 ? sorted[i] : (sorted[i-1]+sorted[i])/2) : null;
  if(!available(v)||!n) return {n,median,rank:null,percentile:null};
  return {n,median,rank:1+sorted.filter(x=>x>v).length,
    percentile:100*(sorted.filter(x=>x<v).length+.5*sorted.filter(x=>x===v).length)/n};
}
function miles(a,b) {
  const rad=Math.PI/180;
  const h=Math.sin((b[0]-a[0])*rad/2)**2+Math.cos(a[0]*rad)*Math.cos(b[0]*rad)*Math.sin((b[1]-a[1])*rad/2)**2;
  return 7917.6*Math.asin(Math.sqrt(Math.min(h,1)));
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
function spreadsheet(sheets){
  return '<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">'+
    Object.entries(sheets).map(([name,rows])=>`<Worksheet ss:Name="${esc(name)}"><Table>`+rows.map(row=>'<Row>'+row.map(v=>
      v==null?'<Cell/>':`<Cell><Data ss:Type="${available(v)?'Number':'String'}">${esc(v)}</Data></Cell>`).join('')+'</Row>').join('')+'</Table></Worksheet>').join('')+'</Workbook>';
}
if(typeof module!=='undefined')module.exports={benchmark,changes,pct,miles,originMatrix,spreadsheet,usingPayer};
if(typeof document!=='undefined'){
  const seed=JSON.parse(document.getElementById('records').textContent);
  seed.hfis=JSON.parse(document.getElementById('hfis').textContent);
  if(!seed.parts) startAtlas(seed);
  else openAtlas(seed,readPublishedPart,location.hash).then(startAtlas).catch(()=>{
    document.getElementById('main').innerHTML='<h1>We couldn’t verify every source file.</h1><p class="lead">The site may be updating. Refresh this page or use the hospital directory.</p><a href="hospitals/">Hospital directory</a>';
  });
}
function startAtlas(D){
AtlasLinks.apply(D);
const $=id=>document.getElementById(id);
const S=D.sites, ids=Object.keys(S), years=Object.keys(D.mix);
// The state files can be newer than the embedded records. Use what the state publishes now.
for(const [x,r] of Object.entries(D.hfis?.sites||{}))Object.assign(S[x],r.changed);
D.dates={...D.dates,...D.hfis?.dates};
// HFIS publishes 01/01/1901 where it has no opening date.
for(const x of ids)if(S[x].opened==='1901-01-01')S[x].opened=null;
const tabs={explore:'Explore',profile:'Hospitals',markets:'Patient markets',compare:'Compare',ed:'Emergency care',funding:'Funding',map:'Maps',systems:'Health systems',timeline:'Timeline',workforce:'Workforce',costs:'Case costs',prices:'Prices',reports:'Reports',data:'Data library'};
const legacy=path=>location.protocol==='file:'?'https://kejjeh.github.io/census-explorer/'+path:path;
document.querySelectorAll('.legacy').forEach(a=>a.href=legacy(a.getAttribute('href')));
const stored=k=>{try{return [...new Set(JSON.parse(localStorage.getItem('nyha-'+k)||'[]'))].filter(i=>ids.includes(i))}catch{return []}};
let watch=stored('watch'),tray=stored('tray'),tab='explore',id='1176',county='all',year='2024',prior='2023',payer=-1,order='abs',
  metric='volume',peer='similar',owner='any',system='',layer='population',area='',radius=15,timer;
if(!S[id])id=ids[0];
const save=(k,v)=>{try{localStorage.setItem('nyha-'+k,JSON.stringify(v))}catch{notify('Storage blocked. Changes will last for this session.')}};
const notify=m=>{clearTimeout(timer);$('notice').textContent=m;timer=setTimeout(()=>$('notice').textContent='',4000)};
const note=t=>`<p class="note">${t}</p>`;
const info=t=>`<div class="info">${t}</div>`;
const head=(k,t,s)=>`<div class="eyebrow">${k}</div><h1>${t}</h1><p class="lead">${s}</p>`;
const button=(key,label,css='')=>`<button class="${css}" data-do="${esc(key)}">${esc(label)}</button>`;
const link=(x,view='profile')=>`<a href="#${view}/${x}">${esc(S[x].name)}</a>`;
const tile=(k,v,h='')=>`<div class="tile"><div class="label">${k}</div><strong>${v}</strong><small>${h}</small></div>`;
const stats=(...a)=>`<div class="stats">${a.join('')}</div>`;
const select=(key,label,options,val)=>`<label>${label}<select id="${key}">${options.map(o=>{
 const [k,v]=Array.isArray(o)?o:[o,o];return `<option value="${esc(k)}" ${String(val)===String(k)?'selected':''}>${esc(v)}</option>`;
}).join('')}</select></label>`;
const controls=(...items)=>`<div class="controls">${items.join('')}</div>`;
const table=(cols,rows,empty='No matching published records.')=>rows.length?
 `<div class="scroll" tabindex="0" role="region" aria-label="${esc(cols[0])} table"><table><thead><tr>${cols.map(c=>`<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(v=>`<td>${v??'—'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:note(empty);
const facts=rows=>`<dl class="facts">${rows.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
const panel=(h,content)=>`<section><h2>${h}</h2>${content}</section>`;
const both=(a,b,cls='equal')=>`<div class="${cls}">${a}${b}</div>`;
const bars=rows=>`<div class="bars">${rows.map(([name,n,label])=>`<div><div class="row">${name}<b>${label}</b></div><div class="rail"><i style="width:${Math.max(0,Math.min(100,n||0))}%"></i></div></div>`).join('')}</div>`;
const choices=[...new Set(ids.map(x=>S[x].county))].sort();
const pickCounty=()=>select('county','Hospital county',[['all','New York State'],...choices],county);
const scope=()=>ids.filter(x=>county==='all'||S[x].county===county);
const pickSite=()=>select('hospital','Focus hospital',ids.map(i=>[i,S[i].name+' · '+i]).sort((a,b)=>a[1].localeCompare(b[1])),id);
const pickYear=()=>select('prior','Start year',years.filter(y=>y<year),prior)+select('year','End year',years.slice(1),year);
const toggles=x=>`<div class="actions">${button('tray:'+x,tray.includes(x)?'Remove from comparison':'+ Compare') }${button('watch:'+x,watch.includes(x)?'Unsave':'Save hospital','primary')}<a class="btn" href="#reports/${x}">Brief</a></div>`;
const scopeCount=(field,k)=>k?ids.filter(x=>S[x][field]===k).length:0;
const cms=x=>{const a=D.reports[S[x].ccn];return a?.length===1?a[0]:{}};
// The current certificate alone does not show which hospital a filing covered. See intelligence/links.js.
const filing=(x,y)=>AtlasLinks.covers(x,y)&&D.icr[y]?.[S[x].certificate]||{};
const certificate=x=>S[x].hfisCertificate||S[x].certificate;
const filingScope=(x,y)=>S[x].certificate||AtlasLinks.withheld(x).length?AtlasLinks.describe(x,S[x].certificate,y,D):'no certificate linked';
const withheldNote=x=>AtlasLinks.withheld(x).length?info(esc(AtlasLinks.note(x))):'';
const mShare=(x,y)=>pct(usingPayer(D.mix[y]?.[x],D.groups.indexOf('Medicaid')),D.mix[y]?.[x]?.[0]);
const trend=(label,series,fn=fmt,period='Year')=>{
 const valid=series.map(r=>r[1]).filter(available);
 if(!valid.length)return note('No reported trend for this selection.');
 const lo=Math.min(...valid,0),hi=Math.max(...valid,0),span=(hi-lo)||1;
 const X=i=>98+i*478/Math.max(1,series.length-1),Y=v=>24+153*(hi-v)/span;
 let points='',prev=null;
 series.forEach(([y,v],i)=>{
   const x=X(i);
   if(i===0||i===series.length-1||i%Math.max(4,Math.ceil(series.length/5))===0&&series.length-i>Math.max(2,series.length/8))points+=`<text x="${x}" y="203" text-anchor="middle">${esc(period==='Date'?y.slice(5):y)}</text>`;
   if(available(v)){
     if(prev)points+=`<path d="M${prev} L${x} ${Y(v)}" stroke="#08796c" stroke-width="3"/>`;
     points+=`<circle cx="${x}" cy="${Y(v)}" r="4" fill="#006a62"><title>${y} · ${fn(v)}</title></circle>`;prev=x+' '+Y(v);
   }else prev=null;
 });
 return `<svg xmlns="http://www.w3.org/2000/svg" class="chart" viewBox="0 0 610 215" role="img" aria-label="${esc(label)}"><title>${esc(label)}</title>${[...new Set([lo,hi,0,(hi+lo)/2])].map(v=>`<path d="M94 ${Y(v)}H584" stroke="#d6e1e1"/><text x="86" y="${Y(v)+4}" text-anchor="end">${fn(v)}</text>`).join('')}${points}</svg>`+
 `<details><summary>${period==='Date'?'Daily':'Annual'} figures</summary>${table([period,label],series.map(([y,v])=>[y,fn(v)]))}</details>`;
};
function qualityChanges(list){
 const unique=new Map();
 for(const x of list){
   const k=S[x].ccn;
   if(!k||unique.has(k))continue;
   const windows=D.hybrid[k]||[];
   const pair=['2023','2024'].map(y=>windows.find(r=>r[1]===y+'-07-01'&&r[2]===(+y+1)+'-06-30'));
   if(pair.every(r=>available(r?.[3])))unique.set(k,[x,pair[0][3],pair[1][3]]);
 }
 const ranked=[...unique.values()].sort((a,b)=>Math.abs(b[2]-b[1])-Math.abs(a[2]-a[1]));
 return panel('Hospital-wide readmission changes',note('CMS Hybrid HWR · July–June measurement years. '+ranked.length+' linked Medicare providers report both periods. Each provider appears once, including any shared campuses. The eight largest changes are shown in percentage points. No significance test is implied.')+
 table(['Representative site','CCN','2023–24','2024–25','Change'],ranked.slice(0,8).map(([x,a,b])=>[link(x),esc(S[x].ccn),percent(a),percent(b),diff(b-a,n=>fmt(n,1)+' pp')])));
}
function explore(){
 const list=scope(),c=changes(list,D.mix,prior,year,payer),group=D.groups[payer]||'All inpatient';
 const before=sum(c.map(r=>r.before)), after=sum(c.map(r=>r.after)),delta=after-before;
 const seq=years.map(y=>[y,c.length&&c.every(r=>available(usingPayer(D.mix[y][r.id],payer)))?sum(c.map(r=>usingPayer(D.mix[y][r.id],payer))):null]);
 const top=c[0],coverage=c.length+' of '+list.length+' current sites';
 const flagged=c.filter(r=>S[r.id].opened>prior+'-01-01');
 const adjusted=delta-sum(flagged.map(r=>r.delta));
 const caveat=flagged.length?info('<strong>Check the baseline.</strong> '+flagged.length+
   (flagged.length===1?' matched site has':' matched sites have')+' an HFIS opening date after January 1, '+prior+
   '. '+link(flagged[0].id)+' is listed from '+esc(S[flagged[0].id].opened)+'. '+
   (flagged.length<c.length?'Excluding all flagged sites gives '+diff(adjusted)+' across '+(c.length-flagged.length)+' sites. ':'')+
   'A new identifier or a partial year can affect the comparison.'): '';
 const ranked=[...c].sort((a,b)=>order==='up'?b.delta-a.delta:order==='down'?a.delta-b.delta:0);
 const marketSite=county==='all'?id:top?.id||id;
 const marketLink='#markets/'+marketSite+'?'+esc(new URLSearchParams({
   year:+year>=2019?year:'2024',base:+prior>=2019?prior:'2023',
   payer:marketGroups.includes(group)?group:'All',look:'change'
 }).toString());
 const certs=[...new Set(list.filter(x=>filing(x,prior).file&&filing(x,year).file).map(x=>S[x].certificate))];
 const shifts=certs.map(k=>[k,D.icr[prior]?.[k],D.icr[year]?.[k]]).filter(([,a,b])=>available(a?.result)&&available(b?.result)).sort((a,b)=>Math.abs(b[2].result-b[1].result)-Math.abs(a[2].result-a[1].result));
 return head('01 &nbsp; / &nbsp; Statewide discovery','What changed in New York hospitals?','Compare the same reporting hospitals across two years. Select a hospital to investigate its trends.')+
 controls(pickCounty(),select('payer','Primary payer',[[-1,'All payers'],...D.groups.map((g,i)=>[i,g])],payer),pickYear(),button('bronx','Bronx · Medicaid'),button('reset','Reset'),button('share','Copy link'))+
 (c.length?stats(tile('Change',diff(delta),percent(pct(delta,before))+' vs '+prior),tile(prior+' discharges',fmt(before),group),tile(year+' discharges',fmt(after),group),tile('Reporting sites',coverage.split(' current')[0],'Matched in both years'))+
 caveat+`<div class="launch"><a href="${marketLink}"><b>Patient markets ↗</b> Map payer shares and compare hospitals</a><a href="#ed/${id}"><b>Emergency care ↗</b> Visits, admissions and occupancy</a><a href="#timeline/${id}"><b>Service history ↗</b> Projects, funding and mergers</a>${D.parts?`<a href="models/#site=${marketSite}&amp;task=${marketGroups.includes(group)?group:'All'}"><b>Model lab ↗</b> Test predictions and find peer groups</a>`:''}</div>`+both(panel(esc(group)+' discharges',note('Fixed group across the trend. Gaps indicate incomplete annual coverage.')+trend(group,seq)+button('svg','Download chart')),
 panel('Largest changes',note('Ranked by absolute change in discharges, '+prior+'–'+year)+`<div class="bars">${c.slice(0,5).map(r=>`<div><div class="row">${link(r.id)}${diff(r.delta)}</div><div class="diverge"><i class="${r.delta<0?'loss':'gain'}" style="width:${(pct(Math.abs(r.delta),Math.abs(top.delta))||0)/2}%"></i></div></div>`).join('')}</div>`+
 info(link(top.id)+' accounted for '+sign(top.delta)+' discharges of change. The remaining '+(c.length-1)+' sites combined changed by '+sign(delta-top.delta)+'.')),'grid')+
 lab.bridge(list,prior,year,payer,group)+
 panel('Hospital contributions',controls(select('order','Sort by',[['abs','Largest movement'],['up','Largest increase'],['down','Largest decline']],order),button('export','Export workbook'))+
 table(['Hospital',prior,year,'Change','Change %','All-payer change','Compare'],ranked.map(r=>[link(r.id)+`<small>${esc(S[r.id].county)} · PFI ${r.id}</small>`,fmt(r.before),fmt(r.after),diff(r.delta),percent(pct(r.delta,r.before)),diff(r.all),button('tray:'+r.id,tray.includes(r.id)?'Remove':'Add')]))):info('No matched reporters for this selection.'))+
 note('SPARCS primary payer, discharge counts. Current HFIS hospital sites only. County refers to the facility. '+(list.length-c.length)+' sites excluded for missing endpoint data. Changes can reflect coding, affiliations and reporting scope.')+
 panel('Patient service income changes',note('Largest movements in verified NY ICR filings linked to this selection. One row per certificate, including any campuses outside the selected county.')+
 table(['Filer',prior,year,'Change'],shifts.slice(0,8).map(([k,a,b])=>[esc(b.name)+'<small>'+esc(k)+'</small>',money(a.result),money(b.result),diff(b.result-a.result,money)])))+
 qualityChanges(list)+`<a href="#systems">Review changes in system affiliation →</a>`;
}

function financePanel(x){
 const f=filing(x,'2024'),counts=AtlasLinks.changes(S[x].certificate,2010,2024,D);
 const series=Object.keys(D.icr).map(y=>[y,filing(x,y)]);
 return panel('Patient service finances',note('NY ICR · '+esc(f.name||'No verified 2024 filing')+' · HFIS certificate '+esc(certificate(x)||'unlinked')+' · '+esc(filingScope(x,'2024'))+'. Figures cover the entire filing. Nominal dollars.')+withheldNote(x)+
 stats(tile('2024 net revenue',short(f.net),'Net patient services'),tile('Expenses',short(f.expense),'Operating expenses'),tile('Service income',short(f.result),'From patient services'),tile('Service margin',percent(pct(f.result,f.net)),'Service income / net patient revenue'))+
 trend('Patient service income',series.map(([y,v])=>[y,v.result]),short)+
 note('Patient service margin excludes other income. General Fund balance sheet amounts come from Exhibit 23. Changing certificate scope and revenue classification can affect comparisons.'+(counts?' Current directory sites covered: '+esc(counts)+'.':''))+
 table(['Filing year','Net revenue','Expenses','Service income','Margin','Assets','Liabilities'],series.reverse().filter(([,v])=>v.file).map(([y,v])=>[`<a href="${esc(D.icrSources[y])}">${y}</a><small>${esc(v.name)}</small>`,money(v.net),money(v.expense),money(v.result),percent(pct(v.result,v.net)),money(v.assets),money(v.liabilities)])));
}
// Identity, certified beds and services exactly as the state publishes them for this facility ID.
function stateRecord(x){
 const s=S[x],r=D.hfis.sites[x],rows=D.certification?.sites[x]||[];
 const day=k=>esc(D.dates[k].replace(/T[\d:.]+(Z|\+00:00)/g,'').replace(/ \([^()]*-[^()]*\+\d+\)/,''));
 const effective=c=>c.effective_date_note==='conversion_default'?esc(c.effective_date)+'<small>System conversion date. The true date is not available.</small>':esc(c.effective_date||c.effective_date_raw||'Not listed');
 const beds=rows.filter(c=>c.attribute_type==='Bed'),services=rows.filter(c=>c.attribute_type!=='Bed');
 const identity=panel('State record',note('NYSDOH Health Facility Information System (HFIS), as published for facility ID '+esc(x)+'.')+facts([
  ['Type',esc(r.type)],['Ownership',esc(s.ownership)],['Operator',esc(r.operators.join(', '))||'None listed'],
  ['Co-operator',esc(r.cooperators.join(', '))||'None listed'],['Operating certificate',esc(certificate(x))||'None listed'],
  ['Opened',s.opened?esc(s.opened):'Unknown<small>HFIS lists the placeholder 01/01/1901.</small>'],['Phone',esc(r.phone.replace(/^(\d{3})(\d{3})(\d{4})$/,'$1-$2-$3'))||'None listed'],
  ['Main site',r.main?link(r.main):'This is a main site'],
  ...(r.hospitals.length?[['Hospitals listed under it',r.hospitals.map(i=>link(i)).join('<br>')]]:[]),
  ['Extension sites listed under it',`<a href="${legacy('#hospitals/site/'+x)}">${fmt(r.extensions)}</a>`]])+
  note(`<a href="${esc(D.hfis.general)}">Source</a>: `+day('nys')));
 const licensed=D.certification?note('Certified beds are what the state licenses. They are not staffed, available or occupied beds. Each row is a separate certificate record, so rows are not added up.')+
  table(['Bed category','Certified beds','Effective'],beds.map(c=>[esc(c.attribute_value)+(c.sub_type&&c.sub_type!=='Permanent'?'<small>'+esc(c.sub_type)+'</small>':''),available(c.certified_beds)?fmt(c.certified_beds):esc(c.count_note||'Not a count'),effective(c)]),'HFIS lists no certified bed categories for this site.')+
  `<details><summary>${services.length} certified service${services.length===1?'':'s'}</summary>${table(['Service','Effective'],services.map(c=>[esc(c.attribute_value)+(c.sub_type?'<small>'+esc(c.sub_type)+'</small>':''),effective(c)]))}</details>`+
  note(`<a href="${esc(D.hfis.source)}">Source</a>: `+day('nys_certification')):
  note(`Open the <a href="${legacy('#hospitals/site/'+x)}">full HFIS record</a> for certified beds and services.`);
 return both(identity,panel('Certified beds and services',licensed));
}
function profile(){
 const s=S[id],row=D.mix['2024'][id],h=cms(id),survey=D.surveys[s.ccn]||[],countyData=D.counties[s.fips];
 return head('02 &nbsp; / &nbsp; Hospital profile · PFI '+id,esc(s.name),esc([s.address,s.city,s.zip,s.county+' County'].filter(Boolean).join(' · ')))+
 `<div class="row">${toggles(id)}<a href="${legacy('#hospitals/site/'+id)}">Full HFIS record ↗</a></div>`+
 lab.summary(id)+stats(tile('2024 discharges',fmt(row?.[0]),'SPARCS inpatient'),tile('Medicaid share',percent(mShare(id,'2024')),'Primary payer'),tile('Staffed beds',fmt(s.beds),D.capacity.date+' · acute care'),tile('Stay, 50th percentile',available(s.stay[0])?fmt(s.stay[0])+(s.stay[0]===120?'+':'')+' days':'—',fmt(s.stay[1])+' published stays'))+
 stateRecord(id)+both(panel('Inpatient activity',note('Discharges by facility ID, 2009–2024')+trend('Discharges',years.map(y=>[y,D.mix[y][id]?.[0]]))+button('svg','Download chart')),
 panel('Primary payer · 2024',row?bars(D.groups.map((g,i)=>{const n=usingPayer(row,i);return [esc(g),pct(n,row[0]),fmt(n)+' · '+percent(pct(n,row[0]))]}))+note('Share of inpatient discharges. A dash indicates an unreported group.'):note('No SPARCS record.')),'grid')+
 both(panel('Leading diagnoses · 2024',table(['CCSR group','Discharges'],s.diagnoses.map(([code,label,n])=>[esc(label)+'<small>'+esc(code)+'</small>',fmt(n)]))),
 panel('Organization & community',note(esc(s.system||'No current system link'))+
 (countyData?info(esc(countyData.name)+' · '+fmt(countyData.total_population[0])+' residents · '+D.period+'<br><a href="#map/'+id+'">View county and nearby hospitals →</a>'):'')+
 table(['AHRQ year','Health system','CCN'],Object.entries(s.history).map(([y,r])=>[y,esc(r[1]||'—'),esc(r[2])]))+note('Published affiliations can change. Missing links do not establish independence.')))+
 lab.bridge([id],'2023','2024',2,'Medicaid')+lab.financeBridge(id)+financePanel(id)+
 panel('Funding, staffing & liquidity',cmsNote(id)+stats(tile('Medicaid revenue',short(h.medicaid),'CMS Worksheet S-10'),tile('Payroll FTEs',fmt(h.fte,1),'Full-time equivalents'),tile('Salaries',short(h.salary),'Worksheet A'),tile('Current ratio',fmt(ratio(h.current,h.due),2),'Current assets / current liabilities'))+
 `<a href="#funding/${id}">Inspect funding and payment adjustments →</a>`)+
 panel('Quality & patient experience',cmsNote(id)+stats(tile('Overall stars',fmt(D.stars[s.ccn]),'CMS · Aug 2026 release'),tile('Survey stars',fmt(survey[0]),'HCAHPS · 2025'),tile('Surveys',fmt(survey[1]),'Completed'),tile('Response rate',percent(survey[2]),'Patient survey'))+
 `<h3>Hospital-wide readmissions</h3>`+note('CMS Hybrid HWR · latest release for each measurement window. Earlier non-hybrid results are kept separate.')+
 table(['Measurement window','Rate','Denominator','CMS release'],(D.hybrid[s.ccn]||[]).map(([date,a,b,v,n])=>[esc(a)+' – '+esc(b),percent(v),esc(n)||'—',esc(date)]))+
 `<h3 style="margin-top:22px">Reported infections · 2024</h3>`+note('NYSDOH hospital-level measures. Each row has its own denominator and unit.')+
 table(['Measure','Value','Unit','Denominator'],s.infections.map(([measure,v,unit,n,annotation])=>[esc(measure)+'<small>'+esc(annotation)+'</small>',esc(v),esc(unit),fmt(n)])))+
 controls(pickSite(),button('export','Export workbook'),button('print','Print / PDF'));
}
function cmsNote(x){
 const s=S[x],h=cms(x);
 return note('Medicare CCN '+esc(s.ccn||'unlinked')+' · '+scopeCount('ccn',s.ccn)+' linked sites. '+(h.id?esc(h.name)+' · '+esc(h.start)+'–'+esc(h.end)+' · report '+esc(h.id):'No unique linked FY 2024 cost report.')+' Shared provider figures cover all campuses. '+esc(AtlasLinks.medicareNote(x)));
}
function systems(){
 const names=[...new Set(ids.map(x=>S[x].system).filter(Boolean))].sort();
 if(!names.includes(system))system=S[id].system||names[0];
 const group=ids.filter(x=>S[x].system===system),matched=changes(group,D.mix,prior,year,-1);
 const changed=ids.map(x=>[x,...['2022','2023'].map(y=>S[x].history[y])]).filter(([,a,b])=>a?.[0]&&b?.[0]&&a[0]!==b[0]);
 return head('03 &nbsp; / &nbsp; Health systems','System footprint','Follow current members across years or inspect published changes in historical affiliation.')+
 controls(select('system','Health system',names,system),pickYear())+
 stats(tile('Linked sites',group.length,esc(system)),tile('Matched reporters',matched.length,prior+' and '+year),tile('Discharges',matched.length?fmt(sum(matched.map(r=>r.after))):'—',year+' matched group'),tile('Net change',matched.length?diff(sum(matched.map(r=>r.delta))):'—','Fixed current group'))+
 panel('Member hospitals',table(['Current roster','County',prior,year,'Change'],group.map(x=>[link(x),esc(S[x].county),fmt(D.mix[prior][x]?.[0]),fmt(D.mix[year][x]?.[0]),diff(matched.find(r=>r.id===x)?.delta)]))+
 note('Fixed current roster. '+ids.filter(x=>!S[x].system).length+' sites statewide lack a linked system.')+`<a href="${legacy('hospital-systems.html')}">Compare multiple systems and historical rosters →</a>`)+
 panel('Statewide affiliation changes',note('AHRQ system IDs that differ across two linked years. These may reflect a reassignment or reporting change.')+table(['Hospital','2022 system','2023 system'],changed.map(([x,a,b])=>[link(x),esc(a[1]),esc(b[1])])));
}
const metrics={
 volume:['2024 inpatient discharges',x=>D.mix['2024'][x]?.[0],fmt],
 med:['2024 Medicaid share',x=>mShare(x,'2024'),percent],
 beds:['Staffed acute beds',x=>S[x].beds,fmt],
 margin:['2024 patient service margin',x=>{const f=filing(x,'2024');return pct(f.result,f.net)},percent,'certificate'],
 rev:['2024 net patient revenue',x=>filing(x,'2024').net,short,'certificate'],
 share:['FY 2024 Medicaid revenue / NPR',x=>pct(cms(x).medicaid,cms(x).npr),percent,'ccn'],
 stars:['CMS overall stars',x=>D.stars[S[x].ccn],fmt,'ccn']
};
function compare(){
 const s=S[id],[name,get,fn,field]=metrics[metric];
 const matches=x=>peer==='similar'?s.beds>0&&S[x].beds>=.7*s.beds&&S[x].beds<=1.3*s.beds&&S[x].type===s.type:
   peer==='saved'?tray.includes(x):peer==='county'?S[x].fips===s.fips:peer==='system'?s.system&&S[x].system===s.system:peer==='teaching'?cms(x).residents>0:true;
 const pool=ids.filter(x=>x!==id&&matches(x)&&(owner!=='same'||S[x].ownership===s.ownership));
 const seen=new Set(),ranked=[];
 for(const x of [id,...pool]){
   const key=field?S[x][field]:x;
   if(!key||seen.has(key)||!available(get(x)))continue;
   seen.add(key);ranked.push(x);
 }
 ranked.sort((x,y)=>get(y)-get(x));
 const vals=ranked.map(get),b=benchmark(get(id),vals);
 const summaryFormat=fn===fmt?n=>fmt(n,available(n)&&!Number.isInteger(n)?1:0):fn;
 const slots=Array(12).fill(0),low=Math.min(...vals),high=Math.max(...vals);
 vals.forEach(v=>slots[Math.min(11,Math.floor((v-low)/(high-low||1)*12))]++);
 const dist=slots.map((v,i)=>`<rect x="${8+i*48}" y="${108-95*v/Math.max(...slots,1)}" width="43" height="${95*v/Math.max(...slots,1)}" fill="#077568"><title>${fmt(v)} reporters</title></rect>`).join('');
 return head('04 &nbsp; / &nbsp; Peer benchmarking','Compare hospitals','Choose a focus hospital, define peers and see where the reported value falls.')+
 panel('Comparison tray',note('Use search to open a profile and add a hospital. The focus is included separately.')+
 `<div class="actions">${tray.map(x=>button('tray:'+x,S[x].name+' ×')).join('')||'No hospitals pinned.'}</div>`+
 (tray.length?table(['Site','Discharges','Medicaid','Beds','Service margin'],[...new Set([id,...tray])].map(x=>[link(x),fmt(metrics.volume[1](x)),percent(mShare(x,'2024')),fmt(S[x].beds),percent(metrics.margin[1](x))])):'')+note('Margins cover the whole filing certificate. A certificate may serve multiple sites.'))+
 lab.scorecards([...new Set([id,...tray])])+controls(button('share','Copy benchmark link'),button('export','Download Excel'))+
 controls(pickSite(),select('peer','Peers',[['similar','Same type, beds ±30%'],['county','Same county'],['system','Same linked system'],['state','Statewide'],['teaching','Resident FTEs > 0'],['saved','Comparison tray']],peer),select('owner','Ownership',[['any','All'],['same','Same ownership']],owner),select('metric','Metric',Object.entries(metrics).map(([k,r])=>[k,r[0]]),metric))+
 stats(tile('Focus',fn(get(id)),esc(s.name)),tile('Group median',summaryFormat(b.median),b.n+' reporting units'),tile('Rank',b.n>1&&b.rank?b.rank+' / '+b.n:'—','Highest value first'),tile('Percentile',b.n>1?fmt(b.percentile,1):'—','Midpoint of ties'))+
 panel(name,note('Focus plus '+pool.length+' eligible sites. '+(pool.length+1-b.n)+' missing or duplicate units excluded. One observation per '+(field||'PFI')+'. Shared units use one representative campus. Rank indicates magnitude only.')+
 (b.n>1?`<svg class="chart" viewBox="0 0 590 140" role="img" aria-label="Distribution across twelve equal intervals"><title>Distribution · ${esc(name)}</title>${dist}<text x="8" y="130">${fn(low)}</text><text x="580" y="130" text-anchor="end">${fn(high)}</text></svg>`:info('Too few comparable records. Try a wider group.'))+
 table(['Hospital','Reporting unit',name,'Difference from median'],ranked.map(x=>[link(x)+(x===id?' · Focus':''),esc(field?S[x][field]:x),fn(get(x)),diff(get(x)-b.median,summaryFormat)])))+
 `<a href="${legacy('hospital-compare.html')}">More measures and comparison options →</a>`;
}
function funding(){
 const h=cms(id);
 const unique=new Map();
 for(const x of [id,...ids])if(cms(x).id)unique.set(cms(x).id,unique.get(cms(x).id)||x);
 const rows=[...unique.values()].filter(x=>available(metrics.share[1](x))).sort((a,b)=>metrics.share[1](b)-metrics.share[1](a));
 return head('06 &nbsp; / &nbsp; Public funding','Medicaid revenue and payment adjustments','Compare reported Medicaid exposure and inspect Medicare adjustments at the provider level.')+
 controls(pickSite(),button('export','Export workbook'))+panel(esc(S[id].name),cmsNote(id)+
 stats(tile('Medicaid revenue',short(h.medicaid),'S-10, line 2'),tile('Net patient revenue',short(h.npr),'Same cost report'),tile('Revenue ratio',percent(pct(h.medicaid,h.npr)),'Medicaid revenue / NPR'),tile('Inpatient payer share',percent(mShare(id,'2024')),'SPARCS · PFI '+id))+
 info('The revenue ratio uses provider financial data. The inpatient share counts discharges at one site. Medicaid revenue may include expected payments. Neither figure isolates directed payments or the amount at risk.')+
 table(['CMS cost report item','FY 2024'],['medicaid','npr','dsh','ime','uncomp','income','cash','current','due'].map(k=>[esc(D.fields[k]),money(h[k])]))+
 note('The disproportionate share adjustment and indirect medical education (IME) payment are separate Medicare fields. They may already be included in revenue. Do not add them to revenue or treat them as Medicaid grants.'))+
 lab.aid()+panel('Statewide provider comparison',note(rows.length+' unique linked reports with a numeric ratio of '+Object.keys(D.reports).length+' NY providers. Missing amounts remain blank. Select the linked site to inspect the report.')+
 table(['Reporting hospital','CCN','Medicaid revenue','Net patient revenue','Ratio','DSH adjustment','IME'],rows.map(x=>{const r=cms(x);return [`<a href="#funding/${x}">${esc(r.name)}</a>`,r.ccn,short(r.medicaid),short(r.npr),percent(pct(r.medicaid,r.npr)),short(r.dsh),short(r.ime)]})));
}

let zoom=false;
const inCounty=k=>ids.filter(x=>S[x].fips===k);
function mapPage(){
 if(!D.counties[area])area=S[id].fips||Object.keys(D.counties)[0];
 const c=D.counties[area],list=inCounty(area),reported=list.filter(x=>available(S[x].beds));
 const options={population:'Residents',foreign:'Foreign-born share',degree:'Bachelor’s or higher · 25+',beds:'Reported beds per 100,000'};
 const value=k=>{
  const a=D.counties[k],sites=inCounty(k).filter(x=>available(S[x].beds));
  if(layer==='beds')return sites.length&&a.total_population[0]>0?sum(sites.map(x=>S[x].beds))*100000/a.total_population[0]:null;
  return a[{population:'total_population',degree:'bachelors_plus_share_all',foreign:'foreign_born_share'}[layer]][0];
 };
 const limits={population:[50000,150000,500000,1000000],foreign:[5,10,20,30],degree:[20,30,40,50],beds:[100,200,300,400]}[layer];
 const colors=['#e0f2ec','#b5e0d6','#79c4b7','#38938e','#12616a'];
 const xy=([lon,lat])=>[(lon+79.9)*76, (45.25-lat)*102];
 const rings=g=>g.type==='Polygon'?g.coordinates:g.coordinates.flat();
 const pts=rings(c.shape).flat().map(xy);
 const extent=i=>[Math.min(...pts.map(p=>p[i])),Math.max(...pts.map(p=>p[i]))];
 const [l,r]=extent(0),[t,b]=extent(1),w=Math.max(r-l,(b-t)*1.52,10)*1.16;
 const box=zoom?[(l+r-w)/2,(b+t-w/1.52)/2,w,w/1.52].join(' '):'0 0 640 520';
 const paths=Object.entries(D.counties).map(([k,v])=>{
  const n=value(k),fill=available(n)?colors[limits.filter(x=>x<=n).length]:'#ddd';
  const path=rings(v.shape).map(ring=>'M'+ring.map(pt=>xy(pt).map(a=>a.toFixed(2)).join(',')).join('L')+'Z').join('');
  return `<path data-do="county:${k}" class="${k===area?'active':''}" vector-effect="non-scaling-stroke" d="${path}" fill-rule="evenodd" fill="${fill}"><title>${esc(v.name)} · ${fmt(n,layer==='population'?0:1)}</title></path>`;
 }).join('');
 const dots=ids.filter(x=>S[x].point).map(x=>{
   const [a,b]=xy([...S[x].point].reverse());
   return `<circle data-do="profile:${x}" class="${x===id?'active':''}" cx="${a}" cy="${b}" vector-effect="non-scaling-stroke" r="${zoom?w/115:3.5}"><title>${esc(S[x].name)}</title></circle>`;
 }).join('');
 const estimates=[['Residents','total_population'],['Foreign-born share','foreign_born_share'],['Bachelor’s or higher, age 25+','bachelors_plus_share_all']];
 return head('05 &nbsp; / &nbsp; Geography','Hospitals and their communities','Choose a county or select a hospital dot. Zoom in to separate nearby sites.')+
 controls(select('layer','County layer',Object.entries(options),layer),select('area','County',Object.entries(D.counties).map(([k,v])=>[k,v.name]).sort((a,b)=>a[1].localeCompare(b[1])),area),button('zoom',zoom?'Show state':'Zoom to county'),button('svg','Save map'),button('share','Copy link'))+
 both(panel(options[layer],`<div class="legend">${colors.map((v,i)=>`<span><i style="background:${v}"></i>${i===0?'Below '+fmt(limits[0]):fmt(limits[i-1])+'+'}</span>`).join('')}<span>Gray · unavailable</span></div>
 <svg xmlns="http://www.w3.org/2000/svg" class="map" viewBox="${box}" aria-label="New York counties and hospital locations"><title>${esc(options[layer])} · New York</title>${paths}${dots}</svg>`+
 note('2023 Census cartographic boundaries · '+ids.filter(x=>S[x].point).length+' mapped of '+ids.length+' current sites. Bed density uses reported acute beds on '+D.capacity.date+' and '+D.period+' population. Partial reporting can understate supply.')),
 panel(esc(c.name),stats(tile('Hospitals',list.length,'Current HFIS sites'),tile('Staffed beds',reported.length?fmt(sum(reported.map(x=>S[x].beds))):'—',reported.length+' sites reporting'))+
 table([D.period,'Estimate','90% MOE'],estimates.map(([label,key],i)=>[label,i?percent(c[key][0]):fmt(c[key][0]),i?(available(c[key][1])?fmt(c[key][1],2)+' pp':'—'):fmt(c[key][1])]))+
 note('County residents are a different population from hospital patients. MOE means margin of error.')+
 table(['Hospital','Acute beds','2024 stays'],list.map(x=>[link(x),fmt(S[x].beds),fmt(D.mix['2024'][x]?.[0])]))) ,'grid');
}
function markets(){
 if(market.brief())return market.page();
 const s=S[id],point=s.point;
 const nearby=point?ids.filter(x=>x!==id&&S[x].point).map(x=>[x,miles(point,S[x].point)]).sort((a,b)=>a[1]-b[1]):[];
 const inside=nearby.filter(([,d])=>d<=radius);
 const staffed=inside.filter(([x])=>available(S[x].beds));
 const local=ids.filter(x=>S[x].fips===s.fips&&D.mix['2024'][x]);
 const n=sum(local.map(x=>D.mix['2024'][x][0]));
 return market.page()+'<details><summary>Nearby alternatives and county hospital volumes</summary>'+controls(select('radius','Nearby radius · miles',[5,10,15,30,60],radius))+
 both(panel('Nearby alternatives',note('If the selected site were unavailable, these are the closest other mapped New York hospital locations.')+
 (point?stats(tile('Within '+radius+' miles',inside.length,'Other mapped sites'),tile('Reported beds',staffed.length?fmt(sum(staffed.map(([x])=>S[x].beds))):'—',staffed.length+' sites with bed data'))+
 table(['Hospital','Miles','Beds'],nearby.slice(0,10).map(([x,d])=>[link(x),fmt(d,1),fmt(S[x].beds)])):note('No mapped location.'))+
 note('Straight-line distances between sites. This excludes out-of-state sites and cannot establish travel time, available beds, emergency access or equivalent services.')),
 panel('Facility volume · '+esc(s.county)+' County',note('Share of '+fmt(n)+' 2024 discharges at '+local.length+' linked hospital sites located in this county, regardless of patient residence.')+
 bars(local.sort((a,b)=>D.mix['2024'][b][0]-D.mix['2024'][a][0]).map(x=>[link(x),pct(D.mix['2024'][x][0],n),percent(pct(D.mix['2024'][x][0],n))]))))+'</details>';
}

function download(name,content,type){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([content],{type}));
 a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}
function workbook(){
 const chosen=tab==='explore'?scope():tab==='reports'?[...new Set([id,...watch])]:[...new Set([id,...tray])];
 const filings=[...new Set(chosen.flatMap(x=>Object.keys(D.icr).filter(y=>filing(x,y).file).map(y=>S[x].certificate+'|'+y)))].map(k=>k.split('|'));
 const ccns=[...new Set(chosen.map(x=>S[x].ccn).filter(Boolean))];
 const sheets={
  ...lab.extraSheets(chosen),
  Readme:[['Inside New York Hospitals',D.release],['Missing value','Blank'],['Beds','Staffed acute care '+D.capacity.date],['Discharges','SPARCS by site and primary payer'],['Finance','Verified ICR certificate, annual dollars. Years in which the current certificate did not cover the site are left out.'],['CMS','Provider report, FY 2024. Do not sum adjustments into revenue.'],['Payer',D.groups[payer]||'All'],['Period',prior+' to '+year],['Registry',D.dates.nys]],
  Sites:[['PFI','Site','County','System','Staffed beds','Certificate','CCN','Withheld filing years'],...chosen.map(x=>[x,S[x].name,S[x].county,S[x].system,S[x].beds,certificate(x),S[x].ccn,AtlasLinks.withheld(x).join(', ')])],
  Change:[['PFI',prior,year,'Change','All payer change'],...changes(chosen,D.mix,prior,year,payer).map(r=>[r.id,r.before,r.after,r.delta,r.all])],
  SPARCS:[['PFI','Year','Total',...D.groups],...chosen.flatMap(x=>years.filter(y=>D.mix[y][x]).map(y=>[x,y,D.mix[y][x][0],...D.groups.map((_,i)=>usingPayer(D.mix[y][x],i))]))],
  ICR:[['Certificate','Year','Filer','Net patient revenue','Operating expenses','Patient service income','Assets','Liabilities','Report','Current sites covered'],...filings.map(([k,y])=>{const f=D.icr[y][k];return [k,y,f.name,f.net,f.expense,f.result,f.assets,f.liabilities,f.file,AtlasLinks.linked(k,y,D).n]})],
  CMS:[['CCN','Report ID','Start','End',...Object.values(D.fields)],...ccns.flatMap(k=>(D.reports[k]||[]).map(r=>[k,r.id,r.start,r.end,...Object.keys(D.fields).map(key=>r[key])]))],
  Sources:[['Source','URL'],...Object.values(D.sources).map(s=>[s.title,s.url]),...Object.entries(D.icrSources).map(([y,url])=>['ICR '+y,url]),...Object.entries(D.sparcsSources).map(([y,url])=>['SPARCS '+y,url])]
 };
 download('Inside-New-York-Hospitals.xlsx',atlasWorkbook(sheets),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}
function brief(){
 const f=filing(id,'2024'),s=S[id],change=changes([id],D.mix,'2023','2024',-1)[0];
 const rates=ids.filter(x=>S[x].fips===s.fips).map(x=>mShare(x,'2024')).filter(available);
 const metric=benchmark(mShare(id,'2024'),rates);
 return panel(esc(s.name),note('PFI '+id+' · '+esc(s.county)+' County · '+esc(s.system||'No linked system'))+
 (change?info('Inpatient discharges '+(change.delta===0?'were unchanged':change.delta>0?'rose by '+fmt(change.delta):'fell by '+fmt(-change.delta))+' from '+fmt(change.before)+' in 2023 to '+fmt(change.after)+' in 2024.'):note('Discharge trend unavailable.'))+
 stats(tile('Medicaid share',percent(mShare(id,'2024')),'2024 primary payer'),tile('County median',percent(metric.median),metric.n+' sites including focus when reported'),tile('Service income',short(f.result),'ICR · '+(f.file?esc(s.certificate):AtlasLinks.covers(id,2024)?'unlinked':'withheld')),tile('Medicaid revenue',short(cms(id).medicaid),'CCN · '+esc(s.ccn||'unlinked')))+
 lab.bridge([id],'2023','2024',2,'Medicaid')+trend('Annual discharges',years.map(y=>[y,D.mix[y][id]?.[0]]))+cmsNote(id)+withheldNote(id)+
 note('Income covers the filing certificate ('+esc(filingScope(id,'2024'))+'). Revenue covers the CMS report. Sources include SPARCS 2009–24, NY ICR 2024 and CMS HCRIS FY 2024. '+esc(D.release)));
}
function reports(){
 const alerts=changes(watch,D.mix,'2023','2024',-1);
 return head('08 &nbsp; / &nbsp; Reports','Saved hospitals & briefs','Saved sites stay in this browser. Generate a brief for any hospital or export the selected hospital and your watchlist together.')+
 controls(pickSite(),button('watch:'+id,watch.includes(id)?'Remove from watchlist':'Save hospital'),button('print','Print / PDF'),button('brief','Save HTML brief'),button('export','Excel workbook','primary'))+
 `<div id="brief">${brief()}</div>`+
 panel('Watchlist · 2023–24',note('Year-over-year discharge changes. A flag indicates a change of at least 10% from a positive baseline. '+(watch.length-alerts.length)+' saved sites lack matched data.')+
 table(['Saved hospital','2023','2024','Change','Flag','List'],watch.map(x=>{const r=alerts.find(a=>a.id===x),change=pct(r?.delta,r?.before);
 return [link(x,'reports'),fmt(r?.before),fmt(r?.after),percent(change),available(change)&&Math.abs(change)>=10?'Review':'—',button('watch:'+x,'Remove')]}),'Save a hospital from its profile to start tracking changes.'))+
 note('The Excel workbook includes ten worksheets with reporting IDs and sources. The brief contains a single hospital. Print uses the current page and the browser’s PDF option.');
}
function dataPage(){
 const matched=ids.filter(x=>D.mix['2024'][x]),all=D.sourceCount.source_discharges;
 const sources=Object.values(D.sources);
 return head('Documentation','Data library','Review reporting units, release dates, exclusions and original sources.')+
 stats(tile('Current sites',ids.length,'HFIS hospitals'),tile('2024 sites',matched.length,'Matched to SPARCS'),tile('Outside roster',fmt(all-sum(matched.map(x=>D.mix['2024'][x][0]))),'Of '+fmt(all)+' statewide stays'),tile('Filed reports',Object.keys(D.icr['2024']).length,D.excluded['2024']+' excluded in 2024'))+
 panel('How to read Inside New York Hospitals',Object.values(D.dates).map(v=>note(esc(v))).join('')+note('PFI identifies a hospital site. An operating certificate and a Medicare CCN can each represent multiple sites. Discharge history follows current identifiers. Financial filings are left out for years in which a site’s current certificate did not cover it. A dash means missing or unavailable. Rates require a positive denominator. A hospital’s county describes its location.')+
 note('The NY ICR service margin divides income from service to patients by net patient service revenue. The length of stay statistic uses the first day reaching 50% of published discharges. The longest stays are grouped at 120 days.')+
 note('Release · '+esc(D.release))+
 `<a href="${legacy('hospital-peers.html')}">Open detailed peer tables and source notes →</a>`)+
 panel('Source register',`<a href="${esc(D.archive)}">CMS hospital release archive</a>`+sources.map(s=>`<details><summary>${esc(s.title)} · ${esc(s.scope)}</summary>${note(esc(s.notes))}<a href="${esc(s.url)}">Source</a>${s.input?.sha256?note(esc(s.input.retrieved_utc)+' · <code>'+esc(s.input.sha256)+'</code>'):''}</details>`).join('')+
 `<p><a href="${esc(D.capacity.landing)}">Staffed acute beds · ${D.capacity.date}</a> · <a href="${legacy('./')}">Census estimates and uncertainty</a></p>`)+
 panel('Annual archives',table(['Year','SPARCS','ICR','Excluded filings','AHRQ'],years.slice().reverse().map(y=>[y,...[D.sparcsSources[y],D.icrSources[y]].map(url=>url?`<a href="${esc(url)}">Source</a>`:'—'),D.excluded[y]??'—',D.systemSources[y]?`<a href="${esc(D.systemSources[y].url)}">Source</a>`:'—'])));
}
const ui={D,S,ids,focus:()=>id,setFocus:v=>{if(ids.includes(v))id=v},active:()=>tab,button,controls,select,table,link,tile,stats,info,note,panel,head,pickSite,render,share:shareFilters,download,filing,cms,trend,both,scopeCount,mShare};
const market=makeMarkets(ui),lab=makeAnalysis(ui);
const pages={explore,profile,systems,compare,map:mapPage,funding,markets,reports,data:dataPage,
 ed:lab.emergency,workforce:lab.workforce,timeline:lab.timeline,costs:lab.costs,prices:lab.prices};

let revision=0,awaitingView=false;
function showView(){
 const token=++revision;
 const request=D.ensure?.(tab,prior,year);
 awaitingView=!!request;
 if(!request){render();return}
 $('main').innerHTML='<p class="lead" role="status">Checking '+esc(tabs[tab])+' data…</p>';
 request.then(()=>{
   if(token===revision){awaitingView=false;render()}
 }).catch(()=>{
   if(token!==revision)return;
   $('main').innerHTML='<h1>Couldn’t verify this view</h1>'+note('Your other views remain available. Check your connection and try again.')+button('retryView','Retry');
 });
}
function render(){
 if(awaitingView)return;
 const navEntry=([k,n])=>`<a href="#${k}${['explore','data'].includes(k)?'':'/'+id}" ${k===tab?'aria-current="page"':''}>${n}</a>`;
 const entries=Object.entries(tabs);
 const primary=entries.slice(0,4).map(navEntry).join('');
 const extra=entries.slice(4,7).map(navEntry).join('');
 $('nav').innerHTML=primary+'<span class="navwide">'+extra+'</span><details class="more"><summary>More</summary><div class="moremenu">'+entries.slice(4).concat([entries[1],entries[3]]).map(navEntry).join('')+'</div></details>';
 $('tray').textContent='Compare · '+tray.length;$('saved').textContent='Saved · '+watch.length;
 document.title=tabs[tab]+' · Inside New York Hospitals';
 $('main').innerHTML=pages[tab]()+ (D.parts?note('Counts of 1–10 are hidden in SPARCS volume and diagnosis tables. Additional payer cells may be hidden to prevent reconstruction. A dash also marks unavailable data.'):'');
}
function route(){
 const [path,params]=location.hash.slice(1).split('?');
 const [key,x]=path.split('/');
 if(key==='main')return;
 tab=Object.hasOwn(tabs,key)?key:'explore';
 if(tab==='explore'&&params){
   const q=new URLSearchParams(params);
   county=choices.includes(q.get('county'))?q.get('county'):'all';
   payer=D.groups.indexOf(q.get('payer'));
   year=years.slice(1).includes(q.get('to'))?q.get('to'):'2024';
   prior=years.includes(q.get('from'))&&q.get('from')<year?q.get('from'):String(+year-1);
   order=['abs','up','down'].includes(q.get('order'))?q.get('order'):'abs';
 }
 if(ids.includes(x)){if(x!==id||tab==='map'){area=S[x].fips;system=''}id=x}
 const query=new URLSearchParams(params);
 if(tab==='markets')market.restore(query);
 if(tab==='map'&&D.counties[query.get('area')]){area=query.get('area');layer=['population','beds','degree','foreign'].includes(query.get('layer'))?query.get('layer'):'population';zoom=query.get('zoom')==='1'}
 if(tab==='compare'&&Object.hasOwn(metrics,query.get('metric'))){
   metric=query.get('metric');peer=['state','county','similar','system','saved','teaching'].includes(query.get('peer'))?query.get('peer'):'similar';
   owner=query.get('owner')==='same'?'same':'any';
 }
 showView();$('main').focus({preventScroll:true});window.scrollTo(0,0);
}
function shareFilters(){
 if(!/^https?:$/.test(location.protocol))return;
 if(tab!=='explore'){
   const selection=tab==='markets'?market.params():tab==='compare'?{peer,owner,metric}:tab==='map'?{area,layer,zoom:zoom?'1':'0'}:{};
   const params=new URLSearchParams(selection).toString();
   history.replaceState(null,'','#'+tab+'/'+id+(params?'?'+params:''));
   return;
 }
 const q=new URLSearchParams({county,payer:D.groups[payer]||'all',from:prior,to:year});
 if(order!=='abs')q.set('order',order);
 history.replaceState(null,'','#explore?'+q);
}
function suggest(){
 const q=$('find').value.toLowerCase().trim().replace(/^(?:pfi +)?0*(\d+)$/, '$1');
 const found=ids.filter(x=>q.split(/\s+/).every(w=>[S[x].name,S[x].city,S[x].county,S[x].system,x].join(' ').toLowerCase().includes(w))).sort((a,b)=>Number(b===q)-Number(a===q));
 $('suggest').hidden=!q;
 $('suggest').innerHTML=found.slice(0,10).map(x=>`<a href="#profile/${x}">${esc(S[x].name)}<small>${esc(S[x].county)} · PFI ${x}</small></a>`).join('')||'<p>No matching sites.</p>';
}
$('find').addEventListener('input',suggest);
$('find').addEventListener('keydown',e=>{if(e.key==='Enter'||e.key==='ArrowDown'){e.preventDefault();const a=$('suggest').querySelector('a');if(!$('suggest').hidden&&a){if(e.key==='Enter')a.click();else a.focus()}}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){$('suggest').hidden=true;const more=$('nav').querySelector('details');if(more)more.open=false}
 if(['Enter',' '].includes(e.key)&&e.target.matches?.('svg [data-do]')){e.preventDefault();e.target.dispatchEvent(new MouseEvent('click',{bubbles:true}))}});
document.addEventListener('change',e=>{
 const v=e.target.value,k=e.target.id;
 switch(k){
   case 'hospital':if(tab==='markets'){market.selectHospital(v);break}location.hash=tab+'/'+v;return;
   case 'county':county=v;break;
   case 'payer':payer=+v;break;
   case 'year':year=v;if(prior>=year)prior=String(+year-1);break;
   case 'prior':prior=v;break;
   case 'order':order=v;break;
   case 'peer':peer=v;break;
   case 'metric':metric=v;break;
   case 'owner':owner=v;break;
   case 'system':system=v;break;
   case 'area':area=v;break;
   case 'layer':layer=v;break;
   case 'radius':radius=+v;break;
   default:if(!market.set(k,v)&&!lab.set(k,v))return;
 }
 shareFilters();showView();
 if(k==='radius'&&$(k)?.closest?.('details'))$(k).closest('details').open=true;
 $(k)?.focus({preventScroll:true});
});
document.addEventListener('click',e=>{
 if(e.target!==$('find')){$('suggest').hidden=true;$('find').value=''}
 if(e.target.closest?.('.more')==null||e.target.closest?.('.more a')){const menu=$('nav').querySelector?.('.more');if(menu)menu.open=false}
 const action=e.target.closest('[data-do]')?.dataset.do;
 if(!action)return;
 const [key,x]=action.split(':');
 if(key==='retryView'){showView();return}
 if(market.act(key,x)||lab.act(key,x))return;
 if(key==='share'){
   if(!/^https?:$/.test(location.protocol)){notify('Open the published page to share a link.');return}
   shareFilters();
   if(!navigator.clipboard){notify('Copy the link from your address bar.');return}
   navigator.clipboard.writeText(location.href).then(()=>notify('Link copied with the current filters.'),
     ()=>notify('Copy the link from your address bar.'));
   return;
 }
 if(key==='watch'||key==='tray'){
  const list=key==='watch'?watch:tray;
  if(list.includes(x))list.splice(list.indexOf(x),1);else list.push(x);
  save(key,list);
 }else if(key==='bronx'){payer=D.groups.indexOf('Medicaid');county='Bronx';prior='2023';year='2024'}
 else if(key==='reset'){county='all';payer=-1;year='2024';prior='2023';order='abs'}
 else if(key==='county')area=x;
 else if(key==='zoom')zoom=!zoom;
 else if(key==='profile'){location.hash='profile/'+x;return}

 else if(key==='print'){window.print();return}
 else if(key==='export'){
   const pending=D.ensure?.('export'),token=revision;
   if(!pending){workbook();return}
   const btn=e.target.closest('[data-do]'),caption=btn.textContent;
   btn.disabled=true;btn.textContent='Checking filings…';
   pending.then(()=>{
     if(token===revision)workbook();
     else notify('Selection changed. Export again for the current view.');
   }).catch(()=>notify('Could not verify all financial years. Please retry.'))
     .finally(()=>{btn.disabled=false;btn.textContent=caption});
   return;
 }
 else if(key==='svg'){
  const svg=$('main').querySelector(tab==='markets'?'svg.flowMap':'svg');
  if(svg)download('NY-'+tab+'.svg',svg.outerHTML.replace('<title>','<style>'+document.querySelector('style').textContent+'</style><title>'),'image/svg+xml');
  return;
 }else if(key==='brief'){
   const el=$('brief').cloneNode(true);
   el.querySelectorAll('details').forEach(d=>d.open=true);
   download('NY-PFI-'+id+'.html','<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(S[id].name)+'</title><style>'+document.querySelector('style').textContent+'</style><main class="wrap"><h1>Inside New York Hospitals</h1>'+el.innerHTML+'</main></html>','text/html');return;
 }
 shareFilters();
 const scroller=e.target.closest('.scroll'),pos=scroller?.scrollTop;
 showView();
 const next=Array.from(document.querySelectorAll('[data-do]')).find(a=>a.dataset.do===action);
 if(next){if(pos&&next.closest('.scroll'))next.closest('.scroll').scrollTop=pos;next.focus({preventScroll:true})}
});
window.addEventListener('hashchange',route);
route();
}
