'use strict';

// Certificates count only in the years the link review allows. The review clears a certificate with no filing
// that covers the site, so restore it for the years that simply have no filing.
function sitesInYear(sites,year,links){
  return Object.fromEntries(Object.entries(sites).map(([id,s])=>[id,{...s,certificate:links.covers(id,year)?s.hfisCertificate||s.certificate:null}]));
}
function missingFilers(ids,year,links){
  const out={withheld:[],unopened:[],unverified:[]};
  for(const id of ids)out[links.covers(id,year)?'unverified':links.table.notes[id][0]==='site not open'?'unopened':'withheld'].push(id);
  return out;
}
function systemReporters(sites,system,field){
  const reporters=new Map(),missing=[];
  for(const [id,s] of Object.entries(sites)){
    if(s.system!==system)continue;
    if(!s[field]){missing.push(id);continue;}
    if(!reporters.has(s[field]))reporters.set(s[field],[]);
    reporters.get(s[field]).push(id);
  }
  return {missing,groups:[...reporters].map(([key,ids])=>({key,ids,
    outside:Object.entries(sites).filter(([,s])=>s[field]===key && s.system!==system).map(([id])=>id)}))};
}

async function scorecard(){
  const $=id=>document.getElementById(id),el=(tag,text)=>{const node=document.createElement(tag);node.textContent=text;return node;};
  const params=new URLSearchParams(location.search);
  const set=(id,pairs,preferred)=>{const s=$(id);s.replaceChildren(...pairs.map(([v,n])=>new Option(n,v)));s.value=pairs.some(([v])=>v===preferred)?preferred:pairs[0]?.[0]||'';};
  const index=await verifiedJson('scorecard-index.json',document.querySelector('meta[name="comparison-digest"]').content);
  const {sites,mixes,categories}=AtlasLinks.apply(index);
  const systems=[...new Set(Object.values(sites).map(s=>s.system).filter(Boolean))].sort();
  if(params.has('system')&&!systems.includes(params.get('system')))throw Error('The linked system is unavailable in this release. Open the hospital directory to choose a confirmed system.');
  set('system',systems.map(n=>[n,n]),params.get('system'));
  const years=[...new Set([...Object.keys(mixes.payer.sources),...Object.keys(mixes.sparcs.sources)])].sort().reverse();
  set('year',years.map(n=>[n,n]),params.get('year'));
  const services=mixes.payer.services;
  set('service',services.map(m=>[m.label,m.label]),params.get('service')||services.find(m=>m.label.includes('Adults & peds discharges'))?.label);
  const current=categories.cms_outcomes.measures;
  const metrics=index.archive.measures.map(archive=>{
    const live=current.find(m=>m.label.split(' - ')[0]===archive.id);
    return {id:live?.id||archive.id,label:archive.label,archive,live};
  });
  set('measure',metrics.map(m=>[m.id,m.label]),params.get('measure')||current[0].id);
  let generation=0;
  const cache=new Map(),load=part=>{
    if(!cache.has(part.file))cache.set(part.file,verifiedJson(part.file,part.sha256).catch(err=>{cache.delete(part.file);throw err;}));
    return cache.get(part.file);
  };
  const num=n=>n.toLocaleString('en-US');
  function link(text,url){const a=el('a',text);a.href=url;return a;}
  function siteLinks(ids){
    const div=el('div','');
    for(const id of ids){const line=el('div','');line.append(link(sites[id].name,'./#hospitals/site/'+encodeURIComponent(id)));div.append(line);}
    return div;
  }
  function makeTable(labels){
    const t=el('table',''),tr=t.createTHead().insertRow();for(const name of labels)tr.append(el('th',name));
    const wrap=el('div','');wrap.className='scroll';wrap.append(t);return [wrap,t.createTBody()];
  }
  function section(title,description,url){
    const s=el('section','');s.className='panel';s.append(el('h2',title),el('p',description));
    if(url)s.append(link('Published source',url));return s;
  }
  function bar(cell,value,max,label){
    if(!Number.isFinite(value)||!max)return;
    const meter=el('meter','');meter.min=0;meter.max=max;meter.value=value;meter.setAttribute('aria-label',label);
    meter.style.cssText='display:block;width:8rem;max-width:100%';cell.append(meter);
  }
  function mixCell(row,obs){
    if(!obs?.[0]){
      row.insertCell().textContent='Unavailable';const td=row.insertCell();td.textContent=obs?.[1]||'No reconciled result for this year';return;
    }
    const [total,counts,omitted,reported]=obs;row.insertCell().textContent=num(total);
    const cell=row.insertCell(),bar=el('div',''),text=[];
    bar.style.cssText='display:flex;min-width:9rem;height:15px;background:#eee';
    const colors=['#166761','#be792d','#58458a','#3064aa','#767c79'];
    for(const [i,n] of counts.entries()){
      const pct=n/total*100,line=index.payer_groups[i]+' '+(reported[i]?pct.toFixed(1)+'% ('+num(n)+')':'unreported');text.push(line);
      if(n){const seg=el('span','');seg.style.width=pct+'%';seg.style.background=colors[i];seg.title=line;bar.append(seg);}
    }
    bar.setAttribute('role','img');bar.setAttribute('aria-label',text.join(', '));cell.append(bar);
    const details=el('details','');details.append(el('summary','Shares and counts'),el('p',text.join(' · ')));if(omitted.length)details.append(el('p','Unreported lines: '+omitted.join(', ')));cell.append(details);
  }
  function scopeNote(section,ids,label){
    if(ids.length){const det=el('details','');det.append(el('summary','Member sites '+label+': '+ids.length),siteLinks(ids));section.append(det);}
  }
  function entityCell(row,g){
    const cell=row.insertCell();cell.append(el('strong',g.key),siteLinks(g.ids));
    if(g.outside.length){const det=el('details','');det.append(el('summary','Also covers '+g.outside.length+' site(s) outside this confirmed roster'),siteLinks(g.outside));cell.append(det);}
  }
  async function draw(){
    const turn=++generation,system=$('system').value,year=$('year').value,service=services.find(m=>m.label===$('service').value),metric=metrics.find(m=>m.id===$('measure').value);
    const wanted=$('period').value||params.get('period');
    $('compareSystems').href='hospital-systems.html?'+new URLSearchParams({system,year});
    $('membership').href='./#hospitals/system/'+encodeURIComponent(system);$('membership').textContent='← '+system+' membership and sources';
    const host=$('results');host.replaceChildren();$('status').textContent='Loading reporting entities…';
    try{
      const [sp,icr,cms,archives]=await Promise.all([load(mixes.sparcs.services[0]),load(service),metric.live?load(metric.live):{},load(metric.archive.windows)]);
      if(turn!==generation)return;
      const iso=d=>d.slice(6)+'-'+d.slice(0,2)+'-'+d.slice(3,5);
      const periods=new Map();
      for(const p of [...Object.keys(archives),...(metric.live?.periods||[])]){
        const [start,end]=p.split(' through ');periods.set(p,iso(end)+'/'+iso(start));
      }
      const ordered=[...periods].sort((a,b)=>b[1].localeCompare(a[1])).map(([p])=>[p,p]);
      set('period',ordered,wanted);
      const period=$('period').value;
      history.replaceState(null,'','?'+new URLSearchParams({system,year,service:service.label,measure:metric.id,period}));
      const members=Object.keys(sites).filter(id=>sites[id].system===system).sort((a,b)=>(sp[year]?.[b]?.[0]||0)-(sp[year]?.[a]?.[0]||0)||sites[a].name.localeCompare(sites[b].name));
      const observed=members.filter(id=>sp[year]?.[id]?.[0]>0);
      $('status').textContent=system+' · '+members.length+' confirmed member sites. Current membership is used for every year. Each profile links to its membership evidence.';
      const volume=section('Member discharge volume and primary payer','SPARCS counts inpatient discharges by facility ID (PFI). Sites are ordered by reported discharge volume.',mixes.sparcs.sources[year]);
      volume.append(el('h3',observed.length?num(observed.reduce((sum,id)=>sum+sp[year][id][0],0))+' reported discharges · '+observed.length+' of '+members.length+' sites':'No reconciled member volume in '+year));
      const legend=el('p','');legend.className='mix-legend';
      for(const [i,label] of index.payer_groups.entries()){
        const key=el('span',label),chip=el('i','');chip.style.background=['#166761','#be792d','#58458a','#3064aa','#767c79'][i];key.prepend(chip);legend.append(key);
      }
      volume.append(legend);
      const [vtable,vbody]=makeTable(['Member hospital','Discharges · '+year,'Primary payer mix']);
      const maxVolume=observed.length?sp[year][observed[0]][0]:0;
      for(const id of members){
        const row=vbody.insertRow(),cell=row.insertCell();cell.append(siteLinks([id]),el('small','PFI '+id+' · '),link('Compare','hospital-compare.html?site='+id+'&tab=sparcs&year='+year));
        const obs=sp[year]?.[id];mixCell(row,obs);bar(row.cells[1],obs?.[0],maxVolume,'Discharges relative to largest member');
      }
      volume.append(vtable);
      const filers=systemReporters(sitesInYear(sites,year,AtlasLinks),system,'certificate');
      const audited=section('Audited payer mix by filer',service.label+' · '+year+'. An operating certificate can cover several sites. Each filer appears once.',mixes.payer.sources[year]);
      if(!mixes.payer.sources[year])audited.append(el('p','No audited ICR release is available for '+year+'.'));
      audited.append(legend.cloneNode(true));
      const [atable,abody]=makeTable(['Filing certificate and linked members','Service volume','Reported payer mix']);
      for(const g of filers.groups){const row=abody.insertRow();entityCell(row,g);mixCell(row,icr[year]?.[g.key]);}
      audited.append(atable);
      const absent=missingFilers(filers.missing,year,AtlasLinks);
      scopeNote(audited,absent.withheld,'with the '+year+' filing withheld, because it covers another hospital');
      scopeNote(audited,absent.unopened,'not open in the '+year+' filing year');
      scopeNote(audited,absent.unverified,'without a verified reporting ID');
      const medicare=systemReporters(sites,system,'ccn');
      const outcomes=section('Medicare readmissions by reporting entity',metric.label+' · '+period+'. The reviewed provider links identify the CCN. A shared CCN reports one risk-standardized rate.','https://data.cms.gov/provider-data/dataset/632h-zaca');
      const [ctable,cbody]=makeTable(['Medicare CCN and linked members','Rate','95% limits','Denominator','History']);
      const sourceFor=key=>{
        if(cms[period])return {r:cms[period][key],url:'https://data.cms.gov/provider-data/dataset/632h-zaca',label:'Current release'};
        const obs=archives[period]?.[key];
        if(!obs)return {};
        return {r:[Number.isFinite(obs[1])?obs[1]:null,Number.isFinite(obs[1])?'':obs[1],obs[2],null,obs[3],obs[4]],url:index.archive.releases[obs[0]].url,label:obs[0]+' archive'};
      };
      const rateMax=Math.max(5,Math.ceil(Math.max(0,...medicare.groups.map(g=>sourceFor(g.key).r?.[0]||0))/5)*5);
      outcomes.append(el('p','Rate bars use a common 0–'+rateMax+'% scale.'));
      for(const g of medicare.groups){
        const row=cbody.insertRow();entityCell(row,g);const {r,url,label}=sourceFor(g.key);
        row.insertCell().textContent=Number.isFinite(r?.[0])?r[0].toFixed(1)+'%':r?.[1]||'Unavailable';
        bar(row.cells[1],r?.[0],rateMax,'Risk-standardized readmission percentage');
        const bounds=r?.slice(4,6)||[];
        row.insertCell().textContent=bounds.length===2&&bounds.every(x=>x!=null&&String(x).trim()!==''&&Number.isFinite(Number(x)))?bounds.join('–')+'%':'Unavailable';
        const den=r?.[2];row.insertCell().textContent=den!=null&&String(den).trim()!==''&&Number.isFinite(Number(den))?num(Number(den)):den||'Unavailable';
        const evidence=row.insertCell();if(url)evidence.append(link(label,url),el('br',''));
        const query=new URLSearchParams({site:g.ids[0],tab:'cms_outcomes',archive:metric.archive.id});
        if(metric.live)query.set('cms_outcomes',metric.live.id);
        evidence.append(link('View releases','hospital-compare.html?'+query));
      }
      outcomes.append(ctable);scopeNote(outcomes,medicare.missing,'without a verified reporting ID');host.append(volume,audited,outcomes);
    }catch(err){if(turn===generation)$('status').textContent=err.message+' Change a selection or reload to retry.';}
  }
  for(const id of ['system','year','service','measure','period'])$(id).onchange=draw;
  await draw();
}
if(typeof module!=='undefined')module.exports={sitesInYear,missingFilers,systemReporters};
if(typeof document!=='undefined')scorecard().catch(err=>{document.getElementById('status').textContent=err.message;});
