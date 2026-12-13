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

function reporterKey(site,id,tab){return tab==='payer'?site.certificate:tab==='cms_outcomes'?site.ccn:id;}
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
    const rows=data[year]||{}, observed=keys.map(k=>rows[k]).filter(r=>Number.isFinite(r?.[0]));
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
      else if(g.key===anchorKey)why='Shares the starting reporting entity';
      else if(!Number.isFinite(r?.[0]))why=r?.[1]||'No published numeric result';
      else if(['safety','readmissions'].includes(state.tab) && (!version||r[1]!==version))why='Software version unavailable or incompatible';
      return {...g,why,value:r?.[0]??null};
    });
    result[year]={value,count,possible:keys.length,version,details,reason:reason || (count?'':'No eligible numeric results')};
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

async function verifiedJson(file,sha) {
  const res = await fetch('data/hospitals/compare/'+file);
  if (!res.ok) throw Error('Could not load comparison data.');
  const bytes = await res.arrayBuffer();
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),
    n=>n.toString(16).padStart(2,'0')).join('');
  if (digest !== sha) throw Error('The comparison data changed. Reload the page for the published version.');
  return JSON.parse(new TextDecoder().decode(bytes));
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
    $('method').textContent=payer?'Each line follows the annual filer under the hospital’s current HFIS certificate. Campuses sharing that certificate appear once. The service sets the denominator. Earlier filings describe the filer’s operations in that year. Each payer line retains its filed definition.':
      tab==='safety'?'Rates are risk-adjusted. Lines connect consecutive years only when the published measure, unit and software version match.':
      'Dots are annual observations. Model and surveillance changes can affect comparisons across years. The 2024 technical report uses its own published indicator names.';
    if(tab==='cms_outcomes'){
      $('chartTitle').textContent='Medicare readmissions';$('scopeNote').textContent='Medicare reporting entity (CCN) · risk-standardized percentage';
      $('method').textContent='Each mark describes the complete CMS performance period. The audited 2023 crosswalk identifies reporting entities. Campuses sharing a CCN contribute one result.';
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

  function composition(groups,data,year,service){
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
      host.append(el('strong',name));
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

  function fetchPart(part){
    if(!cache.has(part.file))cache.set(part.file,verifiedJson(part.file,part.sha256).catch(e=>{cache.delete(part.file);throw e;}));
    return cache.get(part.file);
  }

  async function draw(){
    currentBrief=null;$('printBrief').disabled=true;$('exportBrief').disabled=true;
    $('printCopy').replaceChildren();$('benchmarkNote').textContent='';
    $('peerEvidence').hidden=true;$('inspectTable').replaceChildren();$('composition').replaceChildren();$('mixControls').hidden=true;
    const ticket=++request, metric=measures();
    for(const id of ['plot','legend','table'])$(id).replaceChildren();
    $('retry').hidden=true;$('details').hidden=true;$('chartStatus').textContent='';
    if(!state.anchor){$('chartStatus').textContent='Select a starting hospital to view a trend.';return;}
    $('chartStatus').textContent='Loading annual values…';
    try{
      const source=catalog.mixes?.[state.tab];
      const mixService=state.tab==='payer'?splitPayer(metric.label)[0]:'All inpatient discharges';
      const mixPart=source?.services.find(s=>s.label===mixService);
      const [data,mixData]=await Promise.all([fetchPart(metric),mixPart?fetchPart(mixPart):null]);
      if(ticket!==request)return;
      const groups=seriesFor(catalog.sites,state);
      const published=Object.keys(catalog.categories[state.tab].sources).map(Number);
      const first=Math.min(...published),last=Math.max(...published);
      const years=metric.periods||Array.from({length:last-first+1},(_,i)=>first+i);
      if(mixData){
        const choices=Object.keys(source.sources).sort().reverse();
        const year=choices.includes(state.year)?state.year:choices[0];
        $('mixControls').hidden=false;optionList('mixYear',choices.map(y=>[y,y]),year);
        composition(groups,mixData,year,mixService);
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
    const doc=document.implementation.createHTMLDocument('New York Hospital Atlas · '+currentBrief.metric.label);
    doc.documentElement.lang='en';const charset=doc.createElement('meta');charset.setAttribute('charset','utf-8');
    const style=doc.createElement('style');style.textContent=briefCss;doc.head.prepend(charset);doc.head.append(style);
    doc.body.className='offline';doc.body.append(brief);
    const blob=new Blob(['<!doctype html>\n',doc.documentElement.outerHTML],{type:'text/html;charset=utf-8'});
    const file=URL.createObjectURL(blob),a=el('a','');a.href=file;a.download='NY-hospital-'+state.anchor+'-'+state.tab+'-brief.html';
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(file),60000);
    $('message').textContent='Comparison brief downloaded.';
  }

  async function start(){
    catalog=await verifiedJson('index.json',document.querySelector('meta[name="comparison-digest"]').content);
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
      ? 'The 2023 audited filing links CCN '+ccn+' to '+cmsIds.length+' current hospital site'+(cmsIds.length===1?'.':'s. Choose the starting site below.')
      : 'No verified hospital site is linked to this Medicare entity in the 2023 filing crosswalk. Choose a starting hospital manually.';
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
    $('measure').onchange=()=>{state.choices[state.tab]=$('measure').value;updateUrl();draw();};
    $('service').onchange=()=>{
      const options=catalog.categories.payer.measures,old=splitPayer(options.find(m=>m.id===state.choices.payer).label)[1];
      const next=options.filter(m=>splitPayer(m.label)[0]===$('service').value);
      state.choices.payer=(next.find(m=>splitPayer(m.label)[1]===old)||next[0]).id;updateUrl();draw();
    };
    $('inspectPeriod').onchange=inspectPeers;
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
  module.exports={readSelection,queryFor,eligiblePeers,cohortSites,milesBetween,annualBenchmarks,seriesFor,pointFor,canConnect,splitPayer};
if(typeof document!=='undefined')comparePage();
