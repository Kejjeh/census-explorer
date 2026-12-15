'use strict';
function splitChange(initial,final,n0,n1){
  if(![initial,final,n0,n1].every(Number.isFinite)||n0<=0||n1<=0)return null;
  const volume=Math.round((n1-n0)*initial/n0);
  return [initial,volume,final-initial-volume,final];
}
function acuteStats(records){
  const unique=new Map(),conflicts=new Set(),rates=[];
  let repeated=0;
  for(const r of records){
    const day=r.as_of_date.slice(0,10);
    const pair=[r.total_staffed_acute_care,r.total_staffed_acute_care_1]
      .map(v=>v==null||String(v).trim()===''||!Number.isFinite(+v)?null:+v);
    if(unique.has(day)){
      if(unique.get(day).some((n,i)=>pair[i]!==n))conflicts.add(day);
      else repeated++;
    }else unique.set(day,pair);
  }
  for(const [day,[a,b]] of unique)if(!conflicts.has(day)&&a>0&&b!==null&&b>=0)rates.push([day,100*b/a]);
  rates.sort((a,b)=>a[0].localeCompare(b[0]));
  const v=rates.map(r=>r[1]).sort((a,b)=>a-b);
  const mid=v.length? (v[Math.floor((v.length-1)/2)]+v[Math.floor(v.length/2)])/2:null;
  return {rates,median:mid,high:v.filter(n=>n>=90).length,conflicts:conflicts.size,repeated};
}
function encounterCells(row){
  const fields=['total_ed_encounters','treat_and_release_ed','ed_encounters_requiring','ed_encounters_admitted_as'];
  const cells=fields.map(k=>row[k]==null||String(row[k]).trim()===''||!Number.isSafeInteger(+row[k])||+row[k]<0?null:+row[k]);
  if(cells[0]==null||cells[0]<11)return fields.map(()=>null);
  for(let i=1;i<4;i++)if(cells[i]>0&&cells[i]<11)cells[i]=null;
  if(cells.filter(n=>n===null).length===1){
    const other=cells.slice(1).filter(n=>n>0);
    if(other.length)cells[cells.indexOf(Math.min(...other),1)]=null;
    else cells[0]=null;
  }
  return cells;
}
function observedExpected(rows,id){
  const cells=new Map(), sites=new Map();
  for(const r of rows){
    const [pfi,,code,,sev,,rawN,,,rawCost]=r,n=+rawN,c=+rawCost;
    if(!(n>=11&&c>0&&Number.isFinite(c)&&code&&sev))continue;
    const k=JSON.stringify([code,sev]);
    const cell=cells.get(k)||{n:0,cost:0,sites:new Set()};
    if(cell.sites.has(pfi))throw Error('Duplicate hospital and case group.');
    cell.sites.add(pfi);cell.n+=n;cell.cost+=c*n;cells.set(k,cell);
    if(!sites.has(pfi))sites.set(pfi,[]);
    sites.get(pfi).push({n,c,k});
  }
  let actual=0,expected=0,total=0,eligible=0,groups=0;
  for(const {n,c,k} of sites.get(id)||[]){
    eligible+=n;
    const b=cells.get(k);
    if(b.sites.size<4)continue;
    actual+=c*n;expected+=n*(b.cost-c*n)/(b.n-n);total+=n;groups++;
  }
  return {total,eligible,actual,expected,groups,index:expected>0?100*actual/expected:null};
}
function makeAnalysis(ui){
 const {D,S,ids,focus,active,button,controls,select,table,link,tile,stats,info,note,panel,head,pickSite,render,share,
  filing,cms,trend,both,download,scopeCount}=ui;
 const labs=D.lab, bySource=labs.tables, cache=new Map(),jobs={},errors={};
 const pfiPlans=new Set('1 2 4 5 12 37 39 42 43 58 66 85 98 102 111 116 118 128 135 146 158 165 170 174 180 181 192 207 208 210 213 216 218 245 267 280 292 303 306 309 324 330 339 340 362 367 377 379 383 393 397 401 409 411 412 413 471 482 484 490 511 513 518 527 528 541 550 551 552 563 574 581 583 589 628 630 635 636 671 676 678 694 699 704 708 718 727 739 746 752 755 756 775 776 779 15684 804 812 815 818 829 831 848 858 866 870 873 885 889 891 895 896 913 924 925 938 943 968 971 977 989 1002 1005 10139 10216 1028 10355 1039 1045 1046 1047 1061 1072 1097 1098 1099 1117 1122 1124 1129 1133 1138 1139 1158 1164 1165 1168 1169 1172 1175 1176 1178 1185 1186 1286 1288 1293 1294 1301 1304 1305 1306 1309 1318 1320 1324 1437 1438 1445 1446 1447 1450 1453 1454 1456 1458 1460 1463 1464 1466 1469 1486 15478 15485 15620 1626 1628 1629 1630 1633 1635 1637 1638 1639 1692 1723 1737 1738 1740 3058 3067 3975 8554 9691 9700 9753'.split(' '));
 const planURL='https://www.health.ny.gov/facilities/hospital/staffing_plans/';
 const cmsIDs=[...new Set(ids.map(i=>S[i].ccn).filter(Boolean))];
 const reportIds=cmsIDs.map(k=>ids.find(i=>S[i].ccn===k)).filter(x=>cms(x).id);
 const textLink=(url,label)=>`<a href="${esc(url)}" target="_blank" rel="noopener">${esc(label)} ↗</a>`;
 const num=v=>v!==''&&v!=null&&Number.isFinite(+v)?+v:null;
 const median=vals=>benchmark(null,vals).median;
 const pp=n=>fmt(n,1)+' pp';
 const delta=(a,b,fn=fmt)=>available(a)&&available(b)?diff(b-a,fn):'—';
 const date=()=>new Date().toISOString().slice(0,10);
 async function read(key,y){
   const part=bySource[key][y],u='data/hospitals/peers/'+part.file;
   const response=await fetch(location.protocol==='file:'?'https://kejjeh.github.io/census-explorer/'+u:u,{credentials:'omit'});
   if(!response.ok)throw Error('Table unavailable ('+response.status+').');
   const buf=await response.arrayBuffer();
   const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buf)),v=>v.toString(16).padStart(2,'0')).join('');
   if(digest!==part.sha256)throw Error('Release mismatch. Refresh the page.');
   const a=JSON.parse(new TextDecoder().decode(buf)),rows=a.rows||a;
   if(rows.length!==part.rows)throw Error('Unexpected row count.');
   if(a.dicts)for(const [i,dict] of Object.entries(a.dicts))for(const r of rows)r[i]=dict[r[i]];
   return rows;
 }
 async function socrata(code,query){
   const r=await fetch('https://health.data.ny.gov/resource/'+code+'.json?'+new URLSearchParams(query),
     {credentials:'omit',signal:AbortSignal.timeout(90000)});
   if(!r.ok)throw Error('NYSDOH returned '+r.status);
   const a=await r.json();
   if(!Array.isArray(a)||!a.length||a.length>=+query.$limit)throw Error('Incomplete state response.');
   return a;
 }
 async function job(k,run){
   if(jobs[k])return;
   jobs[k]=true;delete errors[k];render();
   try{cache.set(k,await run())}catch(e){errors[k]=e.message}
   finally{jobs[k]=false;render()}
 }
 const load=(k,t)=>jobs[k]?'<span role="status">Checking records…</span>':button('lab:'+k,t,'primary')+(errors[k]?note('Unable to verify. '+esc(errors[k])):'');
 function bridge(list,a,b,index,title){
   if(index<0||!list.length)return '';
   const paired=changes(list,D.mix,a,b,index);
   const n0=sum(paired.map(r=>D.mix[a][r.id][0])),n1=sum(paired.map(r=>D.mix[b][r.id][0]));
   const vals=splitChange(sum(paired.map(r=>r.before)),sum(paired.map(r=>r.after)),n0,n1);
   if(!vals)return note('Matched volume and payer totals are needed to separate the change.');
   const [start,v,m,end]=vals;
   const levels=[start,start+v,end],hi=Math.max(...levels),lo=Math.min(...levels);
   const scale=n=>145-(n-lo)/Math.max(1,hi-lo)*90;
   const labels=[a,'Volume','Payer mix',b];
   const chart=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 200" class="bridge" role="img" aria-label="${esc(title)} volume and mix bridge"><title>${esc(title)} · ${a} to ${b}</title>`+vals.map((n,i)=>{
     const x=30+i*148,from=i===1?start:i===2?start+v:null,to=[start,start+v,end,end][i],y=scale(to);
     const y0=available(from)?scale(from):165,top=Math.min(y,y0),fill=i===0||i===3?'#163e53':n>=0?'#08786a':'#ba5031';
     return `<g tabindex="0" role="button" data-do="step:${i}"><title>${labels[i]} · ${fmt(n)}</title><rect x="${x}" width="88" y="${top}" height="${Math.max(2,Math.abs(y0-y))}" rx="3" fill="${fill}"/><text x="${x+44}" y="${top-10}" text-anchor="middle">${i===0||i===3?fmt(n):sign(n)}</text><text x="${x+44}" y="187" text-anchor="middle">${labels[i]}</text>${i<3?`<path d="M${x+88} ${y}h60" stroke="#829396" stroke-dasharray="3 3"/>`:''}</g>`;
   }).join('')+'</svg>';
   const explanations=[fmt(start)+' of '+fmt(n0)+' discharges in '+a+' had '+title+' as the primary payer.',
     'Holding the '+a+' share at '+percent(pct(start,n0))+', total volume changed by '+sign(n1-n0)+'. That accounts for '+sign(v)+' '+title+' discharges.',
     'At '+b+' volume, the share change accounts for '+sign(m)+' discharges. This is an arithmetic allocation, not a causal estimate.',
     fmt(end)+' of '+fmt(n1)+' discharges in '+b+' had '+title+' as the primary payer.'];
   return panel(esc(title)+' · what changed?',note(paired.length+' matched sites · '+percent(pct(start,n0))+' to '+percent(pct(end,n1))+' · '+delta(pct(start,n0),pct(end,n1),pp))+
     both(chart,`<div><p><strong>${sign(v)} from volume</strong> and <strong>${sign(m)} from payer mix</strong> explain the net change of ${sign(end-start)} discharges.</p>${info(esc(explanations[step]))}${note('Select a bar for its calculation. The chart shows a magnified range. Effects are rounded to reconcile.')}</div>`));
 }
 let step=1,days='30',edMeasure='OP_18b',word='',costYear='2021',drg='720',sev='3',projectPeriod='2026',eventScope='site';
 const planKeys=['prices','prices_southampton','prices_eastern'];
 const priceNames=['University Hospital','Southampton','Eastern Long Island'];
 const label=p=>p.split(' | ').slice(1).join(' | ');
 const plans=Object.keys(bySource.prices).map(label).filter(p=>planKeys.every(k=>Object.keys(bySource[k]).some(y=>label(y)===p)));
 let plan=plans.find(p=>p==='Aetna PPO | Medicare Advantage')||plans[0],code='470',kind='MS-DRG',setting='inpatient';
 function summary(x){
   const s=S[x],record=filing(x,'2024'),old=filing(x,'2023'),r=changes([x],D.mix,'2023','2024',-1)[0];
   const rates=ids.filter(k=>S[k].fips===s.fips).map(k=>ui.mShare(k,'2024')).filter(available);
   const part=ui.mShare(x,'2024'),mid=median(rates);
   const earnings=available(record.result)&&available(old.result)?' Patient service income changed by '+sign(record.result-old.result,short)+' across the filing certificate.':'';
   return `<section class="headline"><div class="eyebrow">2024 in brief</div><p>${r?'Discharges '+(r.delta>0?'rose by '+fmt(r.delta):r.delta<0?'fell by '+fmt(-r.delta):'held steady')+' versus 2023. ':'No matched 2023–24 discharge pair. '}${available(part)&&available(mid)&&rates.length>1?'Medicaid share was '+percent(part)+' compared with a '+percent(mid)+' county median across '+rates.length+' reporting sites. ':''}${earnings}</p>
   <div class="actions"><a href="#markets/${x}">Patient flows</a><a href="#ed/${x}">Emergency care</a><a href="#workforce/${x}">Staffing</a><a href="#timeline/${x}">History</a><a href="#costs/${x}">Case costs</a></div></section>`;
 }
 function card(x){
   const s=S[x],f=filing(x,'2024'),c=cms(x);
   const statsArr=[['2024 discharges',D.mix['2024'][x]?.[0],fmt,'PFI'],['Medicaid share',ui.mShare(x,'2024'),percent,'PFI'],
    ['Service margin',pct(f.result,f.net),percent,'ICR'],['ED time',labs.ed[s.ccn]?.OP_18b?.[0],v=>fmt(v)+(available(v)?' min':''),'CCN'],
    ['Current ratio',ratio(c.current,c.due),v=>fmt(v,2),'CCN']];
   return `<section class="score"><div class="eyebrow">PFI ${x} · ${esc(s.county)}</div><h3>${link(x)}</h3>${trend('Annual discharges',Object.keys(D.mix).map(y=>[y,D.mix[y][x]?.[0]]))}${statsArr.map(([k,v,fn,l])=>`<div class="row"><span>${k} <small>${l}</small></span><b>${fn(v)}</b></div>`).join('')}</section>`;
 }
 function scorecards(list){
   if(list.length<2)return '';
   return `<h2>Side by side</h2>${note('ED time uses the 2025 CMS OP_18b median. Financial results cover each 2024 filing. Shared providers may repeat across site cards.')}<div class="scoregrid">${list.map(card).join('')}</div>`;
 }
 function financeBridge(x){
   const a=filing(x,'2023'),b=filing(x,'2024');
   if(![a.result,b.result,a.net,b.net,a.expense,b.expense].every(available))return '';
   const rev=b.net-a.net,expense=a.expense-b.expense,residual=b.result-a.result-rev-expense;
   return info('From 2023 to 2024, net patient revenue changed by '+diff(rev,money)+' and operating expenses changed by '+diff(-expense,money)+'. The reported patient service result changed by '+diff(b.result-a.result,money)+'.'+(residual?' Other differences in reported lines account for '+sign(residual,money)+'.':''));
 }
 const measures=[['OP_18b','Excluding transfers and mental health'],['OP_18a','All visits'],['OP_18c','Psychiatric / mental health'],['OP_18d','Transfers']];
 const edRows=x=>(cache.get('ed')||[]).filter(r=>String(+r.facility_id)===x&&/^Q[1-4]$/.test(r.quarter))
   .sort((a,b)=>String(b.year+b.quarter).localeCompare(a.year+a.quarter));
 function emergency(){
   const x=focus(),s=S[x],ccn=s.ccn,v=labs.ed[ccn]?.[edMeasure],providers=cmsIDs.filter(k=>labs.ed[k]?.[edMeasure]);
   const med=median(providers.map(k=>labs.ed[k][edMeasure][0]));
   const rows=edRows(x),beds=cache.get('beds');
   const cap=beds?acuteStats(beds.rows.filter(r=>String(+r.facility_pfi)===x&&r.as_of_date.slice(0,10)>=beds.start[days])):null;
   const admissions=rows.map(r=>{
     const cells=encounterCells(r);
     return [esc(r.year)+' · '+esc(r.quarter),...cells.map(v=>fmt(v)),percent(pct(cells[3],cells[0]))];
   });
   return head('Emergency care & capacity',esc(s.name),'Compare visit duration, quarterly dispositions and staffed adult acute care beds. Each source has a different reporting window.')+
    controls(pickSite(),select('edMeasure','2025 CMS population',measures,edMeasure),button('share','Copy link'))+
    stats(tile('Median ED visit',v?fmt(v[0])+' min':'—',v?fmt(v[1])+' sampled visits':'No published value'),
      tile('NY median',available(med)?fmt(med,1)+' min':'—',providers.length+' linked providers'),
      tile('Latest ED quarter',admissions[0]?.[1]??'—',rows.length?esc(rows[0].year+' · '+rows[0].quarter):'Load quarterly data below'),
      tile('Median occupancy',percent(cap?.median),days+' days · '+(cap?cap.rates.length+' reported':'Load capacity below')))+
    note('CMS '+edMeasure+' · CCN '+esc(ccn||'unlinked')+' covers '+scopeCount('ccn',ccn)+' linked sites. Duration is time spent in the ED. It is not time until first clinician contact or a live wait estimate. State comparison is the unweighted median of linked provider medians.')+
    panel('Quarterly ED activity',`<div class="actions">${load('ed','Load NY encounters') }${textLink('https://health.data.ny.gov/d/5gzv-zv2z','NYSDOH')}</div>`+
      note('PFI '+x+' · Admissions divided by all ED encounters. Annual totals are excluded. Dashes include missing, suppressed, small and complementary cells. '+(cache.has('ed')?'Retrieved '+date()+'.':'Loads statewide counts by facility and quarter.'))+
      (cache.has('ed')?table(['Quarter','Encounters','Released','Surgery','Admitted','Admit rate'],admissions):''))+
    panel('Adult acute occupancy',controls(select('days','Window',[['30','30 days'],['90','90 days']],days),load('beds','Load NY capacity'),textLink(D.capacity.landing,'NYSDOH'))+
     note('One-hour snapshots of occupied beds divided by staffed adult acute beds. Missing, zero-capacity and conflicting days are excluded. Identical counts are used once. These figures cannot show current availability.')+
     (cap&&(cap.repeated||cap.conflicts)?note(cap.repeated+' repeated rows and '+cap.conflicts+' conflicting days excluded for this hospital.'):'')+
     (cap?.rates.length?stats(tile('Median',percent(cap.median),days+'-day window'),tile('At least 90% occupied',cap.high+' days','Descriptive threshold'),tile('Coverage',cap.rates.length+' / '+days,'Through '+esc(beds.end)))+
       trend('Adult bed occupancy',Array.from({length:+days},(_,i)=>{const y=offset(beds.end,i+1-days);return [y,cap.rates.find(r=>r[0]===y)?.[1]]}),percent,'Date'):beds?info('No valid occupancy reports in this window.'):'') )+
    panel('2025 reported visit duration',table(['Representative hospital','CCN','Minutes','Sample'],providers.sort((a,b)=>labs.ed[a][edMeasure][0]-labs.ed[b][edMeasure][0]).map(k=>[link(ids.find(i=>S[i].ccn===k),'ed'),k,...labs.ed[k][edMeasure].map(n=>fmt(n))]))+textLink(labs.links.timely,'CMS source'));
 }
 function offset(day,n){return new Date(Date.parse(day+'T00:00:00Z')+86400000*n).toISOString().slice(0,10)}
 async function getBeds(){
   const [meta]=await socrata('2dbc-sqe7',{'$select':'max(as_of_date) as latest','$limit':2});
   const end=meta.latest.slice(0,10),start={30:offset(end,-29),90:offset(end,-89)};
   const rows=await socrata('2dbc-sqe7',{'$select':'facility_pfi,as_of_date,total_staffed_acute_care,total_staffed_acute_care_1',
     '$where':`as_of_date between '${start[90]}T00:00:00.000' and '${end}T00:00:00.000'`,'$order':'facility_pfi,as_of_date','$limit':50000});
   if(rows.some(r=>!/^\d{4}-\d{2}-\d{2}/.test(r.as_of_date)))throw Error('Unrecognized snapshot date.');
   return {end,start,rows};
 }

 const gov='https://www.governor.ny.gov/news/';
 const awardSources=[
   gov+'governor-hochul-announces-200-million-expand-emergency-departments-queens-and-rochester',
   gov+'governor-hochul-unveils-transformative-investments-seven-hospitals-and-health-care',
   gov+'making-investments-bronx-governor-hochul-announces-support-new-safety-net-hospital-partnership',
   gov+'governor-hochul-announces-137-million-awarded-expand-and-improve-inpatient-psychiatric-units'
 ];
 const ledger=[
   ['2023-02-28','1629','Emergency department expansion',150000000,0],
   ['2023-02-28','413','Emergency department expansion',50000000,0],
   ['2025-01-17','1629','Queens cancer center partnership',188000000,1],
   ['2025-01-30','1176','SBH, Cityblock and Union Community Health Center partnership',142000000,2],
   ...[['676','Facility upgrades',616200],['411','Outdoor therapeutic space',547183],['895','Accessible outdoor space',204660],
   ['1630','24-bed adolescent unit',4900000],['1169','Outdoor space',762731],['1168','Comfort room and renovations',649113],
   ['1626','Rooftop recreation area',750000],['1454','Outdoor recreation space',750000],['210','Recreation space and solarium',750000]]
   .map(([i,t,n])=>['2026-04-30',i,'Inpatient psychiatry · '+t,n,3])
 ];
 function aid(){
   const x=focus(),s=S[x],h=cms(x);
   const ratios=reportIds.map(i=>pct(cms(i).medicaid,cms(i).npr)).filter(available);
   const local=ledger.filter(r=>r[1]===x);
   return panel('Financial sustainability · FY 2024',note('CCN '+esc(s.ccn||'unlinked')+' · '+scopeCount('ccn',s.ccn)+' linked sites. Amounts are drawn from one provider report.')+
    stats(tile('Current ratio',fmt(ratio(h.current,h.due),2),'Current assets / liabilities'),tile('Net income',short(h.income),'All reported activities'),
    tile('Cash',short(h.cash),'On hand and in banks'),tile('Medicaid ratio',percent(pct(h.medicaid,h.npr)),percent(median(ratios))+' linked median · n = '+ratios.length))+
    note('These are separate indicators. Liquidity, payment timing, investment income and changes in classification can affect interpretation. No solvency grade is assigned.'))+
    panel('State investment ledger',note('Selected state announcements, 2023–26. '+local.length+' match '+esc(s.name)+'. Partnership ceilings and capital awards are separate from recorded revenue. Receipts and annual recognition have not been established.')+
    table(['Hospital and purpose','Announcement','Stage','Amount'],[...local,...ledger.filter(r=>r[1]!==x)].map(([day,i,label,n,k])=>[
      link(i,'funding')+'<small>'+esc(label)+'</small>',textLink(awardSources[k],day),k===1||k===2?'Preliminary ceiling':'Award',money(n)]))+
    note('The ledger is a selected sample. No row means unverified coverage, not zero funding. DSH, IME and directed payments are not additive to these amounts.'));
 }
 function workforce(){
   const x=focus(),s=S[x],h=cms(x),plans=pfiPlans.has(x);
   const salaryShare=i=>pct(cms(i).salary,cms(i).expense);
   return head('Workforce','Staffing and labor costs','Compare FY 2024 payroll measures with 2026–27 site staffing plans. Each period and reporting unit is shown separately.')+
    controls(pickSite(),button('share','Copy link'))+
    panel(esc(s.name),note('Provider '+esc(s.ccn||'unlinked')+' · '+scopeCount('ccn',s.ccn)+' linked sites · '+esc(h.start||'')+' – '+esc(h.end||''))+
    stats(tile('Payroll FTEs',fmt(h.fte,1),'Full-time equivalents'),tile('Resident FTEs',fmt(h.residents,1),'Interns and residents'),
      tile('Salaries',short(h.salary),'Worksheet A'),tile('Salary / expense',percent(salaryShare(x)),'Total operating expense'))+
    `<div class="actions">${plans?textLink(planURL+'docs/'+x.padStart(4,'0')+'.pdf','Open normalized staffing plan'):note('No verified normalized plan for this site.')}${textLink(planURL,'State plan directory')}</div>`+
    note('NYSDOH plans are targets. Payroll FTEs cover multiple occupations and cannot establish bedside nurse ratios or compliance.'))+
    panel('Provider comparison',note('One unique report per linked CCN. A representative site opens its profile. The payroll ratio excludes additional wage-related costs.')+
    table(['Reporting provider','CCN','FTEs','Residents','Salaries','% of expense'],reportIds.slice().sort((a,b)=>(salaryShare(b)||0)-(salaryShare(a)||0)).map(i=>{
      const h=cms(i);return [`<a href="#workforce/${i}">${esc(h.name)}</a>`,h.ccn,fmt(h.fte,1),fmt(h.residents,1),short(h.salary),percent(salaryShare(i))];
    })));
 }
 function timeline(){
   const x=focus(),s=S[x],all=eventScope==='all';
   const events=[];
   const add=(day,i,kind,what,src)=>{if(all||i===x)events.push([day,i,kind,what,src])};
   const usDate=d=>/^\d\d\/\d\d\/\d{4}$/.test(d)?d.slice(6)+'-'+d.slice(0,2)+'-'+d.slice(3,5):d;
   for(const i of ids){
     const h=S[i];
     if(h.opened)add(h.opened,i,'HFIS opening',esc(h.name), 'https://health.data.ny.gov/d/vn5v-hh5r');
     let last=null;
     for(const [y,r] of Object.entries(h.history)){
       if(last&&r[0]&&last[0]&&r[0]!==last[0])add(y,i,'Affiliation changed',esc(last[1])+' → '+esc(r[1]),D.systemSources[y].url);
       last=r;
     }
   }
   add('2023-10-29','15478','ED closures & transfer','Emergency services at St. Elizabeth and St. Luke’s transferred to Wynn Hospital in Utica.','https://www.mvhealthsystem.org/press/important-public-information-for-wynn-hospital-opening/');
   for(const [day,i,label,n,k] of ledger)add(day,i,k===1||k===2?'Preliminary ceiling':'Capital award',esc(label)+' · '+money(n),awardSources[k]);
   const projects=cache.get('timeline'+projectPeriod);
   if(projects){
     for(const r of projects.projects) add(usDate(r[5]),r[0],'CON · '+esc(r[3]),esc('Project '+r[2]+' · '+(r[6]||r[7]||r[1]))+'<small>Proposed cost '+money(num(r[4]))+'</small>',labs.links.projects);
     for(const r of projects.changes){
       if(!all&&(!s.ccn||![r[0],r[2]].includes(s.ccn)))continue;
       const i=all?ids.find(i=>S[i].ccn===r[0]):x;
       add(usDate(r[5]),i,esc(r[4]),esc(r[3]+' → '+r[1])+'<small>Medicare providers '+esc(r[2]+' → '+r[0])+'</small>',labs.links.changes);
     }
   }
   events.sort((a,b)=>String(b[0]).localeCompare(String(a[0])));
   return head('Service history','Openings, transitions and investment','Review events alongside activity. A filing date, approval, project cost or change of system does not establish a completed expansion or closure.')+
    controls(pickSite(),select('eventScope','Coverage',[['site','Focus hospital'],['all','Statewide']],eventScope),select('projectPeriod','CON status year',Object.keys(bySource.projects).filter(k=>/^\d{4}$/.test(k)).reverse(),projectPeriod),load('timeline'+projectPeriod,'Load projects & mergers'))+
    (!all?both(panel('Annual discharges',trend('Discharges',Object.keys(D.mix).map(y=>[y,D.mix[y][x]?.[0]]))),panel('Patient service income',trend('Patient income',Object.keys(D.icr).map(y=>[y,filing(x,y).result]),short))):'')+
    panel(events.length+' dated records',note('Includes current site openings, selected closure and funding events, and linked changes in AHRQ system IDs. '+(projects?'Includes the selected year of NY project statuses and the September 2026 CMS transaction file.':'Load the NY project year and CMS transaction file for more events.'))+
      table(['Event and facility','Date','Evidence'],events.map(([day,i,kind,what,url])=>[`<b>${kind}</b> · ${S[i]?link(i,'timeline'):'Provider record'}<small>${what}</small>`,esc(day),textLink(url,'Source')])))+
     note('Historical successor and closure coverage is partial. The registry follows active sites. CMS transaction links are provider-level.');
 }
 const years=Object.keys(bySource.costs).sort().reverse();
 function costs(){
   const x=focus(),rows=cache.get('costs'+costYear),s=S[x];
   const intro=head('Cost benchmarking','Compare the cost of similar stays','Compare hospitals within one year, APR-DRG and severity. The statewide table contains selected historical releases through 2021.')+
     controls(pickSite(),select('costYear','Cost year',years,costYear),load('costs'+costYear,'Load case groups'),textLink(labs.links.costs,'NYSDOH'));
   if(!rows)return intro+info('Load a verified annual table to calculate the case-mix index and compare a specific diagnosis group. The 2021 file is about 8 MB.');
   const choices=new Map(rows.map(r=>[r[2],r[3]]));
   if(!choices.has(drg))drg=choices.keys().next().value;
   const levels=new Map(rows.filter(r=>r[2]===drg).map(r=>[r[4],r[5]]));
   if(!levels.has(sev))sev=levels.keys().next().value;
   const list=rows.filter(r=>r[2]===drg&&r[4]===sev&&+r[6]>=11&&num(r[9])>0).sort((a,b)=>+a[9]-b[9]);
   const group=observedExpected(rows,x);
   const here=list.find(r=>r[0]===x);
   return intro+panel('Case-mix index · '+esc(s.name),stats(tile('Cost index',fmt(group.index,1),'100 = expected'),tile('Observed / stay',money(ratio(group.actual,group.total)),'Weighted mean'),tile('Expected / stay',money(ratio(group.expected,group.total)),'Other hospitals'),tile('Stays included',fmt(group.total),fmt(group.eligible)+' eligible at site'))+
     note('For each APR-DRG and severity cell, the reference is the discharge-weighted mean at all other reporting facilities. Weight those rates by this site’s case counts. At least three other hospitals and 11 stays per contributing cell are required. This adjusts only for these groups, not all clinical differences.'))+
     controls(select('drg','APR-DRG',Array.from(choices,([k,v])=>[k,k+' · '+v]).sort(),drg),select('sev','Severity',Array.from(levels).sort(),sev))+
     panel('Matched group · '+esc(choices.get(drg)),note((here?'Focus mean '+money(num(here[9])):'Focus not reported in the eligible group')+' · Median of facility means '+money(median(list.map(r=>num(r[9]))))+' · '+list.length+' reporting facilities')+
     table(['Facility','Stays','Mean cost','Median cost','Mean charge'],list.map(r=>[S[r[0]]?link(r[0],'costs'):esc(r[1]),fmt(+r[6]),money(num(r[9])),money(num(r[7])),money(num(r[10]))]))+
     note('Cost estimates and billed charges are separate from negotiated prices and patient responsibility. The full source may include historical facilities outside the current directory.'));
 }
 function prices(){
   const set=cache.get('price'+plan);
   const intro=head('Price transparency pilot','Negotiated rates at three hospitals','Compare University Hospital, Southampton and Eastern Long Island. These three Stony Brook sites report separate price files under one Medicare provider.')+
    controls(select('plan','Payer and plan',plans,plan),load('price'+plan,'Load three price files'))+
    note('Only exact shared payer and plan labels are listed. Benefits and networks can still differ. Charges, negotiated dollars, percentages and formulas are distinct. These are not patient out-of-pocket estimates.');
   if(!set)return intro+info('Start with Aetna PPO | Medicare Advantage and inpatient MS-DRG 470. Select a plan before loading the three published files.');
   const kinds=[...new Set(set.flatMap(o=>o.rows.map(r=>r[3])))].filter(Boolean).sort();
   const settings=[...new Set(set.flatMap(o=>o.rows.map(r=>r[6])))].filter(Boolean).sort();
   const hits=set.map(o=>({...o,items:o.rows.filter(r=>r[3]===kind&&r[6]===setting&&r[4]===code)}));
   const keys=new Map();
   hits.forEach((o,i)=>o.items.forEach(r=>{
     const key=JSON.stringify([r[7],r[8]]);
     if(!keys.has(key))keys.set(key,[[],[],[]]);
     keys.get(key)[i].push(r);
   }));
   return intro+controls(select('kind','Code type',Array.from(new Set([kind,...kinds])),kind),select('setting','Setting',Array.from(new Set([setting,...settings])),setting),
     `<label>Exact billing code<input id="billCode" value="${esc(code)}" maxlength="40"></label>`,button('lab:find','Find rates'))+
    (keys.size?[...keys.values()].map(matches=>{
      const first=matches.flat()[0];
      return panel(esc(first[5]),note(esc(kind+' '+code+' · '+setting+' · modifier '+(first[7]||'none')+' · '+first[8]))+
      table(['Hospital and file date','Negotiated $','Rate %','Cash','Gross'],matches.flatMap((arr,i)=>arr.length?arr.map(r=>[
       textLink(labs.links[planKeys[i]],priceNames[i])+'<small>'+esc(hits[i].date)+(r[11]?' · '+esc(r[11]):'')+'</small>',available(num(r[9]))?'$'+fmt(num(r[9]),2):'—',percent(num(r[10])),money(num(r[12])),money(num(r[13]))]):[[priceNames[i],'No row','—','—','—']])));
    }).join(''):info('No exact row for this selection. Try another code or choose from the examples below.'))+
    panel('Available codes',note('Sample of up to 30 codes in the selected setting and code type.')+
     `<div class="actions">${[...new Set(set.flatMap(o=>o.rows.filter(r=>r[3]===kind&&r[6]===setting).map(r=>r[4])))].filter(k=>/^[\w.-]+$/.test(k)).slice(0,30).map(k=>button('bill:'+k,k)).join('')}</div>`);
 }

 function workforceSet(i){
   const h=cms(i);return [h.ccn,h.name,h.id,h.fte,h.residents,h.salary,h.expense,pct(h.salary,h.expense),h.medicaid,h.npr,h.dsh,h.ime];
 }
 function extraSheets(chosen){
   const providers=[...new Set(chosen.map(i=>S[i].ccn))].filter(Boolean).map(k=>chosen.find(i=>S[i].ccn===k));
   return {Operations:[['PFI','Name','2023 stays','2024 stays','Medicaid volume effect','Medicaid mix effect','HFIS opening','CCN','ED visit median (minutes, OP_18b, 2025)'],...chosen.map(x=>{
     const a=D.mix['2023'][x],b=D.mix['2024'][x],vals=splitChange(usingPayer(a,2),usingPayer(b,2),a?.[0],b?.[0]);
     return [x,S[x].name,a?.[0],b?.[0],vals?.[1],vals?.[2],S[x].opened,S[x].ccn,labs.ed[S[x].ccn]?.OP_18b?.[0]];
   })],Workforce:[['CCN','Provider','Report','Payroll FTE','Residents','Salaries','Expense','Salary share (%)','Medicaid','NPR','DSH','IME'],...providers.filter(i=>cms(i).id).map(workforceSet)],
   Awards:[['Date','PFI','Purpose','Amount','Stage','Source'],...ledger.filter(r=>chosen.includes(r[1])).map(([day,i,t,n,k])=>[day,i,t,n,k===1||k===2?'Preliminary ceiling':'Award',awardSources[k]])]};
 }
 function set(k,v){
   switch(k){
    case 'days':days=v;break;
    case 'edMeasure':edMeasure=v;break;
    case 'eventScope':eventScope=v;break;
    case 'projectPeriod':projectPeriod=v;break;
    case 'costYear':costYear=v;break;
    case 'drg':drg=v;break;
    case 'sev':sev=v;break;
    case 'plan':plan=v;break;
    case 'kind':kind=v;break;
    case 'setting':setting=v;break;
    case 'billCode':code=v.trim().toUpperCase();break;
    default:return false;
   }
   return true;
 }
 function act(k,v){
   if(k==='step')step=+v;
   else if(k==='bill')code=v;
   else if(k!=='lab')return false;
   else if(v==='ed')job(v,async()=>{
     const data=await socrata('5gzv-zv2z',{'$select':'year,quarter,facility_id,total_ed_encounters,treat_and_release_ed,ed_encounters_requiring,ed_encounters_admitted_as','$limit':50000});
     const seen=new Set();
     for(const r of data){
       const key=[r.facility_id,r.year,r.quarter].join('/');
       if(seen.has(key)&&r.facility_id)throw Error('Duplicate PFI-quarter. Review the state extract.');
       seen.add(key);
     }
     return data;
   });
   else if(v==='beds')job(v,getBeds);
   else if(v==='timeline'+projectPeriod){
     const y=projectPeriod;
     job(v,async()=>({projects:await read('projects',y),changes:await read('changes',Object.keys(bySource.changes)[0])}));
   }else if(v==='costs'+costYear){
     const y=costYear;for(const k of cache.keys())if(k.startsWith('costs'))cache.delete(k);
     job(v,()=>read('costs',y));
   }else if(v==='price'+plan){
     const chosen=plan;for(const k of cache.keys())if(k.startsWith('price'))cache.delete(k);
     job(v,()=>Promise.all(planKeys.map(async k=>{
        const y=Object.keys(bySource[k]).find(y=>label(y)===chosen);
        return {date:y.split(' | ')[0],rows:await read(k,y)};
     })));
   }else if(v==='find')code=document.getElementById('billCode').value.trim().toUpperCase();
   render();return true;
 }
 return {emergency,costs,prices,timeline,workforce,summary,scorecards,financeBridge,aid,bridge,set,act,extraSheets};
}
