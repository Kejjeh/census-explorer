'use strict';
(()=>{
const $=k=>document.getElementById(k),root=typeof document==='undefined'?null:$('panel'),finite=Number.isFinite;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=(n,d=0)=>finite(n)?n.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
const cash=n=>!finite(n)?'—':(n<0?'−':'')+'$'+(Math.abs(n)>=1e9?num(Math.abs(n)/1e9,2)+'B':Math.abs(n)>=1e6?num(Math.abs(n)/1e6,1)+'M':num(Math.abs(n)));
const decimal=v=>v!==0&&Math.abs(v)<.0001?v.toExponential(1):num(v,v!==0&&Math.abs(v)<.05?Math.max(2,1-Math.floor(Math.log10(Math.abs(v)))):1);
const pct=v=>finite(v)?decimal(v*100)+'%':'—';
const signed=(x,format=num)=>finite(x)?(x>0?'+':'')+format(x):'—';
const pp=v=>finite(v)?signed(v,x=>decimal(100*x))+' pp':'—';
const diff=(a,b)=>finite(a)&&finite(b)?a-b:null,ratio=(a,b)=>finite(a)&&b>0?a/b:null;
const margin=r=>ratio(r?.result,r?.net);
const median=a=>{const b=a.filter(finite).sort((x,y)=>x-y),j=Math.floor(b.length/2);return !b.length?null:b.length%2?b[j]:(b[j]+b[j-1])/2};
const yrs=(first=2010,last=2024)=>Array.from({length:last-first+1},(_,i)=>i+first);
const table=(cols,rows)=>rows.length?`<div class="scroll" tabindex="0" role="region" aria-label="${esc(cols[0])} table"><table><thead><tr>${cols.map(t=>'<th scope="col">'+esc(t)+'</th>').join('')}</tr></thead><tbody>${rows.map(r=>'<tr>'+r.map(t=>'<td>'+t+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`:'<p class="muted">No eligible observations for this selection.</p>';
const stat=(k,v,t)=>`<div class="stat"><div class="statlabel">${k}</div><strong>${v}</strong><small>${t}</small></div>`;
const stats=(...args)=>'<div class="stats">'+args.join('')+'</div>';
const card=(tag,title,body,extra='')=>`<section class="card ${extra}"><div class="eyebrow">${tag}</div><h2>${title}</h2>${body}</section>`;
const pair=(a,b)=>'<div class="grid2">'+a+b+'</div>';
const line=(name,value)=>`<div class="compactline"><span>${name}</span><b>${value}</b></div>`;
const link=(to,label)=>`<button class="link" data-tab="${to}">${label} →</button>`;
const opts=(items,value)=>items.map(([k,t])=>`<option value="${esc(k)}" ${String(value)===String(k)?'selected':''}>${esc(t)}</option>`).join('');
const tabs={executive:'Executive dashboard',support:'Sustainability',mix:'Payer mix',disclosures:'Audit disclosures',overview:'Overview',accounts:'Accounts',finance:'Finances',funding:'Funding',services:'Services',outlook:'Outlook',scenarios:'Scenarios',projection:'Five-year plan',brief:'Briefing',markets:'Market maps',benchmarks:'Prices',studio:'Research studio',evidence:'Model evidence',signals:'Signals',methods:'Sources & methods'};
const spaces=[
 ['Executive',['executive','support']],
 ['Hospital intelligence',['overview','accounts','finance','mix','funding','disclosures','services','outlook','scenarios','projection','brief']],
 ['Market intelligence',['markets','benchmarks']],
 ['Research studio',['studio','evidence','signals','methods']]
];
const extended={support:['history','quality','funding','accounts'],mix:['quality'],disclosures:[],accounts:['accounts'],funding:['funding'],projection:['accounts'],benchmarks:['benchmarks','contracts'],evidence:['evidence'],executive:['accounts','history','quality'],studio:['accounts','history','quality']};
let data,m,id,view,choices,serviceList,serviceID='',sigYear=2024,sigKind='all',sigOnly=true,level=.8,seq=0;
const site=()=>data.sites[id],cert=()=>site().certificate,covered=y=>AtlasLinks.covers(id,y),filing=y=>covered(y)?data.icr[y]?.[cert()]:undefined,total=y=>data.mix[y]?.[id]?.[0];
const count=(k,v)=>v?Object.values(data.sites).filter(r=>r[k]===v).length:0;
const yrLink=(y,k='icrSources')=>`<a href="${esc(data[k][y])}">${y}</a>`;
const siteLabel=(n,modifier='')=>n+' '+modifier+(n===1?'site':'sites');
// Scope is stated per filing year. Today's site count is not the reporting scope of an earlier filing.
const linkScope=(y=2024)=>{if(!cert())return 'No period-valid certificate filing';const t=AtlasLinks.describe(id,cert(),y,data);return t[0].toUpperCase()+t.slice(1)};
const linkedSites=y=>!cert()||!covered(y)?'Withheld':num(AtlasLinks.linked(cert(),y,data).n||null);
const scopeChanges=()=>{const c=cert()&&AtlasLinks.changes(cert(),2010,2024,data);return c?` Current directory sites linked to this certificate's filing change by year (${esc(c)}). Each year's row shows its own count.`:''};
const scope=()=>`<p class="muted">NY ICR · Certificate ${esc(cert()||'withheld')} · ${esc(linkScope())}.${scopeChanges()} Each filing covers the entire certificate. A directory link does not show which campuses a filing's amounts belong to.${AtlasLinks.note(id)?' '+esc(AtlasLinks.note(id)):''}</p>`;
function plot(label,rows,fmt,refLabel){
 const vals=rows.flatMap(r=>r.slice(1)).filter(finite);
 if(!vals.length)return '<p>No reportable history.</p>';
 const min=Math.min(0,...vals),max=Math.max(0,...vals),span=max-min||1;
 const X=i=>82+i*440/Math.max(1,rows.length-1),Y=v=>21+(max-v)*152/span;
 let svg='';
 for(const v of [...new Set([min,min+span/2,max])]){
   svg+=`<path d="M82 ${Y(v)}H526" class="axis"/><text x="75" y="${Y(v)+4}" text-anchor="end">${fmt(v)}</text>`;
 }
 if(min<0&&max>0)svg+=`<path class="baseline" d="M82 ${Y(0)}H526"/>`;
 for(const k of [2,1]){
   let path='',dots='',connected=false;
   rows.forEach((r,i)=>{
     const v=r[k],x=X(i);
     if(k===1&&(i===0||i===rows.length-1||i%Math.ceil(rows.length/5)===0&&i<rows.length-2))
       svg+=`<text x="${x}" y="203" text-anchor="middle">${r[0]}</text>`;
     if(!finite(v)){connected=false;return}
     path+=(connected?'L':'M')+x+' '+Y(v);
     connected=true;
     const tip=esc((k===2?refLabel:label)+' · '+r[0]+' · '+fmt(v));
     dots+=`<circle cx="${x}" cy="${Y(v)}" r="${k===1?4.5:3}" fill="${k===1?'#006a62':'#7c79ae'}" stroke="white" stroke-width="1.6" aria-label="${tip}"><title>${tip}</title></circle>`;
   });
   if(path)svg+=`<path class="${k===2?'ref':'mark'}" d="${path}"/>${dots}`;
 }
 return `<div class="legendrow"><span>${label}</span>${refLabel?'<span>'+refLabel+'</span>':''}</div><svg class="plot" viewBox="0 0 560 222" role="img" aria-label="${esc(label)} trend from ${rows[0][0]} to ${rows.at(-1)[0]}">${svg}</svg>`;
}
function overview(){
 const now=total(2024),old=total(2023),delta=diff(now,old),a=filing(2024),b=filing(2023),base=margin(a);
 const x=data.mix[2024][id],medicaid=ratio(x?.[1][data.groups.indexOf('Medicaid')],now);
 const rows=yrs(2009).map(y=>[y,total(y)]),margins=yrs().map(y=>[y,margin(filing(y)),median(Object.values(data.icr[y]).map(margin))]);
 const screen=m.alerts.filter(r=>r.year===2024&&r.flag);
 return stats(stat('Inpatient stays',num(now),signed(delta)+' vs 2023 · PFI '+id),
   stat('Medicaid share',pct(medicaid),'2024 primary payer · site'),
   stat('Patient service margin',pct(base),pp(diff(base,margin(b)))+' vs 2023 · filing'),
   stat('Acute beds',num(site().beds),'Staffed · '+esc(data.capacity.date)))+
   pair(card('Site · 2009–24','Inpatient activity',plot('Discharges',rows,num)+link('outlook','View projection ranges')),
     card('Certificate · 2010–24','Patient service margin',plot('Filing',margins,pct,'NY median filing')+link('finance','Explore financial pressure')))+
   `<div class="widegrid">${card('2024 · Reporting scope','One hospital, three reporting levels',
     line('Hospital site',esc(site().name)+' · '+id)+line('NY operating certificate',esc(cert()||site().hfisCertificate&&site().hfisCertificate+' · financial link withheld'||'Missing')+' · '+(cert()?linkScope():esc(AtlasLinks.note(id))))+
     line('CMS provider',esc(site().ccn||'Not linked')+(site().ccn?' · '+siteLabel(count('ccn',site().ccn)):'')+(AtlasLinks.medicareNote(id)?' · '+esc(AtlasLinks.medicareNote(id)):''))+
     '<p class="muted">A multi-site filing cannot be assigned in full to one campus. The annual median uses one observation per verified filing with positive revenue.</p>'+
     `<div class="profileline"><a href="../atlas.html#profile/${id}">Hospital profile ↗</a>${link('services','Service history')}${link('brief','Executive brief')}</div>`)}
     ${card('Statewide review · 2024',screen.length+' unusual changes',
     `<p>${screen.filter(r=>r.kind==='volume').length} discharge movements and ${screen.filter(r=>r.kind==='margin').length} margin changes stood out against similar organizations or their own history.</p>
     <p>Check reporting changes, openings and mergers before attributing a cause.</p>
     <button data-tab="signals">Open signals →</button>`,'feature')}</div>`+
   '<details class="card"><summary>Annual chart values and sources</summary>'+table(['Year','Stays','Filing margin','Linked sites','Median margin'],rows.slice().reverse().map(([y,v])=>[yrLink(y,'sparcsSources'),num(v),pct(margin(filing(y))),y<2010?'—':linkedSites(y),pct(margins.find(r=>r[0]===y)?.[2])]))+scope()+'</details>';
}
function finance(){
 const a=filing(2024),r=m.risk,caseRow=r.sites[cert()],rows=data.reports[site().ccn]||[],cms=rows.length===1?rows[0]:null;
 const risk=caseRow?`<h3>Model estimate &nbsp; ${pct(caseRow.p)}</h3>
   <p>Among earlier filings with the same current loss status, the baseline was <strong>${pct(caseRow.baseline)}</strong>. The outcome is a negative patient service margin in the next filing.</p>
   <p>This is a research estimate from 2024 data. It cannot establish insolvency, closure or an aid requirement.</p><small>${esc(r.flag)}</small>`:
   '<p>Two consecutive verified filings with positive net revenue are required. The current certificate has no eligible estimate.</p>';
 const drivers=caseRow?table(['Model input','Effect on log odds'],caseRow.drivers.map(v=>[esc(v.label),signed(v.logOdds,x=>num(x,3))]))+
   '<small>Effects are relative to training means. Positive contributions increase estimated odds. Associations do not establish causes.</small>':'';
 return stats(stat('Net patient revenue',cash(a?.net),'2024 · certificate'),stat('Patient service expense',cash(a?.expense),'2024 · certificate'),
   stat('Service result',cash(a?.result),'Excludes other income'),stat('Patient service margin',pct(margin(a)),'Service result / net revenue'))+
   scope()+card('2024 · Reporting certificate','Commercial revenue share','<div id="payer-profile"></div>')+
   card('2026 · Facility contracts','Negotiated commercial rates','<div id="payer-prices"></div>')+
   pair(card('2025 projection · Research only','Probability of a service loss','<div style="height:14px"></div>'+risk,'feature'),
   card('CMS cost report · FY 2024 release','Liquidity and income',cms?
     line('Current ratio',num(ratio(cms.current,cms.due),2))+line('Cash on hand and in banks',cash(cms.cash))+line('Net income · all activities',cash(cms.income))+
     `<small>${esc(cms.name)} · CCN ${esc(cms.ccn)} · ${esc(cms.start)} to ${esc(cms.end)}. Report covers ${siteLabel(count('ccn',cms.ccn),'currently linked ')}. <a href="${esc(data.sources.hcris.url)}">CMS CSV</a></small>`:
     '<p>A unique report for this Medicare provider was unavailable.</p>'))+
   card('Medicare provider · 2011–2024','CMS financial history','<div id="cms-history"></div>')+
   pair(card('Validation · 2019–24','Did it outperform the baseline?',
     `<p>Lower Brier scores mean smaller probability errors. The model scored <b>${num(r.brier,4)}</b> versus <b>${num(r.baselineBrier,4)}</b> over ${num(r.n)} filing-years.</p>`+
     table(['Test year','Scored','Events','Model','Baseline'],r.folds.map(f=>[f.year,f.n,f.events,num(f.brier,4),num(f.baselineBrier,4)]))+
     '<small>Baseline uses historical loss transitions. The final year is shown separately because model performance varies over time.</small>'),
     card('Ridge logistic regression','What shaped the estimate?',drivers+table(['Risk band','Filings','Predicted','Observed'],r.calibration.map(b=>[num(100*b.lo)+'–'+num(100*b.hi)+'%',b.n,pct(b.predicted),pct(b.observed)]))))+
   card('NY ICR · Certificate '+esc(cert()),esc(a?.name||'Filing history'),scope()+
   table(['Year','Linked sites','Revenue','Expenses','Service result','Margin','Assets','Liabilities'],yrs().reverse().map(y=>{
     const f=filing(y);return [yrLink(y),linkedSites(y),cash(f?.net),cash(f?.expense),cash(f?.result),pct(margin(f)),cash(f?.assets),cash(f?.liabilities)];
   }))+'<small>Nominal dollars. General Fund assets and liabilities are from Exhibit 23. Revenue classifications and reporting boundaries can change across filings.</small>');
}
function signals(){
 const eligible=m.alerts.filter(a=>a.year===sigYear&&(a.kind===sigKind||sigKind==='all'));
 const list=eligible.filter(a=>!sigOnly||a.flag);
 const controls=`<div class="sigfilters"><label>End year<select id="sigYear">${opts(yrs(2010).reverse().map(y=>[y,y]),sigYear)}</select></label>
   <label>Measure<select id="sigKind">${opts([['all','Both measures'],['volume','Site discharges'],['margin','Certificate margin']],sigKind)}</select></label>
   <label>Show<select id="sigOnly">${opts([[1,'Flagged changes'],[0,'All eligible changes']],+sigOnly)}</select></label></div>`;
 const rows=list.map(a=>{
   const siteLevel=a.kind==='volume',names=siteLevel?[a.id]:Object.keys(data.sites).filter(k=>data.sites[k].certificate===a.id&&AtlasLinks.covers(k,a.year));
   const key=siteLevel?'PFI ':'Certificate ',format=siteLevel?num:pct,signedChange=v=>siteLevel?signed(v,pct):pp(v);
   const pick=names.length===1?`<button class="link" data-focus="${names[0]}" data-target="${siteLevel?'outlook':'finance'}">${esc(a.name)}</button>`:
     esc(a.name)+(names.length?' · '+siteLabel(names.length,'linked '):' · no current site');
   return [pick+'<small>'+key+esc(a.id)+(a.partial?' · check opening date':'')+'</small>',
     siteLevel?'Stays':'Margin',format(a.prior),format(a.value),'<b>'+signedChange(a.change)+'</b>',signedChange(a.peerMedian),num(a.peerZ,1),num(a.historyZ,1)];
 });
 return card('Review queue · Across New York','Unusual changes in volume and margin',controls+
   `<p><b>${eligible.filter(a=>a.flag).length} flagged</b> among ${eligible.length} eligible changes. Compare the same site or certificate in adjacent years. Statewide filters operate independently of the focus hospital.</p>`+
   table(['Organization','Measure',sigYear-1,sigYear,'Change','Peer median','Peer z','Own z'],rows)+
   '<p class="muted">A flag requires a change of at least 10% in stays or 5 percentage points in margin and an absolute robust z-score of at least 3.5. A z-score compares the change to the median using the median absolute deviation. Dashes indicate insufficient observations or dispersion.</p>'+
   '<p class="muted">Peers are other reporters of similar prior volume or net revenue. Own history uses four to five consecutive earlier changes. A flag is a review prompt. Verify mergers, partial reporting and changes in revenue classification.</p>');
}
function bandChart(f){
 const past=yrs(2018).map(y=>({year:y,v:total(y)})),future=f.map(r=>({year:r.year,v:r.estimate,...r.intervals.find(i=>i.level===level)}));
 const peak=Math.max(...future.map(r=>r.hi),...past.map(r=>r.v??0),1);
 const X=y=>77+(y-2018)*49,Y=v=>182-v/peak*154;
 let s='',path='',gap=true;
 for(const v of [0,peak/2,peak])s+=`<path class="axis" d="M77 ${Y(v)}H526"/><text x="67" y="${Y(v)+4}" text-anchor="end">${num(v)}</text>`;
 for(const {year,v} of past){
   if(!finite(v)){gap=true;continue}
   path+=(gap?'M':'L')+X(year)+' '+Y(v);gap=false;
   s+=`<circle fill="#006a62" cx="${X(year)}" cy="${Y(v)}" r="4"><title>${year} · ${num(v)} stays</title></circle>`;
 }
 const points=[{year:2024,lo:total(2024),hi:total(2024),v:total(2024)},...future];
 const coords=(rows,key)=>rows.map(r=>X(r.year)+','+Y(r[key])).join(' ');
 s+=`<path class="mark" d="${path}"/><polygon points="${coords(points,'hi')} ${coords(points.slice().reverse(),'lo')}" fill="#d2cbee" fill-opacity=".8"/><polyline class="ref" points="${coords(points,'v')}"/>`;
 for(const r of future)s+=`<circle fill="#6654a6" cx="${X(r.year)}" cy="${Y(r.v)}" r="4.5"><title>${r.year} · ${num(r.lo)}–${num(r.hi)}</title></circle>`;
 for(const year of [2018,2020,2022,2024,2027])s+=`<text x="${X(year)}" y="207" text-anchor="middle">${year}</text>`;
 return `<div class="legendrow"><span>Reported stays</span><span>Estimate · ${num(level*100)}% target band</span></div><svg class="plot" viewBox="0 0 560 220" role="img" aria-label="Reported stays and projected range through 2027">${s}</svg>`;
}
function outlook(){
 const f=m.forecasts[id],idx=[.5,.8,.95].indexOf(level);
 const results=f?pair(card('PFI '+id+' · Volume','Stays from a 2024 starting point',
   `<div class="sigfilters"><label>Target interval<select id="level">${opts([.5,.8,.95].map(v=>[v,num(v*100)+'%']),level)}</select></label></div>`+
   bandChart(f)+'<small>Historical projections use data through 2024 only. The shaded area shows empirical error ranges by horizon, not observed 2025–27 data.</small>'),
   card('Historical projection · Inpatient','How wide is the range?',
    table(['Year','Estimate','Lower','Upper','Coverage'],f.map(r=>{
     const b=r.intervals[idx];return [r.year,num(r.estimate),num(b.lo),num(b.hi),pct(b.coverage)];
    }))+`<p>The one-year estimate uses <b>${esc(f[0].method.toLowerCase())}</b>. Its interval uses ${num(f[0].intervals[idx].calibrationN)} previous errors from the calibration sample.</p>`+
    `<p class="hint">${f.some(r=>r.intervals[idx].belowTarget)?'Observed coverage fell short of the selected target for at least one horizon. Treat these ranges as exploratory.':'Past coverage cannot guarantee future performance.'}</p>`+
    '<small>Coverage is measured across eligible site-years, not for this hospital alone.</small>')):
   card('Availability','Insufficient history','<p>Four consecutive years with at least 500 stays each are required. Results across other eligible sites appear below.</p>');
 return results+card('Rolling tests · Outcomes in 2019–24','How often did the intervals contain the actual count?',
 table(['Lead','Site-years','MAE','Baseline MAE','Bias','50% band','80% band','95% band'],m.performance.map(r=>[r.horizon+' yr',num(r.n),num(r.mae),num(r.baselineMae),signed(r.bias),...r.coverage.map(pct)]))+
 '<p class="muted">MAE is the average absolute error in stays. The baseline repeats the last known count. Each origin compares that approach with a damped recent growth trend on earlier observations. The chosen method may change by year. Ranges use observed absolute log errors, grouped by prior volume when enough history exists.</p>'+
 `<a href="../models/#site=${id}&amp;view=volume">Compare regression, trees and nearest neighbors ↗</a>`);
}
function serviceView(raw,ref){
 const series=yrs().map(y=>[y,covered(y)?raw[y]?.[cert()]:undefined]),now=series.at(-1)[1],prev=series.at(-2)[1];
 const records=Object.values(raw[2024]||{}).filter(r=>finite(r[0]));
 const share=(v,i)=>ratio(v?.[1]?.[i],v?.[0]);
 const payers=data.groups,med=payers.indexOf('Medicaid');
 const units=/discharg/i.test(ref.label)?'discharges':'days';
 const chooser=`<div class="sigfilters"><label>Exhibit 32 service and measure<select id="serviceID">${opts(serviceList.map((v,i)=>[i,v.label]),serviceID)}</select></label></div>`;
 return card('NY ICR · 2010–24','Service and payer history',chooser+scope()+
   '<p class="muted">Each measure uses its own filed denominator. These are facility filings, not ZIP-level service flows. Missing, small and complementary counts are withheld. An unreported service is not zero.</p>')+
   stats(stat('Reported '+units,num(now?.[0]),'2024 · certificate'),stat('Annual change',signed(diff(now?.[0],prev?.[0])),'2023 to 2024'),stat('Medicaid share',pct(share(now,med)),'Of filed '+units),stat('Reporting certificates',num(records.length),'2024 · selected measure'))+
   pair(card('Certificate '+esc(cert()),'Annual '+units,plot('Reported '+units,series.map(([y,r])=>[y,r?.[0]]),num)),
    card('2024 · Share of '+units,'Payer breakdown',table(['Payer','Count','Share','Median share'],payers.map((k,i)=>[esc(k),num(now?.[1]?.[i]),pct(share(now,i)),pct(median(records.map(r=>share(r,i))))]))+'<small>Median across available certificate shares. Missing groups and rounding can keep shares from adding to 100%.</small>'))+
   card('Filing history',esc(ref.label),table(['Year','Linked sites','Filed total',...payers],series.slice().reverse().map(([y,r])=>[yrLink(y),linkedSites(y),num(r?.[0]),...payers.map((_,i)=>num(r?.[1]?.[i]))])));
}
function methods(){
 return card('Sources and methods','What does each number cover?',
 `<div class="howto"><h3>December 2026 release</h3>
 <p>Release ${esc(data.release)}. These pages read the published hospital directory and verify each linked table against a pinned checksum. The latest financial filings and SPARCS inpatient records here are 2024. The staffed-bed snapshot is dated ${esc(data.capacity.date)}.</p>
 <h3>Reporting scope</h3><p>A PFI identifies a hospital site. NY ICR financial statements cover an operating certificate. A Medicare cost report covers a provider number. These can each cover several campuses. The directory reflects current links, which can differ from historical ownership.</p>
 <h3>Support and commercial definitions</h3>
 <p>The broad proxy includes both indemnity categories, self-insured plans and HMO/PHSP Other. That last category can include public coverage. Narrow excludes it entirely. Separate Essential Plan reporting was optional in 2021 and required from 2022. SPARCS uses primary private insurance or Blue Cross/Blue Shield. Contracts use specific reviewed products.</p>
 <p>Operating break-even after withdrawing named assistance screens for a possible shortfall under fixed costs. It cannot establish independence from all public support, cash solvency or eligibility. Review the <a href="https://github.com/Kejjeh/census-explorer/blob/review/atlas-workbench/docs/platform/SUSTAINABILITY.md">study design</a> and compare disclosures at the same entity level.</p>
 <h3>Financial workspaces</h3>
 <p>Accounts uses 2024 ICR exhibits to bridge the service balance to operating income and net income. The operating margin denominator includes other operating revenue. Funding shows selected 2010–24 disclosures already included in accounts and separates project announcements. Check reported differences before using any value in a five-year plan.</p>
 <p>Prices separates 2024 Original Medicare provider payments from 2026 contract disclosures. Each comparison requires a consistent unit and setting. County layers use 2019–23 ACS five-year estimates with 90% margins of error. County estimates cannot identify the characteristics of individual patients.</p>
 <p>Each optional data package is checked against its release digest when you open the relevant view. Watchlists and comparison groups stay in this browser. A copied hospital link excludes private groups and planning inputs.</p>
 <p>${link('evidence','Study design and measured model performance')} · ${link('studio','Explore certificates')}</p>
 <h3>Review indicators</h3><p>A service loss is a negative patient service result with positive net patient service revenue. It excludes other income. Risk estimates use ridge logistic regression with two previous margins, log net revenue and log revenue growth. Each annual test trains on earlier target years only. Model contributions describe log odds relative to the training means.</p>
 <p>Signals compare changes to earlier history or other reporters in the same size group. Confirm reporting changes before interpreting a flag. Forecasts are retrospective projections. This release has no actual 2025–27 discharge outcomes.</p>
 <h3>Stay counts</h3><p>Discharges include repeat stays. Linked site totals and the statewide total can differ because of unlinked identifiers and coverage. Counts of 1–10 and additional complementary payer counts are hidden. A dash can indicate missing, suppressed or inapplicable values.</p>
 <h3>Primary sources</h3>
 <p><a href="${esc(data.sources.finance.url)}">NY financial reporting</a> · <a href="${esc(data.sources.hcris.url)}">CMS FY 2024 cost report CSV</a> · <a href="${esc(data.capacity.landing)}">NY capacity</a></p>
 <p>SPARCS · ${yrs(2009).map(y=>yrLink(y,'sparcsSources')).join(' · ')}</p><p>ICR · ${yrs().map(y=>yrLink(y)).join(' · ')}</p>
 <p><a href="https://github.com/Kejjeh/census-explorer/tree/review/atlas-workbench/docs/platform">Methodology and audit record ↗</a></p></div>`);
}
const pages={overview,finance,signals,outlook,methods};
function route(){
 const [k,args]=location.hash.slice(1).split('?'),q=new URLSearchParams(args);
 view=Object.hasOwn(tabs,k)?k:'executive';
 data.commercialMode=q.get('basis')==='narrow'?'core':'expanded';
 id=Object.hasOwn(data.sites,q.get('site'))?q.get('site'):data.sites['1176']?'1176':choices[0][0];
 if(view==='services')serviceID=q.get('metric')||'';
 if(view==='outlook')level=[.5,.8,.95].includes(+q.get('level'))?+q.get('level'):.8;
 if(view==='signals'){
   sigYear=yrs().includes(+q.get('year'))?+q.get('year'):2024;
   sigKind=['volume','margin'].includes(q.get('kind'))?q.get('kind'):'all';
   sigOnly=q.get('only')!=='0';
 }
 render();
}
function url(k=view,x=id,share=false){
 const params=new URLSearchParams({site:x});
 if(data.commercialMode==='core')params.set('basis','narrow');
 if(share&&k==='markets'){
   for(const [key,value] of Object.entries(AtlasMarkets.filters(data,x)))params.set(key,value);
 }
 if(k==='services'&&serviceID!=='')params.set('metric',serviceID);
 if(k==='outlook')params.set('level',level);
 if(k==='signals'){params.set('year',sigYear);params.set('kind',sigKind);params.set('only',+sigOnly)}
 return '#'+k+'?'+params;
}
function nav(k,x=id){
 const fragment=url(k,x);
 if(fragment===location.hash)route();else location.hash=fragment;
}
async function render(restore){
 const token=++seq;
 const marketQuery=view==='markets'?new URLSearchParams(location.hash.split('?')[1]):null;
 $('share').disabled=true;
 $('site').value=id;$('title').textContent=site().name;
 $('details').textContent=[site().city,site().county+' County','PFI '+id,site().system].filter(Boolean).join(' · ');
 $('models').href='../models/#site='+id;
 $('notice').textContent='';
 const group=spaces.find(([,keys])=>keys.includes(view))[1];
 const broad=view==='executive'||view==='studio';
 $('picker').hidden=broad;
 $('basis-control').hidden=!['executive','studio','support','mix','finance','projection','scenarios','brief','benchmarks'].includes(view);
 $('commercial-basis').value=data.commercialMode;
 $('basis-note').textContent=data.commercialMode==='core'?'Indemnity and self-insured only. Commercial managed care can be missed.':'Includes mixed HMO coverage such as Child Health Plus. The private portion is uncertain.';
 if(broad){
   $('title').textContent=tabs[view];
   $('details').textContent=view==='studio'?'Ask a question, inspect filings and export the evidence.':'New York hospitals  ·  Patient revenue, expenses and financial results';
 }
 $('tabs').hidden=group.length===1;
 $('tabs').innerHTML=group.map(k=>`<button data-tab="${k}">${tabs[k]}</button>`).join('');
 $('workspaces').innerHTML=spaces.map(([label,keys])=>`<button data-tab="${keys[0]}" ${keys===group?'aria-current="page"':''}>${label}</button>`).join('');
 if(globalThis.AtlasStudio)AtlasStudio.current(id);
 document.title=broad?tabs[view]+' · Inside New York Hospitals':(tabs[view]||'Methods')+' · '+site().name+' · Inside New York Hospitals';
 for(const el of $('tabs').querySelectorAll('button')){
   if(el.dataset.tab===view)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current');
 }
 try{
   if(Object.hasOwn(extended,view)||['finance','scenarios','brief'].includes(view)){
     root.innerHTML='<p class="card" role="status">Checking source records…</p>';
     const tasks=(extended[view]||[]).map(k=>AtlasRelease.load(data,k));
     if(['finance','scenarios','projection','benchmarks','executive','studio','support','mix','brief'].includes(view))tasks.push(AtlasPayers.load(data));
     if(view==='funding')tasks.push(AtlasRelease.load(data,'directed').catch(()=>{
       if(token===seq)$('notice').textContent='The separate Medicaid rate schedule could not be verified. Filing history remains available.';
     }));
     await Promise.all(tasks);
     if(token!==seq)return;
   }
   if(Object.hasOwn(extended,view)){
     root.innerHTML='';
     if(broad)AtlasStudio.mount(root,data,view);
     else if(view==='support')AtlasSupport.mount(root,data,id);
     else if(view==='disclosures')root.innerHTML=AtlasDisclosures.render(data,id);
     else if(view==='mix')AtlasMix.mount(root,data,id);
     else if(view==='projection')AtlasProjection.mount(root,data,id,data.accounts.byCert[cert()]);
     else if(view==='accounts'){
       AtlasAccounts.mount(root,data,id);
       root.insertAdjacentHTML('afterbegin',`<div class="support-path">${link('support','Test recurring support needs')}${link('disclosures','Read audited disclosures')}</div>`);
     }
     else if(view==='funding'){
       AtlasFunding.mount(root,data,id);
       root.insertAdjacentHTML('afterbegin',`<div class="support-path">${link('support','Test recurring support needs')}${link('disclosures','Read audited disclosures')}</div>`);
     }
     else if(view==='evidence')AtlasEvidence.mount(root,data,id);
     else AtlasBenchmarks.mount(root,data,id);
   }
   else if(pages[view]){
     root.innerHTML=pages[view]();
     if(view==='overview')root.insertAdjacentHTML('afterbegin',`<div class="support-path">${link('support','Test recurring support needs')}${link('disclosures','Read audited disclosures')}</div>`);
     if(view==='finance'){
       AtlasCMS.mount($('cms-history'),site().ccn);
       AtlasPayers.mount($('payer-profile'),$('payer-prices'),data,id);
     }
   }
   else if(view==='brief'){root.innerHTML='';AtlasBrief.mount(root,data,id,m)}
   else if(view==='services'){
     root.innerHTML='<p role="status">Checking service history…</p>';
     serviceList??=await AtlasSource.services(data);
     if(token!==seq)return;
     if(!/^\d+$/.test(serviceID)||!serviceList[serviceID])serviceID='1';
     const ref=serviceList[serviceID],raw=await AtlasSource.service(ref);
     if(token!==seq)return;
     root.innerHTML=serviceView(raw,ref);
   }else{
     root.innerHTML='<p role="status">Checking county boundaries…</p>';
     await AtlasSource.geometry(data);
     if(view==='markets'&&globalThis.AtlasRelease){
       try{await AtlasRelease.load(data,'access')}
       catch{if(token===seq)$('notice').textContent='County access unavailable. Other map layers remain available.'}
     }
     if(token!==seq)return;
     root.innerHTML='';
     if(view==='markets')AtlasMarkets.mount(root,data,id,marketQuery);
     if(view==='scenarios')AtlasScenarios.mount(root,data,id);
   }
   $('share').disabled=false;
   if(restore)$(restore)?.focus({preventScroll:true});
 }catch(e){if(token===seq)failure(e)}
}
function failure(e){
 root.innerHTML=card('Data check','This view could not load',`<p>${esc(e.message)}</p><button id="retry">Retry</button> · <a href="../atlas.html">Open Inside New York Hospitals</a>`);
 $('retry').onclick=()=>location.reload();
}
async function init(){
 try{
   data=await AtlasSource.open();m=AtlasMetrics.analyze(data);
   choices=Object.entries(data.sites).map(([k,v])=>[k,v.name+' · '+k]).sort((a,b)=>a[1].localeCompare(b[1]));
   $('site').innerHTML=opts(choices,id);
   if(globalThis.AtlasStudio)AtlasStudio.setup(data,tabs,nav);
   $('tools').hidden=false;
   document.querySelector?.('.skip')?.addEventListener('click',e=>{e.preventDefault();root.focus()});
   $('site').onchange=e=>nav(view,e.target.value);
   $('commercial-basis').onchange=e=>{
     data.commercialMode=e.target.value==='core'?'core':'expanded';
     const params=new URLSearchParams(location.hash.split('?')[1]);
     params.set('site',id);params.set('basis',data.commercialMode==='core'?'narrow':'broad');
     history.replaceState(null,'','#'+view+'?'+params);
     render('commercial-basis');
   };
   $('sources').onclick=()=>nav('methods');
   $('share').onclick=async()=>{
     if($('share').disabled)return;
     history.replaceState(null,'',url(view,id,true));
     try{await navigator.clipboard.writeText(location.href);$('notice').textContent=view==='markets'?'Market link copied. Choose Load to check the selected years when opening the link.':'Hospital and view copied. Scenario assumptions stay in this tab.'}
     catch{$('notice').textContent='Copy the hospital and view link from the address bar.'}
   };
   document.addEventListener('click',e=>{
     const el=e.target.closest('[data-tab],[data-focus]');
     if(!el)return;
     if(el.dataset.tab)nav(el.dataset.tab);
     else nav(el.dataset.target,el.dataset.focus);
   });
   root.addEventListener('change',e=>{
     const {value:v,id:key}=e.target;
     if(key==='serviceID')serviceID=v;
     else if(key==='level')level=+v;
     else if(key==='sigKind')sigKind=v;
     else if(key==='sigOnly')sigOnly=!!+v;
     else if(key==='sigYear')sigYear=+v;
     else return;
     history.replaceState(null,'',url());render(key);
   });
   window.addEventListener('hashchange',()=>{if(location.hash==='#panel')return;route();window.scrollTo(0,0)});
   route();
 }catch(e){failure(e)}
}
if(typeof module!=='undefined')module.exports={fixture:(d,metrics,x,tab,service,ref)=>{
 data=d;m=metrics;id=x;view=tab;
 if(tab==='services'){serviceList=[ref];return serviceView(service,ref)}
 return pages[view]();
}};
else init();
})();
