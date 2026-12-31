'use strict';
globalThis.AtlasStudio=(()=>{
const AtlasLinks=typeof module!=='undefined'?require('./links.js'):globalThis.AtlasLinks;
 const $=id=>document.getElementById(id);
 const text=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const num=Number.isFinite, dollars=n=>!num(n)?'—':(n<0?'−':'')+'$'+(Math.abs(n)>=1e9?(Math.abs(n)/1e9).toFixed(2)+'B':Math.abs(n)>=1e6?(Math.abs(n)/1e6).toFixed(1)+'M':Math.abs(n).toLocaleString('en-US'));
 const pct=n=>num(n)?(100*n).toFixed(2)+'%':'—';
 const basisLabel=d=>d?.commercialMode==='core'?'Narrow commercial share':'Broad commercial proxy';
 const names={margin:'Patient service margin',op:'Operating margin',result:'Patient service balance',net:'Net patient revenue',expense:'Expenses',income:'Net income',commercial:'Broad commercial proxy'};
 const format=(k,n)=>['margin','op','commercial'].includes(k)?pct(n):dollars(n);
 const controls={year:2024,county:'',group:'',sort:'margin',desc:false,x:'net',metric:'margin',query:'',limit:'all'};
 const initial={...controls};
 const key='atlas.cohorts.v1';
 let watch=[],groups=[],active,canSave=true;
 const normalize=v=>String(v??'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
 const choices=(items,x)=>items.map(([k,v])=>`<option value="${text(k)}" ${String(k)===String(x)?'selected':''}>${text(v)}</option>`).join('');
 const once=a=>[...new Set(a)];
 const mean=(rows,k)=>rows.length?rows.reduce((v,r)=>v+r[k],0)/rows.length:null;
 function index(d){
   const refs=new Map();
   for(const [id,s] of Object.entries(d.sites)){
     if(!s.certificate)continue;
     if(!refs.has(s.certificate))refs.set(s.certificate,[]);
     refs.get(s.certificate).push(id);
   }
   return refs;
 }
 function cohort(d,c,ids=null){
   const rows=[],refs=index(d),rejected={ambiguous:0,unavailable:0,invalid:0,unlinked:0};
   const filings=d.icr[c.year]||{};
   for(const [cert,all] of refs){
     const links=all.filter(id=>AtlasLinks.covers(id,c.year));
     if(!links.length)continue;
     if(ids&&!links.some(id=>ids.includes(id)))continue;
     const counties=once(links.map(id=>d.sites[id].county));
     if(c.county&&!counties.includes(c.county))continue;
     if(c.county&&counties.length!==1){rejected.ambiguous++;continue}
     const r=filings[cert];
     if(!r){rejected.unavailable++;continue}
     if(!(r.net>0&&num(r.expense)&&num(r.result)&&Math.abs(r.net-r.expense-r.result)<=1)){rejected.invalid++;continue}
     if(c.query&&!normalize([r.name,cert,...links.flatMap(k=>[k,d.sites[k].name,d.sites[k].system,d.sites[k].ccn])].join(' ')).includes(normalize(c.query)))continue;
     const facts=c.year===2024?d.accounts?.byCert[cert]:d.history?AtlasSupport.history(d.history,cert).find(v=>v.year===c.year):null;
     if(facts&&['net','expense','result'].some(k=>facts[k]!==r[k]))throw Error('Inconsistent filing for '+cert);
     const cat=d.commercialMode==='core'?0:1;
     const shares=c.year===2024?d.payerMix?.[cert]:d.quality?.history?.[cert]?.find(v=>v[0]===c.year)?.slice(1,3);
     const share=shares?.[cat];
     const row={...r,cert,links,basis:basisLabel(d),narrow:num(shares?.[0])?shares[0]/10000:null,broad:num(shares?.[1])?shares[1]/10000:null,county:counties.join(' / '),margin:r.result/r.net,op:num(facts?.operating)&&r.net+facts.other>0?facts.operating/(r.net+facts.other):null,operating:facts?.operating??null,other:facts?.other??null,income:facts?.income??null,commercial:num(share)?share/10000:null};
     if(c.limit==='loss'&&row.result>=0||c.limit==='surplus'&&row.result<=0||c.limit==='reversal'&&!(row.result<0&&row.income>0))continue;
     rows.push(row);
   }
   rejected.unlinked=Object.keys(filings).filter(k=>!refs.get(k)?.some(id=>AtlasLinks.covers(id,c.year))).length;
   const k=c.sort;
   rows.sort((a,b)=>Number(num(b[k]))-Number(num(a[k]))||(num(a[k])?(c.desc?b[k]-a[k]:a[k]-b[k]):0)||a.cert.localeCompare(b.cert));
   return {rows,rejected};
 }
 function summary(rows){
   const n=rows.length,net=rows.reduce((a,r)=>a+r.net,0),result=rows.reduce((a,r)=>a+r.result,0);
   const losses=rows.filter(r=>r.result<0),known=losses.filter(r=>num(r.income));
   return {n,net:n?net:null,result:n?result:null,margin:net?result/net:null,loss:losses.length,known:known.length,reversal:known.filter(r=>r.income>0).length};
 }
 function question(raw,counties,year){
   let q=normalize(raw).replace(/\bnew york state\b/g,'statewide');
   const matches=counties.filter(k=>(' '+q+' ').includes(' '+normalize(k)+' '));
   if(matches.length>1)throw Error('Please select one county per question.');
   const county=matches[0]||'';
   if(county)q=(' '+q+' ').replace(' '+normalize(county)+' ',' ').trim();
   const years=q.match(/\b\d+\b/g)||[];
   if(years.length>1||years.some(k=>+k<2010||+k>2024))throw Error('Choose one filing year from 2010 through 2024.');
   const y=years.length?+years[0]:year;
   const metrics=[['op',/operating margins?/],['commercial',/commercial(?: revenue)? share/],['income',/net income/],['net',/(?:net )?(?:patient )?(?:service )?revenue/],['expense',/expenses?|costs?/],['result',/(?:patient )?(?:service )?(?:balances?|losses|loss|deficits?)/],['margin',/(?:patient )?(?:service )?margins?/]];
   const matched=metrics.find(([,pattern])=>pattern.test(q));
   if(!matched)throw Error('Choose a supported measure using one of the examples.');
   const [sort,pattern]=matched;
   const rest=q.replace(pattern,' ').replace(/\b(20\d\d|show|me|for|where|which|what|are|had|have|has|is|in|new york state|statewide|the|lowest|highest|most|least|largest|smallest|negative|positive|with|compare|rank|by|county|hospitals?|filings?|certificates?|of|patient|service)\b/g,' ').trim();
   if(rest||/\b(negative|positive)\b/.test(q)&&!['result','margin'].includes(sort)||/\b(lowest|least|smallest)\b/.test(q)&&/\b(highest|most|largest)\b/.test(q)||/\bnegative\b/.test(q)&&/\bpositive\b/.test(q))throw Error('That request is outside the supported rankings. Try one measure, one county and one year.');
   const magnitude=/\b(loss|losses|deficits?)\b/.test(q);
   const loss=magnitude||/\bnegative\b/.test(q);
   if(/\b(most|least)\b/.test(q)&&!loss)throw Error('Use highest or lowest to specify order.');
   const desc=magnitude?/\b(smallest|least|lowest)\b/.test(q):loss?/\b(highest|largest|least)\b/.test(q):!/\b(lowest|smallest)\b/.test(q);
   if(loss&&/\bpositive\b/.test(q))throw Error('Choose losses or positive balances.');
   return {...initial,sort,county,year:y,metric:sort==='op'?'op':'margin',x:sort==='commercial'?'commercial':'net',desc,limit:loss?'loss':/\bpositive\b/.test(q)?'surplus':'all'};
 }
 function csv(rows,year){
   const cell=v=>typeof v==='number'?v:'"'+(/^[\s]*[=+@-]/.test(v)?"'":'')+String(v??'').replaceAll('"','""')+'"';
   const fields=['cert','name','county','net','expense','result','margin','other','operating','op','income','commercial','basis','narrow','broad','file'];
   return [['ICR year','Certificate','Filing','Current linked counties','Net patient revenue USD','Expenses USD','Patient service balance USD','Service margin fraction','Other operating revenue USD','Operating income USD','Operating margin fraction','Net income USD','Selected commercial fraction','Selected commercial basis','Narrow proxy fraction','Broad proxy fraction','Source file'],...rows.map(r=>[year,...fields.map(k=>r[k])])].map(row=>row.map(cell).join(',')).join('\r\n');
 }
 function save(){
   try{localStorage.setItem(key,JSON.stringify({watch,groups}));canSave=true}
   catch{canSave=false}
   if(!canSave)$('notice').textContent='Storage unavailable. This list lasts only until you reload.';
 }
 function current(id){
   active=id;
   const el=$('bookmark'),star=watch.includes(id);
   el.textContent=star?'★':'☆';
   el.title=star?'Remove site from watchlist':'Add site to watchlist';
   el.setAttribute('aria-label',el.title);el.setAttribute('aria-pressed',String(star));
   $('matches').hidden=true;$('jump').value='';
 }
 function toggle(id){
   watch=watch.includes(id)?watch.filter(v=>v!==id):watch.concat(id);
   save();current(active);
 }
 function setup(d,tabs,nav){
   const clean=ids=>Array.isArray(ids)?once(ids.filter(id=>Object.hasOwn(d.sites,id))):[];
   try{
     const v=JSON.parse(localStorage.getItem(key)||'{}');
     watch=clean(v.watch);
     groups=Array.isArray(v.groups)?v.groups.slice(0,30).filter(g=>g&&typeof g.name==='string').map(g=>({name:g.name.slice(0,42),ids:clean(g.ids)})):[];
   }catch{canSave=false}
   $('bookmark').onclick=()=>{toggle(active);if(canSave)$('notice').textContent=watch.length+' watched sites. Open Executive to compare them.'};
   const j=$('jump'),box=$('matches');
   const routes=Object.entries(tabs).map(([k,v])=>[v,k,null,({accounts:'waterfall cost workforce labor expenses net income',funding:'grants pools medicaid',finance:'commercial rates medicare revenue',projection:'goal seek model',markets:'county closure zip demand',benchmarks:'rates medicare DRG price',support:'structural shortfall dependence support assistance viability',mix:'payer insurance quality penetration',disclosures:'audits statements receipts',studio:'compare rank question'})[k]]);
   const entries=routes.concat(Object.entries(d.sites).map(([id,s])=>[s.name+' · '+id,'overview',id,[s.city,s.county,s.system,s.certificate,s.ccn,d.icr[2024][s.certificate]?.name].join(' ')]));
   let hits=[];
   j.oninput=()=>{
     const q=normalize(j.value);
     hits=q?entries.filter(([name,,,extra])=>normalize(name+' '+(extra||'')).includes(q)).slice(0,10):[];
     box.hidden=!q;
     box.innerHTML=hits.map(([name,,id],i)=>`<button data-jump="${i}"><small>${id?'Site':'View'}</small> ${text(name)}</button>`).join('')||'<p>No matches</p>';
   };
   function go(i){
     if(!hits[i])return;
     const [,tab,id]=hits[i];box.hidden=true;j.value='';j.blur();nav(tab,id||active);
   }
   box.onclick=e=>{const el=e.target.closest('[data-jump]');if(el)go(+el.dataset.jump)};
   document.addEventListener('keydown',e=>{
     if(e.key==='/'&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)){e.preventDefault();j.focus()}
     if(e.key==='Escape'&&!box.hidden){box.hidden=true;j.focus()}
     if(box.hidden)return;
     if(e.target===j&&e.key==='Enter'){e.preventDefault();go(0)}
     if((e.target===j||box.contains(e.target))&&['ArrowDown','ArrowUp'].includes(e.key)){
       e.preventDefault();
       const next=e.target===j?box.firstElementChild:e.key==='ArrowDown'?e.target.nextElementSibling:e.target.previousElementSibling;
       (next||j).focus();
     }
   });
   document.addEventListener('click',e=>{if(!e.target.closest('.jump'))box.hidden=true});
 }
 function plot(rows,c){
   const key=c.x,m=c.metric||'margin';
   const subset=rows.filter(r=>num(r[key])&&num(r[m]));
   if(!subset.length)return '<p>No comparable filings with both measures.</p>';
   const w=640,h=320,l=72,t=28,b=h-46,r=w-38;
   const high=Math.max(.02,...subset.map(x=>x[m])),low=Math.min(0,...subset.map(x=>x[m]));
   const end=Math.max(.01,...subset.map(x=>x[key])),x=v=>l+(r-l)*v/end,y=v=>b-(b-t)*(v-low)/(high-low);
   const label=key==='commercial'?names.commercial:'Net patient revenue';
   return `<svg class="cloud" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" role="group" aria-label="${label} and ${names[m].toLowerCase()}, ${c.year}, ${subset.length} certificates">
    <title>${label} and ${names[m].toLowerCase()} · ${c.year} · NY ICR · ${subset.length} certificates</title>
    <rect x="${l}" y="${t}" width="${r-l}" height="${b-t}" fill="#f1f8f7"/>
    <rect x="${l}" y="${y(0)}" width="${r-l}" height="${b-y(0)}" fill="#fff3e9"/>
    <g font-family="system-ui,sans-serif" font-size="13" fill="#355164">
    <text x="${l}" y="17">${names[m]}</text>
    ${[high,low].map(v=>`<text text-anchor="end" x="${l-7}" y="${y(v)+4}">${(v*100).toFixed(1)}%</text>`).join('')}
    <path d="M${l} ${y(0)}H${r}" stroke="#497381" stroke-dasharray="5 4"/>
    ${[0,.25,.5,.75,1].map(v=>`<text text-anchor="middle" x="${x(end*v)}" y="${b+18}">${format(key,end*v)}</text>`).join('')}
    <text text-anchor="middle" x="${(r+l)/2}" y="${h-4}">${label} · ${c.year}</text></g>
    ${subset.map(row=>{
      const note=text(row.name+' · '+format(key,row[key])+' · '+pct(row[m])+' '+names[m].toLowerCase());
      return `<a href="#${c.year===2024?'accounts':'finance'}?site=${row.links[0]}${row.basis?.startsWith('Narrow')?'&amp;basis=narrow':''}" data-note="${note}" aria-label="${note}"><circle r="5.7" stroke="white" stroke-width="1" fill="${row[m]<0?'#ab431f':'#006f68'}" fill-opacity=".8" cx="${x(row[key])}" cy="${y(row[m])}"><title>${note}</title></circle></a>`;
    }).join('')}</svg><p class="muted" id="dotnote">${subset.length} of ${rows.length} filings plotted. Select a point to open ${c.year===2024?'its 2024 accounts':'the full financial history'}.</p>`;
 }
 function trends(d,c,ids){
   const annual=Array.from({length:15},(_,i)=>{
     const year=i+2010;
     return {year,...summary(cohort(d,{...c,year,limit:'all',query:''},ids).rows)};
   });
   const top=Math.max(.001,...annual.map(r=>Math.abs(r.margin||0)));
   return `<div class="spark">${annual.map(({year,margin,n})=>{
    const label=year+' · '+pct(margin)+' · '+n+' filings';
    return `<button type="button" data-year="${year}" title="${label}" aria-label="${label}" aria-pressed="${year===c.year}"><i style="height:${Math.max(1,Math.abs(margin)/top*46)}%;${margin<0?'top:50%;background:#af4827':'bottom:50%'}"></i><span>${String(year).slice(2)}</span></button>`;
   }).join('')}</div><p class="muted">2010–24 · Choose a year. Each bar uses all eligible filings in the selected geography and list for that year, before text and outcome filters. Coverage changes over time.</p>`;
 }
 const examples=['Lowest margins in Bronx 2024','Highest commercial share 2024','Largest losses 2023','Highest net income 2024','Lowest operating margins 2024'];
 function report(rows,c,scope,d){
   const s=summary(rows),valid=rows.filter(r=>num(r[c.sort])),first=valid[0],avg=mean(valid,c.sort);
   const source=`NY State Institutional Cost Report ${c.year} · ${d.icrSources[c.year]}`;
   const lines=[`${c.year} · ${scope} · ${s.n} distinct certificates.`];
   if(s.n)lines.push(`${s.loss} reported expenses above net patient revenue. The combined patient service balance was ${dollars(s.result)} on ${dollars(s.net)} net patient revenue, a ${pct(s.margin)} margin.`);
   const op=rows.filter(r=>num(r.op));
   if(op.length)lines.push(`After other operating revenue, ${op.filter(r=>r.operating<0).length} of ${op.length} reported operating losses.`);
   if(s.known)lines.push(`Among ${s.known} of ${s.loss} loss-making service accounts with known total results, ${s.reversal} had positive net income.`);
   if(first)lines.push(`${c.sort==='commercial'?basisLabel(d):names[c.sort]} was available for ${valid.length} of ${s.n} filings. The unweighted average was ${format(c.sort,avg)}. ${textForName(first)} ranked first in ${c.desc?'descending':'ascending'} order at ${format(c.sort,first[c.sort])}.`);
   else if(s.n)lines.push('No filing reports the selected measure.');
   else lines.push('No eligible filings. Clear filters or choose a different year.');
   const limits='One filing per certificate linked to the current directory. County filters exclude certificates spanning counties. Service balance is net patient revenue less reported expenses. Operating margin divides operating income by net patient revenue plus other operating revenue. '+basisLabel(d)+(d.commercialMode==='core'?' excludes mixed HMO.':' includes mixed HMO and may include public programs.')+' Essential Plan reporting changed in 2021–22. Associations do not establish cause.';
   return {lines,source,limits};
 }
 function textForName(row){return row.name+' ('+row.cert+')'}
 function download(file,body,type){
   const a=document.createElement('a');
   a.href=URL.createObjectURL(new Blob([body],{type:type+';charset=utf-8'}));a.download=file;a.click();
   setTimeout(()=>URL.revokeObjectURL(a.href),30000);
 }
 function mount(root,d,view){
   const isLab=view==='studio',c=controls;
   names.commercial=basisLabel(d);
   const counties=once(Object.values(d.sites).map(s=>s.county).filter(Boolean)).sort();
   const section=document.createElement('div');
   section.className='studio';root.replaceChildren(section);
   let msg='',draft='';
   function paint(focus){
     const modern=c.year===2024||!!(d.history&&d.quality);
     if(!modern){
       if(['income','commercial','op'].includes(c.sort))c.sort='margin';
       if(c.limit==='reversal')c.limit='all';
       c.x='net';c.metric='margin';
     }
     const who=c.group==='watch'?watch:c.group?groups[+c.group-1]?.ids:null;
     const scope=[c.county||'New York State',c.group==='watch'?'Watchlist':groups[+c.group-1]?.name,c.limit==='loss'?'Negative service balance':c.limit==='surplus'?'Positive service balance':c.limit==='reversal'?'Service loss and positive net income':'',c.query?'Matching “'+c.query+'”':''].filter(Boolean).join(' · ');
     const {rows,rejected:a}=cohort(d,c,who),s=summary(rows);
     const info=report(rows,c,scope,d);
     const stat=(label,value,note)=>`<div class="stat"><div class="statlabel">${label}</div><strong>${value}</strong><small>${note}</small></div>`;
     const aid=()=>`<section class="card askbox"><div class="eyebrow">Ask Inside New York Hospitals · Local calculation</div>
      <form id="ask"><label for="question">Rank filings by a financial measure</label><div class="inline"><input id="question" maxlength="110" required placeholder="Which hospitals had the lowest margins in Bronx in 2024?" value="${text(draft)}"><button class="primary">Run question</button></div></form>
      <div class="examples">${examples.map((v,i)=>`<button data-example="${i}">${v}</button>`).join('')}</div>
      <small>Each question starts with all linked certificates. Choose a county and year in your question or use the current year statewide. Results include every eligible row, with ties ordered by certificate. No question is sent to a server.</small>
      <div role="status" id="answer">${text(msg)}</div></section>`;
     const fields=Object.entries(names).filter(([k])=>modern||!['income','commercial','op'].includes(k));
     const fac=(id,label,list)=>`<label>${label}<select id="st-${id}" data-set="${id}">${choices(list,c[id])}</select></label>`;
     const filter=`<section class="card scope"><div class="slicers">
       <label>Filing year <strong id="yr">${c.year}</strong><input id="st-year" data-set="year" type="range" min="2010" max="2024" step="1" value="${c.year}"></label>
       ${fac('county','Current county',[['','All counties'],...counties.map(k=>[k,k])])}
       ${fac('group','Comparison group',[['','All linked filings'],['watch','★ Watchlist ('+watch.length+')'],...groups.map((v,i)=>[i+1,v.name])])}
       ${fac('limit','Financial result',[['all','All balances'],['loss','Service loss'],['surplus','Service surplus'],...(modern?[['reversal','Service loss, positive net income']]:[])])}
       <button id="clear">Reset</button></div>
       <details><summary>Manage groups &amp; watchlist</summary>
        <p>Stars save individual sites on this browser. Selecting any site includes its whole certificate. A saved group keeps all linked sites from the current results.</p>
        <form class="inline" id="make"><input aria-label="New group name" placeholder="Group name" maxlength="42" required><button>Save ${rows.length} filings as a group</button>
        ${c.group&&c.group!=='watch'?'<button type="button" id="forget">Delete selected group</button>':''}</form>
        <div class="examples">${watch.map(k=>`<button data-star="${k}">Remove ${text(d.sites[k].name)} ×</button>`).join('')}</div>
        </details></section>`;
     const head=`<div class="stats">
       ${stat('Net patient revenue',dollars(s.net),s.n+' linked certificates · '+c.year)}
       ${stat('Patient service balance',dollars(s.result),'Net patient revenue less expenses')}
       ${stat('Combined service margin',pct(s.margin),'Total balance ÷ total net patient revenue')}
       ${modern?stat('Service loss, positive net income',s.known?s.reversal+' of '+s.known:'—',s.known+' of '+s.loss+' service losses with known income'):stat('Negative service balances',s.n?s.loss+' of '+s.n:'—','Whole certificates with expenses above revenue')}
     </div>`;
     const story=`<section class="card narrative"><div class="eyebrow">Filing review · ${c.year}</div><h2>${text(scope)}</h2><p>${text(info.lines.slice(1).join(' '))}</p>
       <button class="link" data-tab="${isLab?'evidence':'studio'}">${isLab?'Examine model evidence':'Ask a research question'} →</button></section>`;
     const graphics=`<div class="widegrid"><section class="card"><div class="eyebrow">Each point is one certificate</div><div class="cardtop"><h2>Margin by ${c.x==='net'?'revenue':'payer mix'}</h2>
       ${modern?fac('x','Horizontal axis',[['net','Net patient revenue'],['commercial',names.commercial]])+fac('metric','Vertical axis',[['margin','Service margin'],['op','Operating margin']]):''}</div>
       ${plot(rows,c)}<small>Orange indicates a negative ${c.metric==='op'?'operating':'service'} margin. Commercial share is a filing estimate. Essential Plan reporting changed in 2021–22. The points describe an association and cannot establish an effect.</small></section>
       <div><section class="card"><div class="eyebrow">Annual view · 2010–24</div><h2>Combined service margin</h2>${trends(d,c,who)}</section>${isLab?'':story}</div></div>`;
     const record=r=>{
       const chosen=r.links.find(k=>watch.includes(k))||r.links[0];
       return `<tr><td><button data-star="${chosen}" aria-pressed="${watch.includes(chosen)}" aria-label="Watch ${text(d.sites[chosen].name)}">${watch.includes(chosen)?'★':'☆'}</button></td>
       <th scope="row"><a href="#${c.year===2024?'accounts':'finance'}?site=${chosen}${d.commercialMode==='core'?'&amp;basis=narrow':''}">${text(r.name)}</a><small>${text(r.cert)} · ${text(r.county)} · ${r.links.length} linked site${r.links.length===1?'':'s'}</small></th>
       ${fields.map(([k])=>`<td class="${r[k]<0?'neg':''}" title="${num(r[k])?r[k]:'Unavailable'}">${format(k,r[k])}</td>`).join('')}</tr>`;
     };
     section.innerHTML=(isLab?aid():'')+filter+head+(isLab?story:'')+graphics+`
       <section class="card"><div class="eyebrow">Financial explorer · ${s.n} filings · ${c.year}</div><div class="cardtop"><h2>Compare certificates</h2>
       <div class="inline"><button id="csv">CSV</button><button id="memo">Brief</button><button id="print">Print</button>${rows.some(r=>num(r[c.x])&&num(r[c.metric]))?'<button id="svg">Chart SVG</button>':''}</div></div>
       <div class="slicers"><form class="inline" id="find"><input type="search" placeholder="Hospital, system or ID" aria-label="Filter financial table and chart" maxlength="80" value="${text(c.query)}"><button>Filter</button></form>
       ${fac('sort','Order by',fields)}<button id="direction">${c.desc?'Highest first ↓':'Lowest first ↑'}</button></div>
       <p class="muted">One row per certificate. The star tracks the first linked site or the first watched site. Links open ${c.year===2024?'2024 accounts':'the full history in Finances'}. Dashes indicate unavailable values.</p>
       ${s.n?`<div class="scroll filings" role="region" tabindex="0" aria-label="Financial filings"><table><thead><tr><th>Watch</th><th>Filing</th>${fields.map(([k,v])=>`<th ${k===c.sort?'aria-sort="'+(c.desc?'descending':'ascending')+'"':''}><button data-sort="${k}">${v}${k===c.sort?c.desc?' ↓':' ↑':''}</button></th>`).join('')}</tr></thead><tbody>${rows.map(record).join('')}</tbody></table></div>`:'<p>No eligible filings. Try removing a filter.</p>'}</section>
       <section class="card"><div class="eyebrow">Source &amp; coverage</div><h2>How to read these results</h2><p>${text(info.limits)}</p>
       <p class="muted">Current links may differ from historic scope. Before text and outcome filters, ${a.ambiguous} cross-county certificates were excluded, ${a.unavailable} lacked a verified filing and ${a.invalid} failed balance or denominator checks. Statewide, ${a.unlinked} verified records lack current links. ${modern&&!d.payerMix?'Payer summary unavailable.':''}</p>
       <a href="${text(d.icrSources[c.year])}">NY ICR ${c.year} ↗</a> · <button class="link" data-tab="methods">Sources &amp; methods</button> · <button class="link" data-tab="benchmarks">Compare prices</button></section>`;
     $('csv').onclick=()=>download('NY-ICR-'+c.year+'.csv',csv(rows,c.year),'text/csv');
     $('memo').onclick=()=>download('NY-brief-'+c.year+'.txt',[...info.lines,info.limits,info.source,d.release,'',...rows.slice(0,10).map(r=>textForName(r)+' · '+names[c.sort]+' '+format(c.sort,r[c.sort]))].join('\n\n'),'text/plain');
     $('print').onclick=()=>window.print();
     if($('svg'))$('svg').onclick=()=>download('NY-margin-'+c.year+'.svg',section.querySelector('.cloud').outerHTML,'image/svg+xml');
     if(focus)$(focus)?.focus({preventScroll:true});
   }
   function ask(value){
     draft=value;
     try{
       Object.assign(c,question(value,counties,c.year));
       msg='Ranked by '+names[c.sort].toLowerCase()+' · '+c.year+' · '+(c.county||'New York State');
       paint('question');
     }catch(e){$('answer').textContent=e.message+' Previous results unchanged.'}
   }
   function changed(focus){draft='';msg='';paint(focus)}
   section.onsubmit=e=>{
     e.preventDefault();
     const value=e.target.querySelector('input').value.trim();
     if(e.target.id==='ask')ask(value);
     else if(e.target.id==='find'){c.query=value;changed()}
     else if(e.target.id==='make'){
       if(!value||groups.some(v=>v.name.toLowerCase()===value.toLowerCase())||groups.length>=30){
         $('notice').textContent='Enter a unique group name. You can keep up to 30 groups.';return;
       }
       const who=c.group==='watch'?watch:c.group?groups[+c.group-1]?.ids:null;
       const ids=cohort(d,c,who).rows.flatMap(v=>v.links);
       if(!ids.length){$('notice').textContent='No filings to save.';return}
       groups.push({name:value,ids});save();c.group=String(groups.length);changed('st-group');
     }
   };
   section.oninput=e=>{if(e.target.id==='st-year')$('yr').textContent=e.target.value};
   section.onchange=e=>{
     const k=e.target.dataset.set;
     if(!Object.hasOwn(c,k))return;
     c[k]=k==='year'?+e.target.value:e.target.value;
     changed('st-'+k);
   };
   section.onclick=e=>{
     const btn=e.target.closest('button');
     if(!btn)return;
     const a=btn.dataset;
     if(a.example){ask(examples[a.example]);return}
     if(a.star)toggle(a.star);
     else if(a.year)c.year=+a.year;
     else if(a.sort){c.desc=c.sort===a.sort?!c.desc:false;c.sort=a.sort}
     else if(btn.id==='direction')c.desc=!c.desc;
     else if(btn.id==='clear')Object.assign(c,initial);
     else if(btn.id==='forget'){groups.splice(+c.group-1,1);c.group='';save()}
     else return;
     changed(btn.id);
     if(a.star||a.year||a.sort)section.querySelector(a.star?'[data-star="'+a.star+'"]':a.year?'[data-year="'+a.year+'"]':'[data-sort="'+a.sort+'"]')?.focus({preventScroll:true});
   };
   section.onmouseover=section.onfocusin=e=>{
     const mark=e.target.closest('[data-note]');
     if(mark)$('dotnote').textContent=mark.dataset.note;
   };
   paint();
 }
 return {setup,current,mount,cohort,summary,report,question,csv,plot};
})();
if(typeof module!=='undefined')module.exports=AtlasStudio;
