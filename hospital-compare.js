'use strict';

const TOPICS = {safety:'Patient safety', infection:'Infections', payer:'Payer mix'};
const DEFAULTS = {safety:'PSI03 · Pressure Ulcer Rate', infection:'SSI Hip',
  payer:'Acute · Adults & peds discharges (exc newborn) · Medicare'};
const COLORS = ['#115c50','#ad5325','#48559b','#913b6a','#26748a','#635820'];
const MAX_SITES = COLORS.length;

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
    scope:['system','local','all'].includes(scope) ? scope : catalog.sites[anchor]?.system ? 'system' : 'local',
    tab:Object.hasOwn(TOPICS,tab) ? tab : 'safety', choices};
}

function queryFor(state) {
  const p = new URLSearchParams();
  if (state.anchor) p.set('site',state.anchor);
  state.peers.forEach(id => p.append('peer',id));
  p.set('scope',state.scope); p.set('tab',state.tab);
  for (const [key,id] of Object.entries(state.choices)) p.set(key,id);
  return p.toString();
}

function eligiblePeers(sites, state) {
  const a = sites[state.anchor];
  if (!a) return [];
  return Object.keys(sites).filter(id => {
    if (id === state.anchor || state.peers.includes(id)) return false;
    const s = sites[id];
    if (state.scope === 'system') return Boolean(a.system && s.system === a.system);
    if (state.scope === 'local') return Boolean(a.fips && s.fips === a.fips);
    return true;
  }).sort((a,b) => sites[a].name.localeCompare(sites[b].name) || a.localeCompare(b));
}

function seriesFor(sites,state) {
  const groups = new Map();
  const payer = state.tab === 'payer';
  for (const id of [state.anchor,...state.peers].filter(Boolean)) {
    const site = sites[id], key = payer ? site.certificate : id;
    const token = key || 'missing:'+id;
    if (!groups.has(token)) groups.set(token,{key, names:[], ids:[]});
    const g = groups.get(token); g.names.push(site.name); g.ids.push(id);
  }
  return [...groups.values()];
}

function splitPayer(label) {
  const pos = label.lastIndexOf(' · ');
  return [label.slice(0,pos),label.slice(pos+3)];
}

function pointFor(data,year,group) {
  if (!group.key) return [null,'No verified current HFIS certificate for this site'];
  if (!Object.hasOwn(data,year)) return [null,'This measure and unit are absent for this year'];
  return data[year][group.key] || [null,'No matching result published for this reporter'];
}

function canConnect(tab, previousYear, previous, year, current) {
  return year === previousYear + 1 && Number.isFinite(previous?.[0]) && Number.isFinite(current?.[0])
    && (tab === 'payer' || (tab === 'safety' && Boolean(current[1]) && previous[1] === current[1]));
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
  let catalog, state, request=0;
  const cache = new Map();

  function optionList(id, items, current) {
    const s=$(id);s.replaceChildren(...items.map(([v,t])=>new Option(t,v)));s.value=current;
  }
  function siteLabel(id) {const s=catalog.sites[id];return s.name+' · '+s.city+' · PFI '+id;}
  function updateUrl() {
    history.replaceState(null,'',location.pathname+'?'+queryFor(state));
    $('shareFallback').hidden=true; $('message').textContent='';
  }
  function peerControls() {
    const site=catalog.sites[state.anchor];
    $('anchor').value=state.anchor; $('scope').value=state.scope;
    const ids=eligiblePeers(catalog.sites,state);
    optionList('candidate',[['','Choose a peer'],...ids.map(id=>[id,siteLabel(id)])],'');
    $('add').disabled=true;
    $('candidate').disabled=!ids.length || state.peers.length>=MAX_SITES-1;
    $('scope').disabled=!site;$('share').disabled=!site;
    const group=state.scope==='system' ? site?.system || 'No confirmed parent system' :
      state.scope==='local' ? (site?.fips ? site.county+' County' : 'No matched county') : 'New York State';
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
    $('metricLabel').textContent=payer?'Published payer line':'Measure and unit';
    optionList('measure',available.map(m=>[m.id,payer?splitPayer(m.label)[1]:m.label+' ('+m.unit+')']),metric.id);
    for(const b of $('categories').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.tab===tab));
    $('chartTitle').textContent=(tab==='infection'?'Infection':TOPICS[tab])+' trends';
    $('scopeNote').textContent=payer?'Audited ICR filing certificate · share of the selected service total':
      'Hospital facility ID (PFI) · '+metric.unit;
    $('method').textContent=payer?'Each line follows the annual filer under the hospital’s current HFIS certificate. Campuses sharing that certificate appear once. The service sets the denominator. Earlier filings describe the filer’s operations in that year. Each payer line retains its filed definition.':
      tab==='safety'?'Rates are risk-adjusted. Lines connect consecutive years only when the published measure, unit and software version match.':
      'Dots are annual observations. Model and surveillance changes can affect comparisons across years. The 2024 technical report uses its own published indicator names.';
    return metric;
  }

  function plot(years,groups,data,unit) {
    const host=$('plot');host.replaceChildren();$('legend').replaceChildren();
    const vals=groups.flatMap(g=>years.map(y=>pointFor(data,y,g)[0])).filter(Number.isFinite);
    if(!vals.length){const p=el('p','No numeric results for these hospitals and this measure. The annual table shows the available evidence.');p.className='empty';host.append(p);return;}
    const w=880,h=270,left=66,right=24,top=15,bottom=32;
    const min=Math.min(0,...vals),max=Math.max(0,...vals),span=max-min||1;
    const x=year=>left+(year-years[0])/(years.at(-1)-years[0]||1)*(w-left-right);
    const y=value=>h-bottom-(value-min)/span*(h-top-bottom);
    const svg=svgEl('svg',{viewBox:'0 0 '+w+' '+h,class:'plot',role:'img','aria-label':$('chartTitle').textContent+' in '+unit+'. Values and reporting details follow in the annual table.'});
    for(let i=0;i<=4;i++){
      const v=min+i*span/4;
      svg.append(svgEl('line',{x1:left,y1:y(v),x2:w-right,y2:y(v),class:'axis'}),
        svgEl('text',{x:left-8,y:y(v)+4,'text-anchor':'end',class:'tick'},display(v,unit)));
    }
    years.forEach((yr,i)=>{if(i===0||i===years.length-1||(i%2===0 && i!==years.length-2))
      svg.append(svgEl('text',{x:x(yr),y:h-7,'text-anchor':'middle',class:'tick'},yr));});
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
    const box=el('div','');box.className='plot-scroll';box.append(svg);host.append(box);
  }

  function annualTable(years,groups,data,metric){
    const table=el('table','');const head=table.createTHead().insertRow();
    for(const title of ['Year','Hospital / reporting certificate','Value','Denominator','95% limits','Source detail'])head.append(el('th',title));
    const body=table.createTBody(), ds=catalog.categories[state.tab];
    for(const yr of [...years].reverse())for(const group of groups){
      const r=pointFor(data,yr,group), tr=body.insertRow(), a=el('a',String(yr)), source=ds.sources[yr];
      if(source){a.href=source; a.target='_blank';a.rel='noopener noreferrer';tr.insertCell().append(a);}
      else tr.insertCell().textContent=yr;
      tr.insertCell().textContent=group.names.join(' / ')+' · '+(state.tab==='payer'?'certificate ':'PFI ')+(group.key||'unavailable');
      tr.insertCell().textContent=r[0]===null?'Unavailable':display(r[0],metric.unit);
      tr.insertCell().textContent=r[2]!==null && r[2]!==undefined && r[2]!==''?r[2]:'—';
      tr.insertCell().textContent=[r[4],r[5]].every(x=>x!==null&&x!==undefined&&x!=='')?r[4]+' to '+r[5]:'—';
      tr.insertCell().textContent=r[0]===null?r[1]:[r[1]?'Version '+r[1]:'',r[6]].filter(Boolean).join(' · ')||'Published value';
    }
    $('table').replaceChildren(table);
  }

  async function draw(){
    const ticket=++request, metric=measures();
    for(const id of ['plot','legend','table'])$(id).replaceChildren();
    $('retry').hidden=true;$('details').hidden=true;$('chartStatus').textContent='';
    if(!state.anchor){$('chartStatus').textContent='Select a starting hospital to view a trend.';return;}
    $('chartStatus').textContent='Loading annual values…';
    try{
      if(!cache.has(metric.file))cache.set(metric.file,verifiedJson(metric.file,metric.sha256).catch(e=>{cache.delete(metric.file);throw e;}));
      const data=await cache.get(metric.file);
      if(ticket!==request)return;
      const groups=seriesFor(catalog.sites,state);
      const published=Object.keys(catalog.categories[state.tab].sources).map(Number);
      const first=Math.min(...published),last=Math.max(...published);
      const years=Array.from({length:last-first+1},(_,i)=>first+i);
      plot(years,groups,data,metric.unit);annualTable(years,groups,data,metric);
      $('details').hidden=false;
      const count=groups.filter(g=>years.some(y=>Number.isFinite(pointFor(data,y,g)[0]))).length;
      $('chartStatus').textContent=count+' of '+groups.length+' selected '+(state.tab==='payer'?'filers':'sites')+' with a numeric result in at least one year. Missing values appear as gaps.';
    }catch(e){if(ticket===request){$('chartStatus').textContent=e.message;$('retry').hidden=false;}}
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
    $('scope').onchange=()=>{state.scope=$('scope').value;updateUrl();peerControls();};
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
    $('retry').onclick=draw;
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
  module.exports={readSelection,queryFor,eligiblePeers,seriesFor,pointFor,canConnect,splitPayer};
if(typeof document!=='undefined')comparePage();
