'use strict';

const SYSTEM_COLORS=['#006654','#ab5128','#69509a'];
const PAYER_COLORS=['#166761','#be792d','#58458a','#3064aa','#767c79'];
const number=new Intl.NumberFormat('en-US');
function joinable(a,b,previous,year){
  return a?.[0]>0 && b?.[0]>0 && Number(year)===Number(previous)+1 && a[5]===b[5] && a[2]===b[2] && a[3]===b[3];
}
// Totals for one fixed roster and year, in the published layout: total, payer counts, filers with a
// result, filers expected, groups with unreported lines, and the filers used. Each filing counts once,
// and only where the reviewed links say it covered a member and no hospital outside the system.
function rosterTotals(catalog,ids,rows,year,links){
  const owners=new Map(),units=new Map();
  for(const [id,s] of Object.entries(catalog.sites)){
    if(!s.certificate||!links.covers(id,year))continue;
    if(!owners.has(s.certificate))owners.set(s.certificate,new Set());
    owners.get(s.certificate).add(s.system);
  }
  for(const id of ids){
    const certificate=catalog.sites[id].certificate;
    if(certificate&&links.covers(id,year))units.set(certificate,owners.get(certificate).size===1);
    // A member that filed elsewhere is still expected. One that had not opened is not.
    else if(links.table.notes[id]?.[0]!=='site not open')units.set('unlinked:'+id,false);
  }
  const counts=catalog.payer_groups.map(()=>0),partial=counts.map(()=>false),used=[];let total=0;
  for(const [key,usable] of units){
    const row=usable?rows?.[key]:null;
    if(!row?.[0])continue;
    const [n,values,omitted,reported]=row;used.push(key);total+=n;
    values.forEach((v,i)=>{counts[i]+=v;
      if(!reported[i]||omitted.some(l=>catalog.payer_labels[l.trim().toLowerCase()]===catalog.payer_groups[i]))partial[i]=true;});
  }
  return [total,counts,used.length,units.size,partial,used.sort().join(' ')];
}
function systemCompare(){
  const $=id=>document.getElementById(id);
  const node=(tag,value)=>{const e=document.createElement(tag);if(value!==undefined)e.textContent=value;return e;};
  const anchor=(t,url)=>{const a=node('a',t);a.href=url;return a;};
  const ns=(tag,attrs,label)=>{const e=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);if(label!==undefined)e.textContent=label;return e;};
  const set=(id,pairs,v)=>{const e=$(id);e.replaceChildren(...pairs.map(([key,name])=>new Option(name,key)));e.value=pairs.some(([key])=>key===v)?v:pairs[0]?.[0]||'';};
  const cache=new Map();
  function load(part){
    if(!cache.has(part.file))cache.set(part.file,verifiedJson(part.file,part.sha256).catch(e=>{cache.delete(part.file);throw e;}));
    return cache.get(part.file);
  }
  const params=new URLSearchParams(location.search);
  let index,request=0,initial=true;
  const catalog=()=>load({file:'index.json',sha256:document.querySelector('meta[name="comparison-digest"]').content}).then(AtlasLinks.apply);
  async function reviewedTotals(label,ids){
    const all=await catalog(),mix=await load(all.mixes.payer.services.find(s=>s.label===label));
    return Object.fromEntries(Object.keys(index.annual_sources).map(y=>[y,{fixed:Object.fromEntries(ids.map(id=>[id,rosterTotals(all,index.fixed[id],mix[y],y,AtlasLinks)]))}]));
  }
  const table=(labels)=>{const t=node('table'),head=t.createTHead().insertRow();for(const x of labels)head.append(node('th',x));return [t,t.createTBody()];};
  const unit=()=> $('source').value==='sparcs'?'discharges':/days/i.test($('service').value)?'patient days':'discharges';
  const covered=(r,basis,src)=>r?r[2]+' of '+r[3]+' '+(basis==='dated'?'AHRQ hospitals':src==='sparcs'?'member sites':'filing entities'):'No roster in this edition';
  const pct=(r,i)=>r?.[0]>0?(100*r[1][i]/r[0]).toFixed(1)+'%'+(r[4][i]?' reported*':''):'Unavailable';
  function stack(r){
    const bar=node('div');bar.className='sys-stack';
    const text=index.groups.map((s,i)=>s+' '+pct(r,i)).join(', ');
    bar.setAttribute('role','img');bar.setAttribute('aria-label',text);bar.title=text;
    index.groups.forEach((g,i)=>{const seg=node('span');seg.style.width=(100*r[1][i]/r[0])+'%';seg.style.background=PAYER_COLORS[i];seg.title=g+' '+pct(r,i);bar.append(seg);});return bar;
  }
  function plot(ids,years,get){
    const measure=$('trendMetric').value,idx=index.groups.indexOf(measure),share=idx>=0;
    const val=r=>r?.[0]>0?(share?(r[4][idx]?null:100*r[1][idx]/r[0]):r[0]):null;
    $('trendTitle').textContent=share?measure+' share over time':'Volume over time';
    const host=$('trend');host.replaceChildren();
    const key=node('div');key.className='sys-key';
    ids.forEach((id,i)=>{const s=node('span',index.names[id]),sw=node('i');sw.style.background=SYSTEM_COLORS[i];s.prepend(sw);key.append(s);});host.append(key);
    const values=ids.flatMap(id=>years.map(y=>val(get(y,id)))).filter(Number.isFinite);
    const upper=share?100:Math.max(1,...values);
    if(!values.length){host.append(node('p','No linked volume for these systems and years.'));return;}
    const narrow=host.clientWidth<500,w=narrow?410:800,h=narrow?206:225,left=narrow?44:66,right=24,top=14,bottom=35;
    const min=Number(years[0]),max=Number(years.at(-1));
    const x=y=>left+(Number(y)-min)/(max-min||1)*(w-left-right),v=n=>h-bottom-(h-top-bottom)*n/upper;
    const svg=ns('svg',{viewBox:'0 0 '+w+' '+h,class:'system-plot',role:'img','aria-label':$('trendTitle').textContent+' on a shared scale. Values in the annual table.'});
    for(let i=0;i<=3;i++){const n=upper*i/3;svg.append(ns('line',{x1:left,x2:w-right,y1:v(n),y2:v(n),class:'grid'}),ns('text',{x:left-6,y:v(n)+4,'text-anchor':'end'},new Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:1}).format(n)+(share?'%':'')));}
    for(const y of years.filter((y,i)=>!i||i===years.length-1||(years.length<8?true:i%3===0&&i<years.length-2)))svg.append(ns('text',{x:x(y),y:h-9,'text-anchor':'middle'},y));
    ids.forEach((id,i)=>{
      years.forEach((y,k)=>{const r=get(y,id),last=years[k-1],prev=get(last,id),value=val(r);if(!Number.isFinite(value))return;
        if(Number.isFinite(val(prev))&&joinable(prev,r,last,y))svg.append(ns('line',{x1:x(last),x2:x(y),y1:v(val(prev)),y2:v(value),stroke:SYSTEM_COLORS[i],'stroke-width':2.5}));
        const dot=ns('circle',{cx:x(y),cy:v(value),r:4.5,fill:SYSTEM_COLORS[i],stroke:'white','stroke-width':1});dot.append(ns('title',{},index.names[id]+' · '+y+' · '+(share?value.toFixed(1)+'%':number.format(value)+' '+unit())));svg.append(dot);
      });
    });host.append(svg);
  }
  function drawData(ids,years,get,y,basis,src){
    plot(ids,years,get);
    const [t,body]=table(['Year',...ids.map(id=>index.names[id])]);
    for(const year of [...years].reverse()){
      const tr=body.insertRow();tr.insertCell().textContent=year;
      for(const id of ids){const r=get(year,id);tr.insertCell().textContent=(r?.[0]?($('trendMetric').value==='volume'?number.format(r[0]):pct(r,index.groups.indexOf($('trendMetric').value))):'Unavailable')+' · '+covered(r,basis,src);}
    }
    $('annual').replaceChildren(t);$('mixTitle').textContent='Payer mix · '+y;
    $('mixNote').textContent='Shares use each system’s combined reported '+unit()+' as the denominator. An asterisk marks a group with an omitted or unreported source line.';
    const cards=node('div');cards.className='sys-cards';const history=$('mixHistory');history.replaceChildren();
    for(const id of ids){
      const card=node('article');card.className='sys-card';cards.append(card);const r=get(y,id);
      card.append(node('h3',index.names[id]),node('strong',r?.[0]?number.format(r[0]):'Unavailable'),node('p',covered(r,basis,src)+(r?.[0]?' reporting · '+unit():'')));
      if(r?.[0]){
        const dl=node('dl');index.groups.forEach((label,i)=>{const dt=node('dt',label),chip=node('i');chip.style.background=PAYER_COLORS[i];dt.prepend(chip);dl.append(dt,node('dd',pct(r,i)));});card.append(stack(r),dl);
      }
      history.append(node('h3',index.names[id]));
      for(const yr of years){const o=get(yr,id),row=node('div');row.className='mix-year';row.append(node('span',yr));
        if(o?.[0])row.append(stack(o),node('small',number.format(o[0])));else row.append(node('small','Unavailable'));history.append(row);}
    }
    $('snapshot').replaceChildren(cards);
  }
  function evidence(ids,rosters,basis,year,src,prior,priorYear){
    $('scope').textContent=basis==='dated'?'Each list comes from the selected AHRQ edition. Links to discharge counts require one consistent facility ID, operating certificate and Medicare ID in that year’s New York records. An unlinked member still counts toward coverage.':'The same reviewed directory roster is applied to each year. Earlier activity describes the listed facilities. The directory sources have their own observation dates.';
    const host=$('rosters');host.replaceChildren();
    for(const id of ids){
      const det=node('details');det.append(node('summary',index.names[id]+' · membership evidence'));
      const ul=node('ul');ul.className='evidence-list';
      if(basis==='dated'){
        const r=rosters[id],s=index.sources[year];det.append(node('p',r?'AHRQ system '+id+' · published as '+r.label:'No system roster in this edition.'));
        for(const [hid,name,ccn,pfis,cert] of r?.members||[]){ul.append(node('li',name+' · '+hid+' · '+(ccn?'CCN '+ccn:'No CCN')+' · '+(src==='sparcs'?(pfis.length?'PFI '+pfis.join(', '):'No linked discharge facility'):(cert?'Certificate '+cert:'No unique audited filer'))));}
        if(priorYear && r && prior?.[id]){
          const before=new Map(prior[id].members.map(m=>[m[0],m[1]])),now=new Map(r.members.map(m=>[m[0],m[1]]));
          const delta=(a,b)=>[...a].filter(([k])=>!b.has(k)).map(([,n])=>n);
          const entered=delta(now,before),left=delta(before,now);
          det.append(node('p','Published roster compared with '+priorYear+': '+(entered.length?'added '+entered.join(', '):'no additions')+'; '+(left.length?'removed '+left.join(', '):'no removals')+'. Exact affiliation dates can fall between editions.'));
        }
        det.append(ul,anchor('AHRQ hospital linkage file',s.url),document.createTextNode(' · '),anchor('Archived copy',s.archived),document.createTextNode(' · '),anchor('Audited ICR',s.icr),document.createTextNode(' · '),anchor('SPARCS',s.sparcs));
      }else{
        for(const pfi of index.fixed[id]||[]){const [name,cert,ev]=index.sites[pfi],li=node('li');li.append(anchor(name,'./#hospitals/site/'+pfi),document.createTextNode(' · PFI '+pfi+(cert?' · '+cert:'')));
          if(ev?.[1])li.append(document.createTextNode(' · '),anchor(ev[0]+' '+ev[2],ev[1]));
          if(src==='payer'&&cert&&!AtlasLinks.covers(pfi,year))li.append(document.createTextNode(' · '+AtlasLinks.note(pfi)));ul.append(li);}
        det.append(ul,anchor('Member scorecard','hospital-scorecard.html?'+new URLSearchParams({system:index.names[id],year})));
      }host.append(det);
    }
  }
  async function draw(){
    const ticket=++request,basis=$('basis').value,src=$('source').value;
    $('work').hidden=true;$('evidence').hidden=true;$('share').disabled=true;$('fallback').hidden=true;$('notice').textContent='';
    let keys=(basis==='fixed'?Object.keys(index.fixed):Object.keys(index.names).filter(k=>k.startsWith('HSI')));
    keys.sort((a,b)=>index.names[a].localeCompare(index.names[b])||a.localeCompare(b));
    const options=keys.map(k=>[k,index.names[k]]);
    const preferred=val=>keys.includes(val)?val:keys.find(k=>index.names[k]===val);
    const prev=initial?params.get('system'):$('primary').value;
    set('primary',[['','Choose a starting system'],...options],preferred(prev)||'');
    const a=$('primary').value,oldB=initial?params.get('peer'):$('secondary').value;
    set('secondary',[['','Choose a system'],...options.filter(([k])=>k!==a)],preferred(oldB)||'');
    const b=$('secondary').value;
    set('third',[['','Optional'],...options.filter(([k])=>k!==a&&k!==b)],preferred(initial?params.get('third'):$('third').value)||'');
    $('secondary').disabled=!a;
    $('third').disabled=!a;
    const ids=[a,b,$('third').value].filter(Boolean),services=index.services.filter(s=>s.category===src);
    const desired=initial?params.get('service'):$('service').value;
    set('service',services.map(s=>[s.label,s.label]),services.find(s=>s.label===desired)?.label||services.find(s=>s.label.includes('Adults & peds discharges'))?.label);
    $('serviceLabel').hidden=src==='sparcs';
    const part=services.find(s=>s.label===$('service').value),sourceYears=src==='sparcs'?index.sparcs_sources:index.annual_sources;
    const years=Object.keys(sourceYears).filter(y=>basis!=='dated'||index.rosters[y]).sort();
    const desiredYear=initial?params.get('year'):$('year').value;
    set('year',[...years].reverse().map(y=>[y,y]),desiredYear);
    const year=$('year').value,p=new URLSearchParams({system:a,peer:b,basis,source:src,year});
    if(ids.length===3||$('third').value)p.set('third',$('third').value);if(src==='payer')p.set('service',part.label);
    if(initial && ((prev&&!preferred(prev))||(desiredYear&&desiredYear!==year)))$('notice').textContent='A setting in this link is unavailable. The controls show the selection in use.';
    if(params.has('pfi')&&/^\d+$/.test(params.get('pfi')))p.set('pfi',params.get('pfi'));
    if($('trendMetric').value!=='volume')p.set('trend',$('trendMetric').value);
    if(prev && !preferred(prev))$('notice').textContent='The previous system has no roster under this definition. Choose a starting system.';
    initial=false;
    if(!a){
      p.delete('system');p.delete('peer');p.delete('third');
      // Keep non-default settings and historical facility links when reopening an empty selection.
      if(!params.has('pfi') && basis==='fixed' && src==='sparcs' && year===years.at(-1) && $('trendMetric').value==='volume'){
        history.replaceState(null,'',location.pathname);
      }else history.replaceState(null,'','?'+p);
      $('status').textContent='Choose a starting system to see its trends. Then add up to two systems to compare.';
      return;
    }
    history.replaceState(null,'','?'+p);$('status').textContent='Loading comparison…';
    try{
      const priorYear=basis==='dated'?years[years.indexOf(year)-1]:null;
      const [data,rosters,prior]=await Promise.all([basis==='fixed'&&src==='payer'?reviewedTotals(part.label,ids):load(part),basis==='dated'?load(index.rosters[year]):null,priorYear?load(index.rosters[priorYear]):null]);
      if(ticket!==request)return;
      const get=(y,id)=>data[y]?.[basis]?.[id];
      $('status').textContent=(basis==='fixed'?'Fixed directory roster':'Year-specific AHRQ roster')+' · '+years[0]+'–'+years.at(-1)+' · '+ids.length+' selected system'+(ids.length===1?'':'s');
      $('measureNote').textContent=(src==='sparcs'?'Inpatient discharges by primary payer.':part.label+'. Each eligible filer counts once.'+(basis==='fixed'?' A member that filed separately from its current certificate counts toward coverage, but its filing is not included.':''))+' Lines connect adjacent years only when the same reporting units contribute. Points with partial coverage show the observed subtotal.';
      $('work').hidden=false;
      drawData(ids,years,get,year,basis,src);evidence(ids,rosters,basis,year,src,prior,priorYear);
      $('work').hidden=false;$('evidence').hidden=false;$('share').disabled=false;
    }catch(e){if(ticket===request)$('status').textContent=e.message+' Change a filter or reload to retry.';}
  }
  async function start(){
    index=await verifiedJson('systems-index.json',document.querySelector('meta[name="system-digest"]').content);
    const pfi=params.get('pfi');
    if(pfi && /^[0-9]+$/.test(pfi)){
      const panel=$('siteHistory'),observed=(await load(index.site_history))[pfi]||{};
      panel.hidden=false;panel.append(node('h2',(index.sites[pfi]?.[0]||'Hospital PFI '+pfi)+' · dated affiliations'),
        node('p','The system shown is the one AHRQ assigned to the Medicare reporter linked to this facility in the same year.'));
      const [t,body]=table(['Year','AHRQ system','Medicare reporter','Evidence']);
      for(const year of Object.keys(index.rosters).sort().reverse()){
        const tr=body.insertRow(),r=observed[year];tr.insertCell().textContent=year;
        const name=tr.insertCell();
        if(r)name.append(anchor(r[1],'hospital-systems.html?'+new URLSearchParams({basis:'dated',system:r[0],peer:'',year})));else name.textContent='No verified system link';
        tr.insertCell().textContent=r?.[2]||'—';const cell=tr.insertCell();
        cell.append(anchor('AHRQ',index.sources[year].archived),document.createTextNode(' · '),anchor('ICR',index.sources[year].icr),document.createTextNode(' · '),anchor('SPARCS',index.sources[year].sparcs));
      }
      const wrap=node('div');wrap.className='scroll';wrap.append(t);panel.append(wrap);
      const latest=Object.keys(observed).sort().at(-1);
      if(latest && !params.has('system')){params.set('system',observed[latest][0]);params.set('year',latest);params.set('basis','dated');params.set('peer','');}
    }
    document.querySelector('.more-filters').open=!window.matchMedia('(max-width:650px)').matches;
    $('basis').value=params.get('basis')==='dated'?'dated':'fixed';$('source').value=params.get('source')==='payer'?'payer':'sparcs';
    set('trendMetric',[['volume','Total volume'],...index.groups.map(s=>[s,s+' share'])],params.get('trend')||'volume');
    for(const id of ['primary','secondary','third','basis','source','service','year','trendMetric'])$(id).onchange=draw;
    $('share').onclick=async()=>{const url=location.href;$('url').value=url;
      try{await navigator.clipboard.writeText(url);$('notice').textContent='Comparison link copied.';}catch{$('fallback').hidden=false;$('url').select();}};
    await draw();
  }
  start().catch(e=>{$('status').textContent=e.message+' Reload to retry.';});
}
if(typeof module!=='undefined')module.exports={joinable,rosterTotals};
if(typeof document!=='undefined')systemCompare();
