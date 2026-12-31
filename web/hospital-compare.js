'use strict';

const TOPICS = {safety:'Patient safety', infection:'Infections', payer:'Audited payer mix', sparcs:'Discharges by payer', cms_outcomes:'CMS readmissions', readmissions:'NY preventable readmissions'};
const DEFAULTS = {safety:'PSI03 · Pressure Ulcer Rate', infection:'SSI Hip',
  sparcs:'Medicare',cms_outcomes:'Hybrid_HWR - Hybrid Hospital-Wide All-Cause Readmission Measure (HWR)',payer:'Acute · Adults & peds discharges (exc newborn) · Group: Medicare'};
const COLORS = ['#115c50','#ad5325','#48559b','#913b6a','#26748a','#635820'];
const MAX_SITES = COLORS.length;
const RADII = [10,25,50,100];
const BED_BANDS = {'0-49':[0,49],'50-149':[50,149],'150-299':[150,299],'300+':[300,Infinity]};

function readSelection(query, catalog) {
  const params = new URLSearchParams(query);
  const exists = id => Object.hasOwn(catalog.sites, id);
  const anchor = params.get('site') || '';
  const peers = [...new Set(params.getAll('peer'))].filter(id => id !== anchor && exists(id));
  const tab = params.get('tab');
  const scope = params.get('scope');
  const choices = {};
  for (const [key, dataset] of Object.entries(catalog.categories)) {
    choices[key] = dataset.measures.find(m => m.id === params.get(key))?.id ||
      (dataset.measures.find(m => m.label === DEFAULTS[key]) || dataset.measures[0]).id;
  }
  return {anchor:exists(anchor) ? anchor : '', peers:exists(anchor) ? peers.slice(0,MAX_SITES-1) : [],
    radius:RADII.includes(Number(params.get('radius'))) ? Number(params.get('radius')) : 50,
    type:Object.values(catalog.sites).some(s=>s.type===params.get('type')) ? params.get('type') : '',
    beds:Object.hasOwn(BED_BANDS,params.get('beds')) ? params.get('beds') : '',
    scope:['system','local','nearby','all'].includes(scope) ? scope : catalog.sites[anchor]?.system ? 'system' : 'local',
    archive:params.get('archive')||'', fromYear:/^\d{4}$/.test(params.get('from')||'')?params.get('from'):'',
    year:/^\d{4}$/.test(params.get('year')||'')?params.get('year'):'',
    tab:Object.hasOwn(TOPICS,tab) ? tab : 'safety', choices};
}

function queryFor(state) {
  const p = new URLSearchParams();
  if (state.anchor) p.set('site',state.anchor);
  state.peers.forEach(id => p.append('peer',id));
  p.set('scope',state.scope); p.set('tab',state.tab);
  if(state.radius && state.radius!==50)p.set('radius',String(state.radius));
  if(state.type)p.set('type',state.type);
  if(state.archive)p.set('archive',state.archive);
  if(state.fromYear)p.set('from',state.fromYear);
  if(state.year)p.set('year',state.year);
  if(state.beds)p.set('beds',state.beds);
  for (const [key,id] of Object.entries(state.choices)) p.set(key,id);
  return p.toString();
}

function milesBetween(a,b){
  const valid=p=>Array.isArray(p) && p.length===2 && p.every(Number.isFinite) && Math.abs(p[0])<=90 && Math.abs(p[1])<=180;
  if(!valid(a)||!valid(b))return null;
  const rad=d=>d*Math.PI/180;
  const h=Math.sin(rad(b[0]-a[0])/2)**2 + Math.cos(rad(a[0]))*Math.cos(rad(b[0]))*Math.sin(rad(b[1]-a[1])/2)**2;
  return 3958.76*2*Math.asin(Math.sqrt(Math.max(0,Math.min(1,h))));
}

function cohortSites(sites,state) {
  const a = sites[state.anchor];
  if (!a) return [];
  return Object.keys(sites).filter(id => {
    if (id === state.anchor) return false;
    const s = sites[id], band=BED_BANDS[state.beds];
    if (state.type && s.type!==state.type) return false;
    if (band && (!Number.isInteger(s.beds) || s.beds<band[0] || s.beds>band[1])) return false;
    if (state.scope==='nearby'){
      const miles=milesBetween(a.point,s.point);
      return miles!==null && miles<=state.radius;
    }
    if (state.scope === 'system') return Boolean(a.system && s.system === a.system);
    if (state.scope === 'local') return Boolean(a.fips && s.fips === a.fips);
    return true;
  }).sort((i,j) => (state.scope==='nearby' ? milesBetween(a.point,sites[i].point)-milesBetween(a.point,sites[j].point) : 0)
    || sites[i].name.localeCompare(sites[j].name) || i.localeCompare(j));
}

function eligiblePeers(sites,state) {
  return cohortSites(sites,state).filter(id=>!state.peers.includes(id));
}

// A site's current certificate also carries filings from before the site joined it. A site with any
// withheld year gets its own reporting key, so that year reads as withheld and other sites keep theirs.
function reviewSites(catalog,links){
  links.apply(catalog);
  for(const [id,s] of Object.entries(catalog.sites)){
    s.opens=links.table.opened[id]||0;
    const years=links.withheld(id);
    if(!years.length)continue;
    const kind=links.table.notes[id][0];
    s.withheld=Object.fromEntries(years.map(y=>[y,kind==='site not open'?'This site had not opened in this filing year.':
      kind==='separate filing'?'Filing withheld. This hospital filed separately that year.':'Filing withheld. It covers another hospital.']));
    // The review clears a certificate that never covered the site. Keep it as the key, so each year gives its reason.
    s.filing=s.certificate||s.hfisCertificate;
    s.certificate=s.filing+' · PFI '+id;
    s.filed=links.table.sites[s.filing]||{};
  }
  catalog.cms_sites={};
  for(const [id,s] of Object.entries(catalog.sites))if(s.ccn)(catalog.cms_sites[s.ccn]??=[]).push(id);
  return catalog;
}
function reviewRows(data,sites){
  return Object.fromEntries(Object.entries(data).map(([year,rows])=>{
    const own={...rows};
    for(const [id,s] of Object.entries(sites))if(s.filing){
      if(s.withheld[year])own[s.certificate]=[null,s.withheld[year]];
      else if(rows[s.filing])own[s.certificate]=rows[s.filing];
      // A filing can leave out this service. Say there was none only when the review found none.
      else if(!s.filed[year])own[s.certificate]=[null,'No filing under this certificate that year.'];
    }
    return [year,own];
  }));
}

function reporterKey(site,id,tab){return tab==='payer'?site.certificate:tab==='cms_outcomes'?site.ccn:id;}
// The reporter a site belongs to in one year. A hospital whose filing is withheld still filed somewhere, so it
// counts on its own. A site that had not opened, or has no verified identifier, counts as nothing.
function reporterInYear(site,id,tab,year){
  if(tab==='payer'&&site.opens>+year)return null;
  if(tab==='payer'&&site.withheld?.[year])return 'withheld:'+id;
  return (tab==='payer'&&site.filing)||reporterKey(site,id,tab)||null;
}
function reporterLabel(tab){return tab==='payer'?'certificate':tab==='cms_outcomes'?'CCN':'PFI';}
function seriesFor(sites,state) {
  const groups = new Map();

  for (const id of [state.anchor,...state.peers].filter(Boolean)) {
    const site = sites[id], key = reporterKey(site,id,state.tab);
    const token = key || 'missing:'+id;
    if (!groups.has(token)) groups.set(token,{key, names:[], ids:[]});
    const g = groups.get(token); g.names.push(site.name); g.ids.push(id);
  }
  return [...groups.values()];
}

function annualBenchmarks(sites,state,years,data){
  const ids=cohortSites(sites,state),anchorKey=reporterKey(sites[state.anchor],state.anchor,state.tab);
  const groups=new Map();
  for(const id of ids){const key=reporterKey(sites[id],id,state.tab),token=key||'missing:'+id;
    if(!groups.has(token))groups.set(token,{key,ids:[]});groups.get(token).ids.push(id);}
  const keys=[...groups.values()].map(g=>g.key).filter(k=>k && k!==anchorKey);
  const result={};
  for(const year of years){
    // Two keys can hold the same filing, so count each filing once and leave out the starting one.
    const rows=data[year]||{},start=rows[anchorKey],observed=[...new Set(keys.map(k=>rows[k]))].filter(r=>Number.isFinite(r?.[0])&&r!==start);
    let usable=observed,version='',reason='';
    if(['safety','readmissions'].includes(state.tab)){
      const versions=new Set(observed.map(r=>r[1]).filter(Boolean));
      version=Number.isFinite(rows[anchorKey]?.[0]) ? (rows[anchorKey][1] || '') :
        versions.size===1?[...versions][0]:'';
      usable=version?observed.filter(r=>r[1]===version):[];
      if(observed.length && !version)reason='No single comparable software version';
    }
    const vals=usable.map(r=>r[0]).sort((a,b)=>a-b), count=vals.length,mid=Math.floor(count/2);
    const value=count?(count%2?vals[mid]:(vals[mid-1]+vals[mid])/2):null;
    const details=[...groups.values()].map(g=>{
      const r=rows[g.key];let why='';
      if(!g.key)why='No verified '+reporterLabel(state.tab)+' link';
      else if(g.key===anchorKey||r&&r===start)why='Shares the starting reporting entity';
      else if(!Number.isFinite(r?.[0]))why=r?.[1]||'No published numeric result';
      else if(['safety','readmissions'].includes(state.tab) && (!version||r[1]!==version))why='Software version unavailable or incompatible';
      return {...g,why,value:r?.[0]??null};
    });
    const reporters=new Set(ids.map(id=>reporterInYear(sites[id],id,state.tab,year)).filter(Boolean));
    reporters.delete(reporterInYear(sites[state.anchor],state.anchor,state.tab,year));
    const possible=reporters.size;
    result[year]={value,count,possible,version,details,reason:reason || (count?'':'No eligible numeric results')};
  }
  return result;
}

function splitPayer(label) {
  const pos = label.lastIndexOf(' · ');
  return [label.slice(0,pos),label.slice(pos+3)];
}

function pointFor(data,year,group) {
  if (!group.key) return [null,'No verified certificate or Medicare reporting identifier for this hospital'];
  if (!Object.hasOwn(data,year)) return [null,'This measure and unit are absent for this year'];
  return data[year][group.key] || [null,'No matching result published for this reporter'];
}

function canConnect(tab, previousYear, previous, year, current) {
  return year === previousYear + 1 && Number.isFinite(previous?.[0]) && Number.isFinite(current?.[0])
    && (['payer','sparcs'].includes(tab) || (['safety','readmissions'].includes(tab) && Boolean(current[1]) && previous[1] === current[1]));
}

function archiveWindows(rows){
  const windows=new Map();
  for(const row of rows){
    const key=row[1]&&row[2]?row[1]+'/'+row[2]:'dates unavailable '+row[0];
    if(!windows.has(key))windows.set(key,[]);
    windows.get(key).push(row);
  }
  const result=[...windows.values()].map(releases=>{
    releases.sort((a,b)=>a[0].localeCompare(b[0]));
    return {releases,latest:releases.at(-1)};
  }).sort((a,b)=>(a.latest[2]||'').localeCompare(b.latest[2]||'')||(a.latest[1]||'').localeCompare(b.latest[1]||''));
  return result.map((w,i)=>({...w,overlap:!!(w.latest[1] && w.latest[2] && result.some((v,j)=>i!==j && v.latest[1] && v.latest[2] && w.latest[1]<=v.latest[2] && v.latest[1]<=w.latest[2]))}));
}

function payerLines(a,b,key,group,mapping){
  function values(part){
    return new Map(part.labels.map((label,i)=>[label,part.rows[key]?.[i]===undefined?-1:part.rows[key][i]]));
  }
  const left=values(a),right=values(b);
  return [...new Set([...left.keys(),...right.keys()])].filter(label=>mapping[label.trim().toLowerCase()]===group)
    .map(label=>{
      const counts=[left.has(label)?left.get(label):-1,right.has(label)?right.get(label):-1];
      return {label,counts,delta:counts.every(n=>Number.isFinite(n)&&n>=0)?counts[1]-counts[0]:null};
    }).filter(row=>row.counts.some(n=>n!==-1)).sort((x,y)=>Math.abs(y.delta||0)-Math.abs(x.delta||0)||x.label.localeCompare(y.label));
}

function payerChange(a,b,index,group,mapping){
  const counts=[a,b].map(row=>row?.[0]>0 && row[3][index] && !row[2].some(label=>mapping[label.trim().toLowerCase()]===group)?row[1][index]:null);
  const shares=counts.map((n,i)=>n===null?null:100*n/[a,b][i][0]);
  const complete=counts.every(Number.isFinite);
  return {counts,shares,count:complete?counts[1]-counts[0]:null,points:complete?shares[1]-shares[0]:null};
}

function comparePage() {
  const $ = id => document.getElementById(id);
  const el = (tag,text) => {const n=document.createElement(tag); n.textContent=text; return n;};
  const fmt = value => new Intl.NumberFormat('en-US',{maximumSignificantDigits:4}).format(value);
  const display = (value,unit) => fmt(value)+(unit==='%'?'%':'');
  const svgEl = (tag,attrs,text) => {
    const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [k,v] of Object.entries(attrs)) n.setAttribute(k,v);
    if(text!==undefined)n.textContent=text;
    return n;
  };
  let catalog, state, request=0, currentBrief=null;
  const cache = new Map();

  function optionList(id, items, current) {
    const s=$(id);s.replaceChildren(...items.map(([v,t])=>new Option(t,v)));s.value=current;
  }
  function siteLabel(id) {const s=catalog.sites[id];return s.name+' · '+s.city+' · PFI '+id;}
  function updateUrl() {
    history.replaceState(null,'',location.pathname+'?'+queryFor(state));
    $('shareFallback').hidden=true; $('message').textContent='';
  }
  function cohortLabel(){
    const s=catalog.sites[state.anchor];
    const place=state.scope==='nearby'? 'Within '+state.radius+' miles of '+(s?.name||'starting hospital') :
      state.scope==='system'?s?.system||'No confirmed system':state.scope==='local'?(s?.fips?s.county+' County':'No matched county'):'New York State';
    return [place,state.type||'all hospital types',state.beds?state.beds+' staffed adult acute-care beds':'all bed sizes'].join(' · ');
  }
  function peerControls() {
    const site=catalog.sites[state.anchor];
    $('anchor').value=state.anchor; $('scope').value=state.scope;
    $('radiusLabel').hidden=state.scope!=='nearby';$('radius').value=String(state.radius);
    $('type').value=state.type;$('beds').value=state.beds;
    const ids=eligiblePeers(catalog.sites,state);
    optionList('candidate',[['','Choose a peer'],...ids.map(id=>{
      const s=catalog.sites[id], distance=state.scope==='nearby'?milesBetween(site.point,s.point).toFixed(1)+' mi · ':'';
      return [id,distance+siteLabel(id)+' · '+(s.beds===null?'beds unavailable':s.beds+' beds')];
    })],'');
    $('add').disabled=true;
    $('candidate').disabled=!ids.length || state.peers.length>=MAX_SITES-1;
    $('scope').disabled=!site;$('share').disabled=!site;
    const group=cohortLabel();
    $('filterNote').textContent=(state.scope==='nearby' ? 'Straight-line miles between HFIS locations. '+(!site?.point?'Starting location unavailable. ':'') : '')+
      'Beds are staffed adult acute-care beds on '+catalog.capacity.date+'. Sites without a count are omitted from bed-range filters. ';
    const capacitySource=el('a','NYSDOH bed snapshot');capacitySource.href=catalog.capacity.landing;capacitySource.target='_blank';capacitySource.rel='noopener noreferrer';$('filterNote').append(capacitySource);
    $('pool').textContent=!site?'Choose a starting hospital to see its peers.':
      group+' · '+ids.length+' further hospital sites available. '+(ids.length?'Choose up to '+(MAX_SITES-1)+' peers.':'Try another peer group.');
    $('selection').replaceChildren();
    for(const id of [state.anchor,...state.peers].filter(Boolean)){
      const chip=el('span',catalog.sites[id].name);chip.className='chip';
      if(id!==state.anchor){
        const b=el('button','×');b.type='button';b.setAttribute('aria-label','Remove '+siteLabel(id));
        b.onclick=()=>{state.peers=state.peers.filter(x=>x!==id);updateUrl();peerControls();draw();$('candidate').focus();};
        chip.append(b);
      }
      $('selection').append(chip);
    }
    $('back').href=site?'./#hospitals/site/'+encodeURIComponent(state.anchor):'./#hospitals';
    $('back').textContent=site?'← '+site.name:'← Hospital directory';
  }

  function measures(){
    const tab=state.tab,ds=catalog.categories[tab];
    const metric=ds.measures.find(m=>m.id===state.choices[tab]);
    const payer=tab==='payer';
    $('serviceLabel').hidden=!payer;
    let available=ds.measures;
    if(payer){
      const service=splitPayer(metric.label)[0];
      const services=[...new Set(ds.measures.map(m=>splitPayer(m.label)[0]))];
      optionList('service',services.map(s=>[s,s]),service);
      available=ds.measures.filter(m=>splitPayer(m.label)[0]===service);
    }
    if(payer)available.sort((a,b)=>Number(splitPayer(b.label)[1].startsWith('Group: '))-Number(splitPayer(a.label)[1].startsWith('Group: ')));
    $('metricLabel').textContent=payer?'Trend and benchmark (group or original line)':'Measure and unit';
    optionList('measure',available.map(m=>[m.id,payer?splitPayer(m.label)[1]:m.label+' ('+m.unit+')']),metric.id);
    for(const b of $('categories').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.tab===tab));
    $('chartTitle').textContent=({infection:'Infection trends',sparcs:'Inpatient discharges by primary payer',payer:'Audited payer mix'}[tab]||TOPICS[tab]+' trends');
    $('scopeNote').textContent=payer?'Audited ICR filing certificate · share of the selected service total':
      'Hospital facility ID (PFI) · '+metric.unit;
    $('method').textContent=payer?'Each line follows the filing that covered the hospital in each year. Years covered by another hospital’s filing are withheld. Campuses covered by the same filing in every year share one line. A campus that joined later keeps its own line, which repeats the shared filing from then on. The service sets the denominator. Earlier filings describe the filer’s operations in that year. Each payer line retains its filed definition.':
      tab==='safety'?'Rates are risk-adjusted. Lines connect consecutive years only when the published measure, unit and software version match.':
      'Dots are annual observations. Model and surveillance changes can affect comparisons across years. The 2024 technical report uses its own published indicator names.';
    if(tab==='cms_outcomes'){
      $('chartTitle').textContent='Medicare readmissions';$('scopeNote').textContent='Medicare reporting entity (CCN) · risk-standardized percentage';
      $('method').textContent='Each mark describes the complete CMS performance period. The reviewed provider links identify reporting entities. Campuses sharing a CCN contribute one result.';
    }else if(tab==='readmissions')$('method').textContent='NY SPARCS potentially preventable readmissions per 100 at-risk admissions. Comparisons use a common software version.';
    else if(tab==='sparcs')$('method').textContent='Each inpatient discharge counts once under its published primary payer for the reporting facility. Discharges without a released PFI cannot be assigned to a hospital.';
    return metric;
  }

  function plot(years,groups,data,unit,bench) {
    const host=$('plot');host.replaceChildren();$('legend').replaceChildren();
    const vals=groups.flatMap(g=>years.map(y=>pointFor(data,y,g)[0])).filter(Number.isFinite);
    vals.push(...years.map(y=>bench[y].value).filter(Number.isFinite));
    if(!vals.length){const p=el('p','No numeric results for these hospitals and this measure. The annual table shows the available evidence.');p.className='empty';host.append(p);return;}
    const w=880,h=270,left=66,right=24,top=15,bottom=32;
    const min=Math.min(0,...vals),max=Math.max(0,...vals),span=max-min||1;
    const x=year=>years.length===1?(left+w-right)/2:left+years.indexOf(year)/(years.length-1)*(w-left-right);
    const y=value=>h-bottom-(value-min)/span*(h-top-bottom);
    const svg=svgEl('svg',{viewBox:'0 0 '+w+' '+h,class:'plot',role:'img','aria-label':$('chartTitle').textContent+' in '+unit+'. Values and reporting details follow in the annual table.'});
    for(let i=0;i<=4;i++){
      const v=min+i*span/4;
      svg.append(svgEl('line',{x1:left,y1:y(v),x2:w-right,y2:y(v),class:'axis'}),
        svgEl('text',{x:left-8,y:y(v)+4,'text-anchor':'end',class:'tick'},display(v,unit)));
    }
    years.forEach((yr,i)=>{if(i===0||i===years.length-1||(i%2===0 && i!==years.length-2))
      svg.append(svgEl('text',{x:x(yr),y:h-7,'text-anchor':'middle',class:'tick'},yr));});
    const benchLegend=el('span',''), diamond=el('b','◆');
    benchLegend.append(diamond,document.createTextNode(' Peer median'));$('legend').append(benchLegend);
    const peerMarks=[];
    for(const yr of years){
      const b=bench[yr];if(b.value===null)continue;
      const px=x(yr),py=y(b.value),d=5;
      const marker=svgEl('polygon',{points:[[px,py-d],[px+d,py],[px,py+d],[px-d,py]].map(p=>p.join(',')).join(' '),fill:'none',stroke:'#253630','stroke-width':2});
      marker.append(svgEl('title',{},yr+' peer median: '+display(b.value,unit)+' · '+b.count+' reporters'));peerMarks.push(marker);
    }
    groups.forEach((g,i)=>{
      const color=COLORS[i], name=g.names.join(' / '),legend=el('span',''),swatch=el('i','');
      swatch.style.background=color;legend.append(swatch,document.createTextNode(name+(state.tab==='payer'&&g.key?' · '+g.key:'')));$('legend').append(legend);
      let prev,prevYear;
      for(const yr of years){
        const row=pointFor(data,yr,g),v=row[0];
        if(canConnect(state.tab,prevYear,prev,yr,row))svg.append(svgEl('line',{x1:x(prevYear),y1:y(prev[0]),x2:x(yr),y2:y(v),stroke:color,'stroke-width':2}));
        if(Number.isFinite(v)){
          const dot=svgEl('circle',{cx:x(yr),cy:y(v),r:4,fill:color,stroke:'white','stroke-width':1});
          dot.append(svgEl('title',{},name+' · '+yr+' · '+display(v,unit)+' '+(unit==='%'?'':unit)));svg.append(dot);
        }
        prev=row;prevYear=yr;
      }
    });
    svg.append(...peerMarks);
    const box=el('div','');box.className='plot-scroll';box.append(svg);host.append(box);
  }

  function readmissionChart(periods,groups,data,metric,bench){
    const host=$('plot');host.replaceChildren();$('legend').replaceChildren();
    const num=x=>x===null||x===undefined||String(x).trim()===''||!Number.isFinite(Number(x))?null:Number(x);
    for(const p of periods){
      host.append(el('h3',p));const rows=groups.map(g=>({label:g.names.join(' / ')+' · CCN '+(g.key||'unlinked'),r:pointFor(data,p,g)}));
      rows.push({label:'Peer median · '+bench[p].count+' eligible reporters',r:[bench[p].value]});
      const max=Math.max(1,...rows.flatMap(({r})=>[r[0],num(r[5])]).filter(Number.isFinite))*1.08;
      for(const {label,r} of rows){
        const row=el('div','');row.className='cms-interval';row.append(el('span',label));
        if(!Number.isFinite(r[0])){row.append(el('span',r[1]||'Unavailable'));host.append(row);continue;}
        const svg=svgEl('svg',{viewBox:'0 0 320 22',role:'img','aria-label':label+' '+display(r[0],metric.unit)});
        const x=v=>8+v/max*304,lo=num(r[4]),hi=num(r[5]);
        svg.append(svgEl('line',{x1:8,x2:312,y1:11,y2:11,stroke:'#d5dfda'}));
        if(lo!==null&&hi!==null)svg.append(svgEl('line',{x1:x(lo),x2:x(hi),y1:11,y2:11,stroke:'#315e76','stroke-width':4}));
        svg.append(svgEl('circle',{cx:x(r[0]),cy:11,r:5,fill:'#115c50'}));
        row.append(svg,el('strong',display(r[0],metric.unit)+(lo!==null&&hi!==null?' ('+lo+'–'+hi+'%)':'')));host.append(row);
      }
    }
  }

  function annualTable(years,groups,data,metric,bench){
    const table=el('table','');const head=table.createTHead().insertRow();
    for(const title of ['Reporting period','Reporting site or entity','Value','Denominator','95% limits','Source detail','Peer median','Eligible peers'])head.append(el('th',title));
    const body=table.createTBody(), ds=catalog.categories[state.tab];
    for(const yr of [...years].reverse())for(const group of groups){
      const r=pointFor(data,yr,group), tr=body.insertRow(), a=el('a',String(yr)), source=ds.sources[yr];
      if(source){a.href=source; a.target='_blank';a.rel='noopener noreferrer';tr.insertCell().append(a);}
      else tr.insertCell().textContent=yr;
      tr.insertCell().textContent=group.names.join(' / ')+' · '+(reporterLabel(state.tab)+' ')+(group.key||'unavailable');
      tr.insertCell().textContent=r[0]===null?'Unavailable':display(r[0],metric.unit);
      tr.insertCell().textContent=r[2]!==null && r[2]!==undefined && r[2]!==''?r[2]:'—';
      tr.insertCell().textContent=[r[4],r[5]].every(x=>x!==null&&x!==undefined&&String(x).trim()!==''&&Number.isFinite(Number(x)))?r[4]+' to '+r[5]:'—';
      tr.insertCell().textContent=r[0]===null?r[1]:[r[1]?'Version '+r[1]:'',r[6]].filter(Boolean).join(' · ')||'Published value';
      const b=bench[yr];tr.insertCell().textContent=b.value===null?b.reason:display(b.value,metric.unit)+(b.version?' ('+b.version+')':'');
      const inspect=el('button',b.count+' / '+b.possible);inspect.type='button';
      inspect.setAttribute('aria-label','Inspect '+yr+' peer benchmark, '+b.count+' of '+b.possible+' eligible');
      inspect.onclick=()=>{ $('peerEvidence').open=true;$('inspectPeriod').value=String(yr);inspectPeers();$('inspectPeriod').focus();};
      tr.insertCell().append(inspect);
    }
    $('table').replaceChildren(table);
  }

  function inspectPeers(){
    if(!currentBrief)return;
    const period=$('inspectPeriod').value,b=currentBrief.bench[period],unit=currentBrief.metric.unit;
    const host=$('inspectTable');host.replaceChildren();if(!b)return;
    host.append(el('p',b.count+' eligible of '+b.possible+' other identified reporters · Median '+(b.value===null?'unavailable':display(b.value,unit))));
    const t=el('table',''),h=t.createTHead().insertRow();
    for(const label of ['Hospital / reporting ID','Distance from start','Staffed beds by site','Value','Eligibility'])h.append(el('th',label));
    const body=t.createTBody();
    for(const item of b.details){
      const tr=body.insertRow(),sites=item.ids.map(i=>catalog.sites[i]);
      tr.insertCell().textContent=sites.map(s=>s.name).join(' / ')+' · '+reporterLabel(state.tab)+' '+(item.key||'unavailable');
      tr.insertCell().textContent=sites.map(s=>{const d=milesBetween(catalog.sites[state.anchor].point,s.point);return d===null?'Unavailable':d.toFixed(1)+' mi';}).join(' / ');
      tr.insertCell().textContent=sites.map(s=>s.beds??'Unavailable').join(' / ');
      tr.insertCell().textContent=item.value===null?'Unavailable':display(item.value,unit);
      tr.insertCell().textContent=item.why||'Included';
    }
    host.append(t);
  }

  function sourceLineDetail(cell,group,payer,from,to,service){
    const det=el('details',''),summary=el('summary',payer);det.append(summary);cell.replaceChildren(det);
    const parts=catalog.mixes[state.tab].services.find(m=>m.label===service)?.lines;
    if(!parts){det.append(el('p','Source lines unavailable for this pair.'));return;}
    const source=catalog.mixes[state.tab].sources,holder=el('div','');det.append(holder);
    let busy=false,ready=false;
    det.ontoggle=async()=>{
      if(!det.open||ready||busy)return;
      busy=true;holder.textContent='Loading published payer lines…';
      try{
        const years=await fetchPart(parts);
        if(!years[from]||!years[to])throw Error('The source lines are unavailable for this pair.');
        const [a,b]=await Promise.all([fetchPart(years[from]),fetchPart(years[to])]);
        const rows=payerLines(a,b,catalog.sites[group.ids[0]].filing||group.key,payer,catalog.payer_labels);
        const table=el('table',''),head=table.createTHead().insertRow();
        for(const title of ['Published line',from,to,'Count change'])head.append(el('th',title));
        const tbody=table.createTBody();
        for(const line of rows){
          const tr=tbody.insertRow();
          for(const v of [line.label||'Blank payer label',...line.counts.map(n=>n===null?'Omitted':n===-1?'No source row':n.toLocaleString('en-US')),line.delta===null?'—':line.delta.toLocaleString('en-US',{signDisplay:'exceptZero'})])tr.insertCell().textContent=v;
        }
        holder.replaceChildren(table,el('small','A missing or renamed source line has no comparable count change.'));
        for(const y of [from,to]){const a=el('a',y+' source');a.href=source[y];holder.append(document.createTextNode(' · '),a);}
        ready=true;
      }catch(e){holder.textContent=e.message+' Close and reopen to retry.';}finally{busy=false;}
    };
  }
  function changes(host,group,data,from,to,service){
    if(!from)return;
    const a=data[from]?.[group.key],b=data[to]?.[group.key];
    host.append(el('h4',from+' to '+to+' · change in payer mix'));
    if(!a?.[0]||!b?.[0]){
      for(const [year,r] of [[from,a],[to,b]])host.append(el('p',year+' · '+(r?.[0]?r[0].toLocaleString('en-US')+' total':r?.[1]||'No reconciled breakdown')));
      return;
    }
    const signed=(n,d=0)=>new Intl.NumberFormat('en-US',{signDisplay:'exceptZero',maximumFractionDigits:d,minimumFractionDigits:d}).format(n);
    host.append(el('p','Total service volume: '+a[0].toLocaleString('en-US')+' → '+b[0].toLocaleString('en-US')+' ('+signed(b[0]-a[0])+').'));
    const table=el('table',''),head=table.createTHead().insertRow();
    for(const title of ['Payer',from+' count',to+' count','Count change',from+' share',to+' share','Change (pp)'])head.append(el('th',title));
    const body=table.createTBody(),diverging=[];
    const ranked=catalog.payer_groups.map((name,i)=>({name,fields:payerChange(a,b,i,name,catalog.payer_labels)}))
      .sort((x,y)=>(Math.abs(y.fields.points??0)-Math.abs(x.fields.points??0))||x.name.localeCompare(y.name));
    const shifts=ranked.filter(x=>Number.isFinite(x.fields.points)),largest=shifts[0];
    if(largest&&Math.abs(largest.fields.points)>=0.05)host.append(el('p','Largest measured share change: '+largest.name+' '+signed(largest.fields.points,1)+' percentage points. Open a payer below to see the published lines.'));
    for(const {name,fields} of ranked){
      const row=body.insertRow();
      const [left,right]=fields.counts,[start,end]=fields.shares;
      if(fields.points>0 && fields.count<=0)diverging.push(name+' gained share while its reported count '+(fields.count===0?'held steady':'fell')+' and total volume fell.');
      if(fields.points<0 && fields.count>=0)diverging.push(name+' lost share while its reported count '+(fields.count===0?'held steady':'rose')+' and total volume rose.');
      const pct=x=>x===null?'Unavailable':x.toFixed(1)+'%';
      for(const v of [name,left?.toLocaleString('en-US')??'Unavailable',right?.toLocaleString('en-US')??'Unavailable',
        fields.count===null?'—':signed(fields.count),pct(start),pct(end),fields.points===null?'—':signed(fields.points,1)])row.insertCell().textContent=v;
      sourceLineDetail(row.cells[0],group,name,from,to,service);
    }
    const wrap=el('div','');wrap.className='scroll';wrap.append(table);host.append(wrap,el('small','Percentage points (pp) compare the two shares. A share can rise while its count falls if total volume falls faster. Groups with unreported source lines have no change estimate.'));
    if(diverging.length)host.append(el('p',diverging.join(' ')));
  }

  function composition(groups,data,year,service,from){
    const host=$('composition');host.replaceChildren();host.append(el('h3',service+' · '+year));
    const labels=catalog.payer_groups,colors=['#166761','#be792d','#58458a','#3064aa','#767c79'];
    const key=el('div','');
    for(const [i,name] of labels.entries()){
      const item=el('span',name),swatch=el('i','');item.style.marginRight='1em';swatch.style.cssText='display:inline-block;width:.7em;height:.7em;margin-right:.3em;background:'+colors[i];item.prepend(swatch);key.append(item);
    }
    host.append(key);
    if(state.tab==='payer')host.append(el('p','Shares divide each group’s reported counts by the reconciled service total. Omitted source lines are identified below.'));
    for(const g of groups){
      const r=data[year]?.[g.key],name=g.names.join(' / ');
      host.append(el('h4',name));changes(host,g,data,from,year,service);
      if(!r?.[0]){host.append(el('p',r?.[1]||'No reconciled breakdown for this reporter and period.'));continue;}
      const [total,counts,omitted,reported]=r,bar=el('div','');bar.className='payer-stack';bar.style.cssText='display:flex;width:100%;height:20px;margin:4px 0;border:1px solid #c2cec9';
      const parts=labels.map((group,i)=>{
        if(!reported[i])return group+' · no reported line';
        const pct=100*counts[i]/total, text=group+' '+pct.toFixed(1)+'% ('+counts[i].toLocaleString('en-US')+' reported)';
        if(counts[i]){const seg=el('i','');seg.style.cssText='display:block;width:'+pct+'%;background:'+colors[i];seg.title=text;bar.append(seg);}
        return text;
      });
      host.append(bar,el('p',parts.join(' · ')),el('small','Total '+total.toLocaleString('en-US')+(omitted.length?' · Unreported source lines: '+omitted.join(', '):'')));
    }
    const history=el('details','');history.append(el('summary','Compare the five payer shares across all years'));
    for(const g of groups){
      history.append(el('h4',g.names.join(' / ')));
      for(const yr of Object.keys(catalog.mixes[state.tab].sources).sort()){
        const r=data[yr]?.[g.key],row=el('div','');row.className='mix-history-row';row.append(el('span',yr));
        if(!r?.[0])row.append(el('small',r?.[1]||'No reconciled breakdown'));
        else{
          const bar=el('div','');bar.className='payer-stack';bar.style.cssText='display:flex;height:12px;min-width:8rem;flex:1;border:1px solid #c2cec9';
          const text=[];
          for(const [i,n] of r[1].entries()){
            const pct=100*n/r[0];text.push(labels[i]+': '+(r[3][i]?pct.toFixed(1)+'%':'unreported'));
            if(n){const seg=el('i','');seg.title=text.at(-1);seg.style.cssText='display:block;width:'+pct+'%;background:'+colors[i];bar.append(seg);}
          }
          bar.setAttribute('role','img');bar.setAttribute('aria-label',text.join(' · '));bar.title=text.join(' · ');
          row.append(bar,el('small',r[0].toLocaleString('en-US')+' total'));
        }
        history.append(row);
      }
    }
    host.append(history);
    const guide=el('details','');guide.append(el('summary','How published payers are grouped'));
    guide.append(el('p','Other government includes explicitly identified public programs outside Medicare and Medicaid. Other includes self-pay, workers’ compensation and ambiguous coverage such as unspecified managed care. Source labels changed between SPARCS releases.'));
    for(const group of labels)guide.append(el('p',group+' — '+Object.entries(catalog.payer_labels).filter(([,v])=>v===group).map(([k])=>k||'blank payer').join(', ')));
    host.append(guide);
    host.append(el('h3',state.tab==='payer'?'Selected payer trend and peer median':'Selected discharge measure and peer median'));
  }

  function showArchive(groups,part,records){
    const host=$('archiveResults');
    host.append(el('p','Each row summarizes the latest archived release for a distinct CMS measurement window. Overlapping windows share calendar time. CMS methods and eligible patients can change. The claims-based hospital-wide and hybrid measures have separate IDs.'));
    const catalogLink=el('a','CMS hospital archive');catalogLink.href='https://data.cms.gov/provider-data/archived-data/hospitals';host.append(catalogLink);
    const all=groups.flatMap(g=>archiveWindows(records[g.key]||[]).map(w=>w.latest)).filter(r=>Number.isFinite(r[3]));
    const upper=Math.max(5,Math.ceil(Math.max(0,...all.map(r=>Math.max(r[3],Number(r[6])||0)))/5)*5);
    host.append(el('p','Rate charts share a 0–'+upper+'% scale. Dots show risk-standardized rates and bars show available 95% limits.'));
    for(const g of groups){
      host.append(el('h4',g.names.join(' / ')+' · '+(g.key?'CCN '+g.key:'No verified CCN')));
      const windows=archiveWindows(records[g.key]||[]);
      if(!windows.length){host.append(el('p','No linked observation in these releases.'));continue;}
      const table=el('table',''),head=table.createTHead().insertRow();
      for(const title of ['Performance window','Rate','95% limits','Denominator','Latest release and earlier versions'])head.append(el('th',title));
      const body=table.createTBody();
      const rate=r=>Number.isFinite(r[3])?r[3].toFixed(1)+'%':r[3]||'Unavailable';
      const limits=r=>[r[5],r[6]].every(v=>v!==''&&Number.isFinite(Number(v)))?r[5]+'–'+r[6]+'%':'Unavailable';
      for(const {latest:r,releases,overlap} of windows){
        const row=body.insertRow(),period=[r[1]||'Unknown',r[2]||'Unknown'].join(' through ');
        row.insertCell().textContent=period+(overlap?' · overlaps another window':'');
        const value=row.insertCell();value.textContent=rate(r);
        if(Number.isFinite(r[3])){
          const x=n=>4+Math.min(upper,Math.max(0,n))/upper*112,svg=svgEl('svg',{viewBox:'0 0 120 14',width:120,height:14,role:'img','aria-label':rate(r)+' · limits '+limits(r)});
          svg.style.display='block';svg.append(svgEl('line',{x1:4,x2:116,y1:7,y2:7,stroke:'#d3ded8'}));
          if(limits(r)!=='Unavailable')svg.append(svgEl('line',{x1:x(r[5]),x2:x(r[6]),y1:7,y2:7,stroke:'#315e76','stroke-width':3}));
          svg.append(svgEl('circle',{cx:x(r[3]),cy:7,r:4,fill:'#115c50'}));value.append(svg);
        }
        row.insertCell().textContent=limits(r);row.insertCell().textContent=r[4]||'Unavailable';
        const cell=row.insertCell(),det=el('details','');det.append(el('summary',r[0]+' · '+releases.length+' release'+(releases.length===1?'':'s')));
        for(const obs of [...releases].reverse()){
          const line=el('p',''),link=el('a',obs[0]);link.href=catalog.archive.releases[obs[0]].url;
          line.append(link,document.createTextNode(' · '+obs[9]+' · '+obs[8]+' ('+part.id+') · '+rate(obs)+' · limits '+limits(obs)+' · denominator '+(obs[4]||'unavailable')+(obs[7]?' · CMS footnote '+obs[7]:'')));det.append(line);
        }
        cell.append(det);
      }
      const box=el('div','');box.className='scroll';box.append(table);host.append(box);
    }
  }

  function fetchPart(part){
    if(!cache.has(part.file))cache.set(part.file,verifiedJson(part.file,part.sha256).catch(e=>{cache.delete(part.file);throw e;}));
    return cache.get(part.file);
  }

  async function draw(){
    currentBrief=null;$('printBrief').disabled=true;$('exportBrief').disabled=true;
    $('printCopy').replaceChildren();$('benchmarkNote').textContent='';
    $('peerEvidence').hidden=true;$('inspectTable').replaceChildren();$('composition').replaceChildren();$('mixControls').hidden=true;
    $('archiveResults').replaceChildren();$('archivePanel').hidden=true;
    const ticket=++request, metric=measures();
    for(const id of ['plot','legend','table'])$(id).replaceChildren();
    $('retry').hidden=true;$('details').hidden=true;$('chartStatus').textContent='';
    if(!state.anchor){$('chartStatus').textContent='Select a starting hospital to view a trend.';return;}
    $('chartStatus').textContent='Loading annual values…';
    try{
      const source=catalog.mixes?.[state.tab];
      const mixService=state.tab==='payer'?splitPayer(metric.label)[0]:'All inpatient discharges';
      const mixPart=source?.services.find(s=>s.label===mixService);
      const archived=state.tab==='cms_outcomes'?catalog.archive?.measures:null;
      const part=archived?.find(m=>m.id===(state.archive||metric.label.split(' - ')[0]))||archived?.[0];
      const reviewed=file=>state.tab==='payer'?fetchPart(file).then(rows=>reviewRows(rows,catalog.sites)):fetchPart(file);
      const [data,mixData,archiveData]=await Promise.all([reviewed(metric),mixPart?reviewed(mixPart):null,part?fetchPart(part):null]);
      if(ticket!==request)return;
      const groups=seriesFor(catalog.sites,state);
      if(part){
        optionList('archiveMeasure',archived.map(m=>[m.id,m.label||m.id]),part.id);
        $('archivePanel').hidden=false;showArchive(groups,part,archiveData);
      }
      const published=Object.keys(catalog.categories[state.tab].sources).map(Number);
      const first=Math.min(...published),last=Math.max(...published);
      const years=metric.periods||Array.from({length:last-first+1},(_,i)=>first+i);
      if(mixData){
        const choices=Object.keys(source.sources).sort().reverse();
        const year=choices.includes(state.year)?state.year:choices[0];
        $('mixControls').hidden=false;optionList('mixYear',choices.map(y=>[y,y]),year);
        const earlier=choices.filter(y=>y<year),from=earlier.includes(state.fromYear)?state.fromYear:earlier[0]||'';
        optionList('mixFrom',earlier.length?earlier.map(y=>[y,y]):[['','No earlier year']],from);
        $('mixFrom').disabled=!earlier.length;
        composition(groups,mixData,year,mixService,from);
      }
      const bench=annualBenchmarks(catalog.sites,state,years,data);
      $('benchmarkNote').textContent='Peer median for '+cohortLabel()+'. Each eligible reporter counts once per year. The starting '+(state.tab==='payer'?'filing certificate':state.tab==='cms_outcomes'?'CCN':'hospital')+' is excluded. '+(state.tab==='safety'?'Safety values use a common software version. ':'')+'Current peer characteristics apply across the displayed years.';
      if(state.tab==='cms_outcomes')readmissionChart(years,groups,data,metric,bench);
      else plot(years,groups,data,metric.unit,bench);
      annualTable(years,groups,data,metric,bench);
      currentBrief={metric,years,groups,bench};
      const wanted=$('inspectPeriod').value,periods=[...years].reverse().map(String);
      optionList('inspectPeriod',periods.map(y=>[y,y]),periods.includes(wanted)?wanted:periods[0]);
      $('peerEvidence').hidden=false;inspectPeers();
      $('printBrief').disabled=false;$('exportBrief').disabled=false;
      $('details').hidden=false;
      const count=groups.filter(g=>years.some(y=>Number.isFinite(pointFor(data,y,g)[0]))).length;
      $('chartStatus').textContent=count+' of '+groups.length+' selected '+(state.tab==='payer'?'filers':state.tab==='cms_outcomes'?'Medicare entities':'sites')+' with a numeric result in a published period.';
    }catch(e){if(ticket===request){$('chartStatus').textContent=e.message;$('retry').hidden=false;}}
  }

  const briefCss=`
    @page{size:auto;margin:14mm}
    .brief{font:10pt/1.4 system-ui,sans-serif;color:#203833;background:white;max-width:1100px;margin:auto}
    .brief h1{font:normal 24pt/1.12 Georgia,serif;margin:0 0 4pt}.brief h2{font-size:15pt;margin:12pt 0 4pt}
    .brief p{margin:4pt 0}.brief svg{width:100%;height:auto;display:block}.brief .axis{stroke:#d4ded7}
    .brief .tick{fill:#486058;font:12px system-ui,sans-serif}.brief figure{margin:7pt 0;break-inside:avoid}
    .brief figcaption{display:flex;flex-wrap:wrap;gap:8pt;font-size:9pt}.brief figcaption i{width:13pt;height:3pt;display:inline-block;margin-right:3pt}
    .mix-history-row{display:flex;align-items:center;gap:.7rem;margin:.35rem 0;max-width:52rem}.mix-history-row small{min-width:6rem}.cms-interval{display:grid;grid-template-columns:minmax(8rem,1fr) minmax(6rem,1.25fr) minmax(5rem,auto);align-items:center;gap:.6rem;margin:.6rem 0}.cms-interval svg{width:100%;height:auto}.brief table{width:100%;border-collapse:collapse;font:8.5pt/1.3 system-ui,sans-serif}
    .brief th,.brief td{position:static;text-align:left;vertical-align:top;border-bottom:1px solid #ced9d3;padding:4pt;overflow-wrap:anywhere}
    .brief thead{display:table-header-group}.brief tr{break-inside:avoid}.brief a{color:#0c604f;overflow-wrap:anywhere}
    .brief li{overflow-wrap:anywhere}.brief *{print-color-adjust:exact;-webkit-print-color-adjust:exact}
    @media screen{body.offline{padding:20px}.brief .plot-scroll{overflow:auto}}
    @media print{body{margin:0!important;background:white!important}body:has(#printCopy:not(:empty))>header,body:has(#printCopy:not(:empty))>main{display:none!important}
      #printCopy[hidden]:not(:empty){display:block!important}.brief .plot-scroll{overflow:visible}}
  `;
  function makeBrief(){
    if(!currentBrief)return null;
    const {metric,years,groups}=currentBrief, doc=el('section','');doc.className='brief';
    doc.append(el('h1',TOPICS[state.tab]+' comparison'),el('h2',metric.label),el('p',metric.unit+' · '+(years.length===1?years[0]:years[0]+'–'+years.at(-1))));
    doc.append(el('p',groups.map(g=>g.names.join(' / ')+' ('+(reporterLabel(state.tab)+' ')+(g.key||'unavailable')+')').join(' · ')));
    doc.append(el('p',$('method').textContent),el('p',$('benchmarkNote').textContent),el('p',$('chartStatus').textContent));
    if(!$('archivePanel').hidden){
      doc.append(el('h2','CMS release history · '+$('archiveMeasure').selectedOptions[0].textContent),$('archiveResults').cloneNode(true));
    }
    if($('composition').children.length)doc.append($('composition').cloneNode(true));
    const figure=el('figure','');
    for(const child of $('plot').children)figure.append(child.cloneNode(true));
    const legend=el('figcaption','');for(const child of $('legend').children)legend.append(child.cloneNode(true));
    figure.append(legend);doc.append(figure,el('h2','Annual values and sources'),$('table').firstElementChild.cloneNode(true));
    doc.append(el('h2','Sources and comparison settings'),el('p',catalog.hfis),
      el('p','Hospital types and locations use the current HFIS release. Distance is straight-line miles. Staffed adult acute-care beds use the '+catalog.capacity.date+' state snapshot.'));
    const sources=new Map();
    for(const [year,url] of Object.entries(catalog.categories[state.tab].sources)){
      if(!years.map(String).includes(year))continue;
      if(!sources.has(url))sources.set(url,[]);sources.get(url).push(year);
    }
    const ul=el('ul','');
    function addLink(label,url){
      const li=el('li',label+' · '),a=el('a',url);a.href=url;li.append(a);ul.append(li);
    }
    for(const [url,ys] of sources)addLink('Annual source ('+ys.join(', ')+')',url);
    addLink('Hospital bed capacity',catalog.capacity.landing);
    addLink('HFIS facility directory','https://health.data.ny.gov/d/vn5v-hh5r');
    const url=new URL(location.href);url.search=queryFor(state);addLink('Reopen comparison',url.href);
    if($('peerEvidence').open){
      const title=el('h2','Peer benchmark · '+$('inspectPeriod').value);doc.append(title,$('inspectTable').cloneNode(true));
    }
    for(const b of doc.querySelectorAll('table button'))b.replaceWith(document.createTextNode(b.textContent));
    doc.append(ul);return doc;
  }
  function preparePrint(){
    const brief=makeBrief();if(brief)$('printCopy').replaceChildren(brief);
  }
  function exportBrief(){
    const brief=makeBrief();if(!brief)return;
    const doc=document.implementation.createHTMLDocument('Inside New York Hospitals · '+currentBrief.metric.label);
    doc.documentElement.lang='en';const charset=doc.createElement('meta');charset.setAttribute('charset','utf-8');
    const style=doc.createElement('style');style.textContent=briefCss;doc.head.prepend(charset);doc.head.append(style);
    doc.body.className='offline';doc.body.append(brief);
    const blob=new Blob(['<!doctype html>\n',doc.documentElement.outerHTML],{type:'text/html;charset=utf-8'});
    const file=URL.createObjectURL(blob),a=el('a','');a.href=file;a.download='NY-hospital-'+state.anchor+'-'+state.tab+'-brief.html';
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(file),60000);
    $('message').textContent='Comparison brief downloaded.';
  }

  async function start(){
    catalog=reviewSites(await verifiedJson('index.json',document.querySelector('meta[name="comparison-digest"]').content),AtlasLinks);
    state=readSelection(location.search,catalog);
    const requested=new URLSearchParams(location.search);
    const ccn=requested.get('ccn');
    const cmsIds=ccn && Object.hasOwn(catalog.cms_sites,ccn) ? catalog.cms_sites[ccn] : [];
    if(ccn && cmsIds.length===1 && !requested.has('site')){
      state.anchor=cmsIds[0];state.scope=catalog.sites[state.anchor].system?'system':'local';
    }
    const stale=[requested.get('site'),...requested.getAll('peer')].filter(id=>id&&!Object.hasOwn(catalog.sites,id));
    $('status').textContent=stale.length?'Some linked hospital IDs are outside this registry. Only available sites can be displayed.':'Compare the same hospitals across time. Peer suggestions use current HFIS locations and confirmed systems.';
    const staleMeasure=Object.entries(state.choices).some(([key,id])=>requested.has(key)&&requested.get(key)!==id);
    if(staleMeasure)$('status').textContent+=' A shared measure is unavailable in this release. The default for that category is shown.';
    if(ccn)$('status').textContent=cmsIds.length
      ? 'The reviewed provider links connect CCN '+ccn+' to '+cmsIds.length+' current hospital site'+(cmsIds.length===1?'.':'s. Choose the starting site below.')
      : 'No verified hospital site is linked to this Medicare entity. Choose a starting hospital manually.';
    const ids=Object.keys(catalog.sites).sort((a,b)=>siteLabel(a).localeCompare(siteLabel(b)));
    optionList('anchor',[['','Choose a hospital'],...ids.filter(id=>!cmsIds.length || cmsIds.includes(id)).map(id=>[id,siteLabel(id)])],state.anchor);
    const types=[...new Set(Object.values(catalog.sites).map(s=>s.type).filter(Boolean))].sort();
    optionList('type',[['','All hospital types'],...types.map(t=>[t,t])],state.type);
    $('anchor').onchange=()=>{
      state.anchor=$('anchor').value;state.peers=state.peers.filter(id=>id!==state.anchor);
      if(!state.anchor)state.peers=[];
      if(state.scope==='system'&&!catalog.sites[state.anchor]?.system)state.scope='local';
      if(ccn){
        optionList('anchor',[['','Choose a hospital'],...ids.map(id=>[id,siteLabel(id)])],state.anchor);
        $('status').textContent='Peer suggestions use current HFIS locations and confirmed systems.';
      }
      updateUrl();peerControls();draw();
    };
    for(const id of ['scope','radius','type','beds'])$(id).onchange=()=>{
      state[id]=id==='radius'?Number($(id).value):$(id).value;updateUrl();peerControls();draw();
    };
    $('candidate').onchange=()=>{$('add').disabled=!$('candidate').value;};
    $('add').onclick=()=>{
      const id=$('candidate').value;
      if(state.peers.length>=MAX_SITES-1||!eligiblePeers(catalog.sites,state).includes(id))return;
      state.peers.push(id);updateUrl();peerControls();draw();$('candidate').focus();
    };
    for(const b of $('categories').querySelectorAll('button'))b.onclick=()=>{state.tab=b.dataset.tab;updateUrl();draw();};
    $('archiveMeasure').onchange=()=>{state.archive=$('archiveMeasure').value;updateUrl();draw();};
    $('measure').onchange=()=>{if(state.tab==='cms_outcomes')state.archive='';state.choices[state.tab]=$('measure').value;updateUrl();draw();};
    $('service').onchange=()=>{
      const options=catalog.categories.payer.measures,old=splitPayer(options.find(m=>m.id===state.choices.payer).label)[1];
      const next=options.filter(m=>splitPayer(m.label)[0]===$('service').value);
      state.choices.payer=(next.find(m=>splitPayer(m.label)[1]===old)||next[0]).id;updateUrl();draw();
    };
    $('inspectPeriod').onchange=inspectPeers;
    $('mixFrom').onchange=()=>{state.fromYear=$('mixFrom').value;updateUrl();draw();};
    $('mixYear').onchange=()=>{state.year=$('mixYear').value;updateUrl();draw();};
    $('retry').onclick=draw;
    const style=el('style',briefCss);document.head.append(style);
    $('printBrief').onclick=()=>{preparePrint();window.print();};
    window.addEventListener('beforeprint',preparePrint);
    $('exportBrief').onclick=exportBrief;
    $('share').onclick=async()=>{
      const link=new URL(location.href);link.search=queryFor(state);
      $('shareFallback').hidden=false;$('link').value=link.href;
      try{await navigator.clipboard.writeText(link.href);$('message').textContent='Comparison link copied.';}
      catch{ $('link').select();$('message').textContent='Copy the selected comparison link.';}
    };
    $('workspace').hidden=false;peerControls();draw();
  }
  start().catch(e=>{$('status').textContent=e.message+' Reload to retry.';});
}

if(typeof module!=='undefined' && module.exports)
  module.exports={reviewSites,reviewRows,readSelection,queryFor,eligiblePeers,cohortSites,milesBetween,annualBenchmarks,seriesFor,pointFor,canConnect,splitPayer,payerChange,archiveWindows,payerLines};
if(typeof document!=='undefined' && document.getElementById('workspace'))comparePage();
