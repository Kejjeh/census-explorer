'use strict';
// Patient origins are loaded only by an explicit user action, never on mount.
(function(){
const core=typeof module==='undefined'?globalThis.AtlasMarketCore:require('./market-core');
const {years,groups}=core,states=new WeakMap();
const fmt=(v,d=0)=>Number.isFinite(v)?v.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
const sign=v=>(v>0?'+':'')+fmt(v);
const pct=v=>{
  if(!Number.isFinite(v))return '—';
  if(v>0&&v<.00005)return '&lt;0.01%';
  if(v<1&&v>=.99995)return '&gt;99.99%';
  return fmt(v*100,v>0&&v<.01||v>.99&&v<1?2:1)+'%';
};
const points=v=>Number.isFinite(v)?(v!==0&&Math.abs(v)<.005?(v>0?'↑':'↓')+' &lt;0.01':(v>0?'+':'')+fmt(v,2))+' pp':'—';
const esc=s=>String(s??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]));
const select=(key,title,items,v,disabled=false)=>`<label>${title}<select data-mc="${key}" ${disabled?'disabled':''}>${items.map(([id,t])=>`<option value="${id}" ${id===v?'selected':''}>${t}</option>`).join('')}</select></label>`;
const table=(cols,body)=>`<div class="scroll mcScroll" role="region" tabindex="0" aria-label="${cols[0]} table"><table><thead><tr>${cols.map(c=>`<th scope="col">${c}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>`;
const title=k=>k==='All'?'All payers':k;
const shiftClass=v=>v>0?'mcGain':v<0?'mcLoss':'';
const project=([lat,lon])=>[(lon+79.92)*80,(45.31-lat)*108];
function outlines(data,decorate=null){
  return Object.entries(data.counties||{}).map(([fips,c])=>{
    const g=c.shape;
    if(!g?.coordinates)return '';
    const rings=g.type==='Polygon'?g.coordinates:g.coordinates.flat();
    const d=rings.map(r=>'M'+r.map(([lon,lat])=>project([lat,lon]).map(n=>n.toFixed(3)).join(',')).join('L')+'Z').join('');
    const attrs=decorate?decorate(fips,c):{};
    return `<path fill-rule="evenodd" vector-effect="non-scaling-stroke" ${attrs.style||''} d="${d}"><title>${esc(c.name)}${attrs.title||''}</title></path>`;
  }).join('');
}
// Compare only cells retained in the final, complementary-masked layer.
function comparison(area,id,peer){
  const share=key=>{
    const n=area?.sites[key];
    return Number.isSafeInteger(n)&&n>=11&&Number.isSafeInteger(area.total)&&n<=area.total?n/area.total:null;
  };
  const focus=share(id),other=id===peer?null:share(peer);
  return {focus,other,gap:focus===null||other===null?null:100*(area.sites[id]-area.sites[peer])/area.total};
}
function trail(data,id,s,stats){
  if(!s.zip)return '';
  const peers=[...new Set([s.peer,...stats.peers.map(p=>p.id)].filter(Boolean))];
  const labels=peers.map(k=>[k,esc(data.sites[k].name)+' (PFI '+k+')']);
  const track=years.map(year=>{
    const layer=s.loaded[year]?.[s.payer];
    return {year,ready:!!layer,...comparison(layer?.areas[s.zip],id,s.peer)};
  });
  const peak=Math.max(0,...track.flatMap(t=>[t.focus,t.other]).filter(Number.isFinite));
  const bar=(value,kind)=>Number.isFinite(value)?
    `<div class="mcTrack"><i class="${kind}" style="width:${100*value/peak}%"></i><span>${pct(value)}</span></div>`:'<span aria-label="Unavailable">—</span>';
  return `<div class="mcTrail">
    <div class="mcLine"><h3>Share in ZIP ${s.zip}</h3>
    ${labels.length?`<div class="mcControls">${select('peer','Compare with hospital',labels,s.peer)}</div>`:''}</div>
    <p><b class="mcGain">Focus</b> · ${esc(data.sites[id].name)}${s.peer?`<br><b class="mcPeer">Peer</b> · ${esc(data.sites[s.peer].name)}`:''}</p>
    ${table(['Year','Focus',...(s.peer?['Peer','Lead']:[])],track.map(t=>
      `<tr class="${t.year===s.year?'mcHere':''}"><th scope="row">${t.year}</th>${!t.ready?`<td colspan="${s.peer?3:1}">Not loaded</td>`:
      `<td>${bar(t.focus,'')}</td>${s.peer?`<td>${bar(t.other,'mcPeerBar')}</td><td class="${shiftClass(t.gap)}">${points(t.gap)}</td>`:''}`}</tr>`).join(''))}
    <small>Bars share one scale${peak?' up to '+pct(peak):''}. ${s.peer?'Lead is focus minus peer share in percentage points. ':''}A dash means unavailable. Playback keeps this ZIP fixed.</small>
    </div>`;
}
function map(data,id,s,rows){
  const anchors=data.lab.anchors;
  const selected=anchors[s.zip],home=data.sites[id].point;
  const center=home||selected;
  let [cx,cy]=center?project(center):[340,265];
  const w=s.extent==='state'||!center?700:s.extent==='region'?200:53;
  const unit=w/680,h=unit*440;
  if(selected&&w<700){
    const [a,b]=project(selected);
    if(Math.abs(a-cx)>.45*w||Math.abs(b-cy)>.43*h){cx=a;cy=b}
  }
  const left=w===700?-10:cx-w/2,top=w===700?-12:cy-h/2;
  const height=w===700?570:440;
  const point=p=>{const [x,y]=project(p);return [(x-left)/unit,(y-top)/unit]};
  const inside=([x,y])=>x>=0&&x<=680&&y>=0&&y<=height;
  const visible=rows.filter(r=>anchors[r.zip]&&inside(point(anchors[r.zip])));
  const size=r=>Math.max(6,Math.min(23,5+Math.sqrt(s.metric==='stays'?r.n/30:r.share*400)));
  const difference=r=>s.metric==='gap'?r.gap:r.shift?.pp;
  const paired=s.metric==='change'||s.metric==='gap';
  const fill=r=>!paired?'#006f75':difference(r)>0?'#007569':difference(r)<0?'#bb512e':'#748a93';
  const homePt=home&&point(home);
  const hub=homePt&&inside(homePt)?`<path d="M${homePt[0]} ${homePt[1]-8}l8 8 -8 8 -8 -8Z" fill="#102e43" stroke="white" stroke-width="2" pointer-events="none"/>`:'';
  const dots=visible.slice().sort((a,b)=>Number(a.zip===s.zip)-Number(b.zip===s.zip)||b.n-a.n).map(r=>{
    const [x,y]=point(anchors[r.zip]),chosen=r.zip===s.zip;
    const name=`ZIP ${r.zip} · ${fmt(r.n)} stays · ${pct(r.share)} area share · ${s.metric==='gap'?'Lead':'Change'} ${points(difference(r))}`;
    const prior=s.timer&&r.shift&&s.loaded[s.base]?.[s.payer].areas[r.zip];
    const animate=prior?` class="mcMoving" style="--prior:${size({n:prior.sites[id],share:prior.sites[id]/prior.total})}px"`:'';
    return `<g role="button" aria-label="${name}" aria-pressed="${chosen}" tabindex="0" data-mc="zip-${r.zip}" transform="translate(${x} ${y})"><title>${name}</title><circle r="${size(r)+5}" fill="transparent"/><circle${animate} r="${size(r)}" fill="${fill(r)}" fill-opacity=".88" stroke="${chosen?'#103345':'white'}" stroke-width="${chosen?3:1.5}"/></g>`;
  }).join('');
  const boxes=[];
  const labels=visible.slice().sort((a,b)=>Number(b.zip===s.zip)-Number(a.zip===s.zip)).slice(0,5).map(r=>{
    const [x,y]=point(anchors[r.zip]);
    const pad=(a,b)=>Math.max(0,Math.abs(a)-b);
    for(const offY of [-54,54,-88,88,-125,125]){
      for(const offX of [0,92,-92,169,-169]){
        const a=Math.max(60,Math.min(620,x+offX)),b=y+offY;
        if(b<27||b>height-27||boxes.some(([px,py])=>Math.abs(px-a)<116&&Math.abs(py-b)<48))continue;
        if(visible.some(t=>{const [px,py]=point(anchors[t.zip]);return Math.hypot(pad(px-a,55),pad(py-b,21))<size(t)+4}))continue;
        if(homePt&&Math.abs(homePt[0]-a)<66&&Math.abs(homePt[1]-b)<30)continue;
        boxes.push([a,b]);
        const value=s.metric==='stays'?fmt(r.n):paired?points(difference(r)):pct(r.share);
        return `<path d="M${x} ${y}L${a} ${b}" stroke="${fill(r)}"/><rect x="${a-55}" y="${b-21}" width="110" height="42" fill="white" rx="7" stroke="${r.zip===s.zip?'#103345':fill(r)}" stroke-width="${r.zip===s.zip?2.5:1}"/><text x="${a}" y="${b-3}">ZIP ${r.zip}</text><text x="${a}" y="${b+14}" style="font-size:15px">${value}</text>`;
      }
    }
    return '';
  }).join('');
  return `<svg class="mcMap" viewBox="0 0 680 ${height}" role="group" aria-label="${s.year} reportable origins of stays at ${esc(data.sites[id].name)}">
    <g transform="scale(${1/unit}) translate(${-left} ${-top})" fill="#fffefa" stroke="#afc3c5" stroke-width=".8">${s.shape}</g>
    <g pointer-events="none" text-anchor="middle">${labels}</g>${dots}${hub}</svg>
    <p class="mcLegend">◆ Focus site &nbsp; · &nbsp; Circles scale by ${s.metric==='stays'?'stays':'focus share'}${paired?` &nbsp; <b class="mcGain">● ${s.metric==='gap'?'Ahead':'Gain'}</b> &nbsp; <b class="mcLoss">● ${s.metric==='gap'?'Behind':'Loss'}</b> &nbsp; ● Tied or unpaired`:''}</p>
    <small>${visible.length} of ${rows.length} in view · ${rows.filter(r=>!anchors[r.zip]).length} without coordinates. ZIP markers approximate origins using facility locations.</small>`;
}
function zipDetails(data,id,s,area,then,chosen){
  const bounds=core.concentration(area);
  const range=!bounds?'—':bounds.lower===bounds.upper?fmt(bounds.lower):fmt(Math.floor(bounds.lower))+'–'+fmt(Math.ceil(bounds.upper));
  const effect=chosen.shift;
  const rows=Object.entries(area.sites).sort((a,b)=>b[1]-a[1]);
  const shown=rows.filter(([other],i)=>i<7||other===id);
  const label=({n,total})=>pct(n/total);
  const before=then?.areas[s.zip];
  return `<section class="card mcDetail"><div class="eyebrow">Origin · ZIP ${s.zip} · ${s.year}</div>
    <h3>${pct(chosen.share)} of area stays went to this site</h3>
    <p>${fmt(chosen.n)} of ${fmt(chosen.total)} ${s.payer==='All'?'inpatient':title(s.payer)} stays in the area. This ZIP supplied ${pct(chosen.siteShare)} of the site’s stays.</p>
    ${effect?`<div class="mcEq"><div><small>Area volume</small><b>${sign(effect.demand)}</b></div><i>+</i><div><small>Share effect</small><b>${sign(effect.share)}</b></div><i>=</i><div><small>Net stays</small><b>${sign(effect.change)}</b></div></div>
    <small>Holding the ${s.base} share of ${label({n:before.sites[id],total:before.total})} constant gives ${fmt(effect.expected)} stays in ${s.year}.</small>`:'<p class="muted">A reportable comparison year is needed for the volume and share calculation.</p>'}
    <div class="mcHHI"><span>Destination concentration · HHI</span><strong>${range}</strong></div>
    <small>${pct(bounds?.coverage)} of stays are visible by destination. A higher index means greater concentration. Bounds allow for unlisted and withheld destinations.</small>
    ${table(['Leading sites','Stays','Share','Δ pp'],shown.map(([other,n])=>{
      const delta=core.marketShift({n:before?.sites[other],total:before?.total},{n,total:area.total})?.pp;
      return `<tr class="${other===id?'mcHere':''}"><td>${esc(data.sites[other].name)}</td><td>${fmt(n)}</td><td>${pct(n/area.total)}</td><td class="${shiftClass(delta)}">${points(delta)}</td></tr>`;
    }).join(''))}
    <small>Top seven listed destinations plus the focus site where applicable. Changes in percentage points compare ${s.year} with ${s.base||'an unavailable earlier year'}.</small>
    </section>`;
}
function competitorView(data,id,s,stats){
  const peers=stats.peers.slice();
  if(s.rank==='gain')peers.sort((a,b)=>b.gain-a.gain||b.pairedLossAreas-a.pairedLossAreas);
  const rows=peers.map(p=>{
    const zip=stats.rows.find(r=>s.loaded[s.year][s.payer].areas[r.zip].sites[p.id]).zip;
    const q=new URLSearchParams({zip,year:s.year,base:s.base||'2020',payer:s.payer,view:'dual',peer:p.id});
    return `<tr><td><a href="../atlas.html#markets/${id}?${esc(q)}">${esc(data.sites[p.id].name)} ↗</a><small>PFI ${p.id}</small></td><td>${p.common}</td>
      <td><div class="mcRail"><span style="width:${Math.min(100,100*p.overlap)}%"></span></div>${pct(p.overlap)}</td>
      <td>${p.pairedLossAreas?fmt(p.gainAreas)+' of '+fmt(p.pairedLossAreas):'—'}</td><td>${p.pairedLossAreas?sign(p.gain):'—'}</td></tr>`;
  }).join('');
  return `<section class="card"><div class="mcLine"><div><div class="eyebrow">Competitive overlap · ${s.year}</div><h3>Who serves the same areas?</h3></div>
    ${select('rank','Rank by',[['overlap','Origin overlap'],['gain','Gains in loss areas']],s.rank)}</div>
    <p>Overlap measures how much of two hospitals’ origin profiles is shared across reportable ZIPs. In areas where the focus site lost share, the last two columns count where each peer gained share and estimate those gains in stays.</p>
    ${rows?table(['Hospital','Shared ZIPs','Overlap floor','Gains / paired','Gain effect'],rows):'<p class="muted">No overlapping sites have reportable counts.</p>'}
    <small>Peer gains can coincide with focus-site declines for many reasons. They do not identify patients switching hospitals. Open any peer to compare in the original Atlas and load its reported years.</small></section>`;
}
// Destination county, never a residential county inferred from ZIP or from an anchor.
function countyFlows(data,plan){
  const counties=Object.fromEntries(Object.keys(data.counties).map(f=>[f,{assigned:0,capacity:0,sites:0,miles:0}]));
  const seen=new Set();
  let assigned=0,capacity=0,distant=0;
  const whole=n=>Number.isSafeInteger(n)&&n>=0;
  for(const d of plan.destinations){
    const f=data.sites[d.id]?.fips;
    if(!/^36\d{3}$/.test(f)||!counties[f]||seen.has(String(d.id))||
       !whole(d.added)||!whole(d.cap)||d.added>d.cap||!Number.isFinite(d.distance)||d.distance<0)
      throw Error('Unverified receiving site or county.');
    seen.add(String(d.id));
    const c=counties[f];
    c.assigned+=d.added;c.capacity+=d.cap;c.sites++;c.miles+=d.added*d.distance;
    assigned+=d.added;capacity+=d.cap;
    if(d.distance>10)distant+=d.added;
  }
  if(!whole(plan.unallocated)||!whole(plan.demand)||assigned!==plan.assigned||
    capacity!==plan.capacity||assigned+plan.unallocated!==plan.demand)throw Error('County allocation failed to reconcile.');
  return {counties,distant};
}
const indicators={
  total_population:['Population','Residents',[0,50000,100000,250000,1000000]],
  no_vehicle_share:['No vehicle','Households without a vehicle',[0,5,10,20,40]],
  poverty_share:['Below poverty','People below poverty among those with status determined',[0,5,10,15,20]],
  foreign_born_share:['Foreign-born share','Foreign-born residents',[0,5,10,20,30]],
  bachelors_plus_share_all:['College attainment','Adults 25+ with a bachelor’s degree or higher',[0,20,30,40,50]]
};
const accessTables={no_vehicle_share:'B08201',poverty_share:'B17001'};
function measure(data,fips,key){
  if(data.period!=='2019-2023 ACS'||!Object.hasOwn(indicators,key))return null;
  const code=accessTables[key];
  if(code&&data.vulnerabilitySource?.[code]?.url!==
    'https://www2.census.gov/programs-surveys/acs/summary_file/2023/table-based-SF/data/5YRData/acsdt5y2023-'+code.toLowerCase()+'.dat')return null;
  const pair=data.counties[fips]?.[key];
  if(!Array.isArray(pair))return null;
  const [x,moe]=pair;
  if(!Number.isFinite(x)||x<0||(key!=='total_population'&&x>100))return null;
  return {x,moe:Number.isFinite(moe)&&moe>=0?moe:null};
}
function displayMeasure(data,fips,key){
  const estimate=measure(data,fips,key);
  if(!estimate)return 'Unavailable';
  const population=key==='total_population',digits=population?0:1;
  const {x,moe}=estimate;
  const label=fmt(x,digits)+(population?'':'%');
  return label+(moe===null?' · MOE unavailable':population&&moe===0?' · controlled':
    ' ± '+(moe>0&&moe<.05?'&lt;0.1':fmt(moe,digits))+(population?'':' pp'));
}
function communityPanel(data,id,s){
  const keys=Object.keys(data.counties||{}).sort((a,b)=>data.counties[a].name.localeCompare(data.counties[b].name));
  const home=data.sites[id].fips;
  if(!keys.length||!keys.includes(home)||keys.some(f=>!/^36\d{3}$/.test(f)||!data.counties[f].shape)){
    s.overlay='';return null;
  }
  const api=globalThis.AtlasScenarios;
  const saved=api?.snapshot(id);
  const inputs=saved?.release===data.release?saved?.closure?.inputs:null;
  let plan,flow,problem;
  if(api)try{
    const trial=api.closure(data,id,inputs||{});
    flow=countyFlows(data,trial);plan=trial;
  }catch(e){
    problem=e instanceof RangeError?'Reportable 2024 stays and a mapped hospital are needed for diversion.':
      'Diversion unavailable. Receiving-site geography or totals could not be verified.';
  }
  const layers=Object.keys(indicators).filter(k=>keys.some(f=>measure(data,f,k)));
  if(!plan&&!layers.length){s.overlay='';return null}
  const options=layers.map(k=>[k,indicators[k][0]]);
  const references=layers.filter(k=>accessTables[k]).map(k=>{
    const code=accessTables[k];
    return `<a href="https://data.census.gov/table/ACSDT5Y2023.${code}?g=040XX00US36$0500000">${indicators[k][0]} (${code})</a>`;
  }).join(' · ');
  if(plan)options.unshift(['assigned','Assigned stays'],['capacity','Modeled capacity']);
  if(!options.some(([k])=>k===s.overlay))s.overlay=options[0][0];
  if(!keys.includes(s.county))s.county=home;
  const panel=document.createElement('div');panel.className='mc mcCommunity';
  const county=f=>esc(data.counties[f].name);
  const selected=f=>flow?.counties[f];
  const controls=keys.map(f=>[f,county(f)+(f===home?' · focus':'')]);
  const caption=plan?`<div class="mcEq">
    <div><small>Displaced</small><b>${fmt(plan.demand)}</b></div><i>=</i>
    <div><small>Assigned</small><b>${fmt(plan.assigned)}</b></div><i>+</i>
    <div><small>Unassigned</small><b>${fmt(plan.unallocated)}</b></div></div>
    <p>${plan.assigned?`<strong>${pct(flow.distant/plan.assigned)}</strong> of assigned stays go to sites over 10 straight-line miles from the focus hospital. Mean separation is ${fmt(plan.weightedMiles,1)} miles.`:'No stays are assigned. Distance measures are unavailable.'}
    These distances connect facilities. They cannot measure patient travel time.</p>`:
    `<p role="status">${problem||'Diversion unavailable.'}</p>`;
  const a=plan?.inputs;
  const context=plan?`<p>${inputs?'Your Scenarios settings':'Default stress test'} · ${a.diversion}% of <strong>${fmt(plan.source)}</strong> all-payer 2024 stays at ${esc(data.sites[id].name)} displaced. NY sites within ${a.radius} miles have ${fmt(plan.capacity)} modeled slots.
    <a href="#scenarios?site=${id}">Change assumptions</a></p>
    <small>Assumes ${a.spare}% spare beds, ${a.days}-day stays, ${a.growth}% growth cap and distance exponent ${a.decay}. Settings stay in this tab. A ${esc(data.capacity?.date||'single-date')} staffed-bed snapshot cannot establish actual availability or compatible services.</small>`:'';
  let zoom=false;
  function draw(focus){
    const f=s.county,layer=s.overlay,c=selected(f),metric=Object.hasOwn(indicators,layer);
    const stops=metric?indicators[layer][2]:[0,1,250,1000,5000];
    const colors=['#e2f1ef','#acddd2','#62b6ab','#217c7c','#154456'];
    const value=k=>metric?measure(data,k,layer)?.x:selected(k)[layer];
    const format=x=>fmt(x,metric&&layer!=='total_population'?1:0)+(metric&&layer!=='total_population'?'%':'');
    const describe=k=>metric?displayMeasure(data,k,layer):fmt(value(k));
    const paths=outlines(data,k=>{
      const v=value(k);
      const fill=Number.isFinite(v)?colors[stops.findLastIndex(n=>v>=n)]:'#d6d9dc';
      return {style:`fill="${fill}" data-mc="county-${k}" ${k===f?'stroke="#a23c1b" stroke-width="2.8"':''}`,title:' · '+describe(k)};
    });
    let box='-10 -12 700 570';
    if(zoom){
      const pts=data.counties[f].shape.coordinates.flat(data.counties[f].shape.type==='Polygon'?1:2);
      const xs=[],ys=[];
      for(const [lon,lat] of pts){const [x,y]=project([lat,lon]);xs.push(x);ys.push(y)}
      const lo=Math.min(...xs),hi=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
      const width=Math.max(60,(hi-lo)*1.5,(bottom-top)*1.9),height=width*570/700;
      box=`${(lo+hi-width)/2} ${(top+bottom-height)/2} ${width} ${height}`;
    }
    const legend=stops.map((v,i)=>`<span><i style="background:${colors[i]}"></i>${!i&&!metric?'0':'≥ '+format(v)}</span>`).join('');
    const receivers=plan?keys.filter(k=>selected(k).sites).sort((x,y)=>selected(y).assigned-selected(x).assigned):[];
    const sites=receivers.map(k=>{
      const row=selected(k);
      return `<tr${k===f?' class="mcHere"':''}><td><button data-mc="pick-${k}" aria-pressed="${k===f}">${county(k)}</button></td><td>${row.sites}</td><td>${fmt(row.capacity)}</td><td>${fmt(row.assigned)}</td><td>${row.assigned?fmt(row.miles/row.assigned,1):'—'}</td></tr>`;
    }).join('');
    panel.innerHTML=`<section class="card">
      <div class="eyebrow">Community context · New York</div>
      <h2>Where could displaced stays fit?</h2>
      ${context}
      <div class="mcPair"><div>
        <div class="mcControls">${select('overlay','County shading',options,layer)}${select('county','Explore county',controls,f)}
          <button data-mc="zoom" aria-pressed="${zoom}">${zoom?'Show state':'Zoom to county'}</button></div>
        <svg class="mcMap mcCounties" role="img" aria-label="New York county map. ${metric?indicators[layer][1]:layer==='assigned'?'Assigned stays':'Modeled capacity'} · ${county(f)} ${describe(f)}. Select any county in the menu for details." viewBox="${box}">
          <g stroke="#739095" stroke-width=".7">${paths}</g></svg>
        <div class="mcScale">${legend}${keys.some(k=>!Number.isFinite(value(k)))?'<span><i style="background:#d6d9dc"></i>Unavailable</span>':''}</div>
        <small>${metric?'ACS 2019–23 · '+indicators[layer][1]:'Simulated annual stays by receiving hospital county'}. Rust outline marks the selected county.</small>
      </div><div>
        <h3>${county(f)} County${home===f?' · focus site':''}</h3>
        ${c?`<p>${fmt(c.assigned)} modeled stays assigned across ${c.sites} eligible sites with ${fmt(c.capacity)} modeled slots. ${c.assigned?'Mean separation '+fmt(c.miles/c.assigned,1)+' miles.':''}</p>`:''}
        ${layers.length?`<dl class="mcFacts">${layers.map(k=>`<div${k===layer?' class="mcActive"':''}><dt>${indicators[k][1]}</dt><dd>${displayMeasure(data,f,k)}</dd></div>`).join('')}</dl>
          <small>2019–23 ACS five-year estimates with 90% margins of error. County populations describe residents. They do not identify patients, travel needs or individual vulnerability.${references?'<br>'+references:''}</small>`:''}
        ${caption}
      </div></div>
      ${sites?`<h3>All eligible receiving counties</h3>${table(['County','Sites','Slots','Assigned','Mean miles'],sites)}`:''}
      <small>Independent of the ZIP, year and payer filters. NYSDOH <a href="https://health.data.ny.gov/d/sf4k-39ay">2024 discharges</a> and <a href="https://health.data.ny.gov/d/2dbc-sqe7">staffed beds</a>. Census <a href="https://www2.census.gov/programs-surveys/acs/summary_file/2023/table-based-SF/data/5YRData/">ACS five-year tables</a> with 2023 county boundaries. No assignment from ZIP to county.</small>
    </section>`;
    if(focus)panel.querySelector('[data-mc="'+focus+'"]')?.focus({preventScroll:true});
  }
  panel.addEventListener('change',e=>{
    const key=e.target.dataset.mc,v=e.target.value;
    if(key==='county'&&keys.includes(v)||key==='overlay'&&options.some(([k])=>k===v)){
      s[key]=v;draw(key);
    }
  });
  panel.addEventListener('click',e=>{
    const action=e.target.closest('[data-mc]')?.dataset.mc;
    if(action==='zoom'){zoom=!zoom;draw('zoom');return}
    const [key,f]=action?.split('-')||[];
    if((key==='county'||key==='pick')&&keys.includes(f)){s.county=f;draw(key==='pick'?action:'county')}
  });
  draw();return panel;
}
function filters(data,id){
  const s=states.get(data);
  if(!s||s.id!==String(id))return {};
  const {payer,year,base,metric,extent,rank,zip}=s;
  return {payer,year,...(base?{base}:{}),metric,extent,rank,...(/^\d{3}$/.test(zip)?{zip}:{}),
    ...(s.hold&&zip?{hold:'1'}:{}),...(s.peer?{peer:s.peer}:{}),...(s.overlay?{overlay:s.overlay,county:s.county}:{})};
}
function restore(s,q,data){
  if(!q||!['year','base','payer','metric','extent','rank','zip','peer','county','overlay'].some(k=>q.has(k)))return;
  const pick=(k,allowed,fallback)=>allowed.includes(q.get(k))?q.get(k):fallback;
  s.year=pick('year',years,'2024');
  const earlier=years.filter(y=>y<s.year);
  s.base=pick('base',earlier,earlier.at(-1)||'');
  s.payer=pick('payer',groups,'All');
  s.metric=pick('metric',['change','share','stays','gap'],'change');
  s.extent=pick('extent',['area','region','state'],'area');
  s.rank=pick('rank',['overlap','gain'],'overlap');
  s.zip=/^\d{3}$/.test(q.get('zip'))?q.get('zip'):'';
  const peer=q.get('peer');
  s.peer=/^\d+$/.test(peer)&&peer!==s.id&&data.sites[peer]?peer:'';
  s.county=pick('county',Object.keys(data.counties||{}),'');
  s.overlay=q.get('overlay');
  s.hold=q.get('hold')==='1'&&!!s.zip;
  s.requested=s.zip;
}
function mount(root,data,id,q){
  id=String(id);
  if(!data.sites[id])throw Error('Unknown market site.');
  if(!states.has(data))states.set(data,{loaded:{},year:'2024',base:'2023',payer:'All',extent:'area',
    rank:'overlap',metric:'change',shape:outlines(data),errors:{},recovery:50});
  const s=states.get(data);
  if(s.id!==id)Object.assign(s,{zip:'',id,requested:'',peer:'',county:'',overlay:'',hold:false});
  restore(s,q,data);
  clearInterval(s.timer);s.timer=null;
  const page=document.createElement('div');page.className='mc';
  const communities=communityPanel(data,id,s);
  if(communities)root.replaceChildren(page,communities);
  else root.replaceChildren(page);
  function stop(){clearInterval(s.timer);s.timer=null}
  function draw(focus){
    if(!root.contains(page)||page.isConnected===false){stop();return}
    const now=s.loaded[s.year]?.[s.payer],then=s.loaded[s.base]?.[s.payer];
    const verified=years.filter(y=>s.loaded[y]),pending=[s.year,s.base].filter(y=>y&&!s.loaded[y]);
    const stats=core.competition(now,then,id),rows=stats.rows;
    const chosen=rows.find(r=>r.zip===s.zip)||(!s.hold||!s.zip?rows[0]:null);
    if(chosen)s.zip=chosen.zip;
    if(!s.peer&&stats.peers.length&&!s.timer)s.peer=stats.peers[0].id;
    if(s.peer)for(const r of rows)r.gap=comparison(now.areas[r.zip],id,s.peer).gap;
    const earlier=years.filter(y=>y<s.year).reverse();
    const timeline=years.map(y=>{
      const r=core.maskedMix(data.mix[y])[id];
      return s.payer==='All'?r?.[0]:r?.[1][data.groups.indexOf(s.payer)];
    });
    const biggest=Math.max(1,...timeline.filter(Number.isFinite));
    const allowPlay=verified.length>=2&&!s.pending;
    const playback=s.timer?'Pause': 'Play years';
    const options=`<div class="card mcTop">
      <div class="mcLine"><div><div class="eyebrow">Patient origins · NY SPARCS</div><h2>Where market share shifted</h2></div>
        <div class="mcControls">${select('payer','Primary payer',groups.map(k=>[k,title(k)]),s.payer)}
        ${select('base','Compare with',earlier.length?earlier.map(y=>[y,y]):[['','No prior year']],s.base,!earlier.length)}</div></div>
      <p>All origins at ${esc(data.sites[id].name)} · ${title(s.payer)} discharges. Choose a year, then load statewide grouped counts to see ZIP shares.</p>
      <div class="mcYears" role="group" aria-label="Discharge year">${years.map((y,i)=>`<button data-mc="year-${y}" aria-pressed="${s.year===y}" aria-label="${y} · ${fmt(timeline[i])} discharges · ${s.loaded[y]?'verified':'origins not loaded'}">
        <span>${y}${s.loaded[y]?' ✓':''}</span><b>${fmt(timeline[i])}</b><i style="width:${100*(timeline[i]||0)/biggest}%"></i></button>`).join('')}</div>
      <div class="mcLine"><div class="mcActions">
        ${s.pending?'':(pending.length?`<button class="primary" data-mc="pair">Load ${pending.slice().reverse().join(' + ')}</button>`:'')+
        (verified.length<6?'<button data-mc="all">Load 2019–24</button>':'')}
        ${allowPlay?`<button data-mc="play">${playback}</button>`:''}</div>
        <span role="status" class="muted">${s.pending?'Checking '+s.pending+' · ':''}${verified.length} of 6 years verified</span></div>
      <small>Each load contacts NYSDOH for statewide grouped counts. The request omits your selected hospital and ZIP. Copy link includes the market filters.</small>
      ${s.requested&&!now?`<p>Load the selected years to check ZIP ${s.requested}.</p>`:''}
      ${s.requested&&now&&chosen?.zip!==s.requested?`<p role="status">ZIP ${s.requested} has no reportable result here.${chosen?' Showing ZIP '+chosen.zip+'.':''}</p>`:''}
      ${Object.keys(s.errors).length?`<p role="alert">Could not verify ${Object.keys(s.errors).sort().join(', ')}. Retry the missing years. Results already verified remain available.</p>`:''}
    </div>`;
    const methods=`<details class="card mcNotes"><summary>Methods and sources</summary>
      <p>A load requests only statewide discharge counts by three-digit ZIP prefix, facility and primary payer. No selected hospital or ZIP enters that request. Counts must reconcile to the release by year, payer and available hospital totals. Results remain in this page’s memory. A dash indicates missing or withheld data. Stays can include repeated visits.</p>
      <p>Each origin’s market share divides site stays by all stays reported for the same origin, year and payer. The area effect applies the initial share to the new volume, rounding to whole stays. The residual is the share effect. The shortfall scenario adds only negative share effects in matched areas, holding other areas fixed. Paired coverage uses all current site stays as the denominator.</p>
      <p>Origin overlap sums the smaller of two hospitals’ site shares in each shared ZIP. Withheld and unassigned origins cannot contribute to this lower bound. Competitor gains include only positive share effects where the focus site lost share and both hospitals reported in both years.</p>
      <p>The Herfindahl–Hirschman index (HHI) ranges up to 10,000. The lower bound sums squared visible destination shares on a percent scale. The upper bound adds the squared unresolved share as a single unlisted destination. These describe recorded facility identifiers, without consolidating health systems. ZIP markers are approximate. A reporting change can resemble a shift in share.</p>
      <p>NYSDOH annual releases · ${years.map(y=>`<a href="${esc(data.sparcsSources[y])}" target="_blank" rel="noopener">${y}</a>`).join(' · ')}</p>
    </details>`;
    let body='';
    if(!now)body=`<section class="card"><h3>Trace origins for ${s.year}</h3><p>Load the selected years to compare local shares, examine concentration and find overlapping hospitals. Load all six to play the timeline. Only reportable ZIP origins are shown.</p></section>`;
    else if(!rows.length)body=`<section class="card"><h3>No reportable ZIP origins</h3><p>Try a different payer, hospital or year. Missing flows cannot be treated as zero.</p>${trail(data,id,s,stats)}</section>`;
    else{
      const partial=data.sites[id].opened&&s.base&&data.sites[id].opened>s.base+'-01-01';
      const area=now.areas[s.zip];
      const ranked=rows.map(r=>`<tr class="${r===chosen?'mcHere':''}"><td><button data-mc="area-${r.zip}" aria-pressed="${r===chosen}">${r.zip}</button></td><td>${fmt(r.n)}</td><td>${pct(r.share)}</td><td class="${shiftClass(r.shift?.pp)}">${points(r.shift?.pp)}</td><td>${sign(r.shift?.share)}</td>${s.peer?`<td class="${shiftClass(r.gap)}">${points(r.gap)}</td>`:''}</tr>`).join('');
      body=`${partial?'<p role="note" class="card">This facility’s recorded opening follows the start of the comparison year. Check for a new identifier or a partial year.</p>':''}
        <div class="mcPair"><section class="card">
          <div class="mcLine"><div><div class="eyebrow">${s.year} · ${title(s.payer)}</div><h3>Service area</h3></div>
          <div class="mcControls">${select('metric','Map by',[['change','Share change'],['share','Area share'],['stays','Stays'],...(s.peer?[['gap','Lead over peer']]:[])],s.peer?s.metric:s.metric==='gap'?'change':s.metric)}
          ${select('extent','Extent',[['area','Local'],['region','Region'],['state','State']],s.extent)}</div></div>
          ${map(data,id,s.peer||s.metric!=='gap'?s:{...s,metric:'change'},rows)}
          ${trail(data,id,s,stats)}</section>${chosen?zipDetails(data,id,s,area,then,chosen):
            `<section class="card"><h3>ZIP ${s.zip} · ${s.year}</h3><p role="status">No reportable focus-site share for this ZIP. The selection stays fixed. Choose another ZIP to leave this gap.</p></section>`}</div>
        <div class="mcPair"><section class="card"><div class="eyebrow">All reportable origins</div><h3>Site volume by ZIP prefix</h3>
        <p>Select a row or a map marker to examine the destination mix.</p>
        ${table(['ZIP','Stays','Area share','Δ pp','Share effect',...(s.peer?['Lead']:[])],ranked)}
        <small>Each share effect is the difference in stays versus a constant initial share. A dash indicates an unpaired area.</small></section>
        <section class="card mcCounter"><div class="eyebrow">Illustrative scenario</div><h3>Recovering prior market share</h3>
        ${stats.paired?`<p>${stats.paired} paired ZIP prefixes cover ${pct(stats.coverage)} of this site’s ${s.year} volume. The combined shortfall in areas that lost share was <strong>${fmt(stats.shortfall)} stays</strong> compared with maintaining ${s.base} shares.</p>
        <label for="mcRecovery">Portion of shortfall recovered <output id="mcPortion">${s.recovery}%</output></label>
        <input type="range" id="mcRecovery" data-mc="recovery" min="0" max="100" step="5" value="${s.recovery}">
        <div class="mcAmount"><b id="mcAdditional">${sign(Math.round(stats.shortfall*s.recovery/100))}</b> additional stays</div>
        <small>Holds market volume and all other areas fixed. This illustration makes no assumption about capacity or likelihood.</small>`:
          '<p>Load an earlier year with comparable ZIPs to see this scenario.</p>'}</section></div>
        ${competitorView(data,id,s,stats)}`;
    }
    const pos=page.querySelector('[data-mc="'+focus+'"]')?.closest('.mcScroll')?.scrollTop;
    page.innerHTML=options+body+methods;
    if(focus){
      const next=page.querySelector('[data-mc="'+focus+'"]');
      if(next?.closest('.mcScroll')&&pos)next.closest('.mcScroll').scrollTop=pos;
      next?.focus({preventScroll:true});
    }
    const slider=page.querySelector('#mcRecovery');
    if(slider)slider.oninput=()=>{
      s.recovery=+slider.value;
      page.querySelector('#mcPortion').textContent=s.recovery+'%';
      page.querySelector('#mcAdditional').textContent=sign(Math.round(stats.shortfall*s.recovery/100));
    };
  }
  async function load(list){
    if(s.pending)return;
    stop();
    const todo=[...new Set(list)].filter(y=>y&&!s.loaded[y]);
    for(let i=0;i<todo.length;i+=2){
      const slice=todo.slice(i,i+2);
      s.pending=slice.join(' and ');s.refresh();
      await Promise.all(slice.map(async y=>{
        try{
          const res=await fetch(core.query(y,data.sparcsSources[y]),{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(90000)});
          if(!res.ok)throw Error('Unavailable.');
          s.loaded[y]=core.aggregate(data,y,await res.json());
          delete s.errors[y];
        }catch{s.errors[y]=true}
      }));
    }
    s.pending='';s.refresh();
  }
  function setYear(y,playing=false){
    s.year=y;
    const prior=years.filter(v=>v<y&&(!playing||s.loaded[v])).at(-1);
    if(playing||!s.base||s.base>=y)s.base=prior||'';
  }
  page.addEventListener('change',e=>{
    const key=e.target.dataset.mc;
    if(!['payer','base','extent','rank','metric','peer'].includes(key))return;
    if(key==='peer'&&(!/^\d+$/.test(e.target.value)||id===e.target.value||!data.sites[e.target.value]))return;
    stop();s.requested='';s[key]=e.target.value;draw(key);
  });
  page.addEventListener('keydown',e=>{
    if(['Enter',' '].includes(e.key)&&e.target.matches('svg [data-mc]')){
      e.preventDefault();e.target.dispatchEvent(new MouseEvent('click',{bubbles:true}));
    }
  });
  page.addEventListener('click',e=>{
    const action=e.target.closest('[data-mc]')?.dataset.mc;
    if(!action)return;
    const [key,v]=action.split('-');
    if(key==='pair'){load([s.year,s.base]);return}
    if(key==='all'){load([s.year,s.base,...years.slice().reverse()]);return}
    if(['year','play','area','zip'].includes(key))s.requested='';
    if(key==='play'){
      if(s.timer){stop();draw('play');return}
      const ready=years.filter(y=>s.loaded[y]);
      if(ready.length<2)return;
      s.hold=true;
      let i=0;setYear(ready[i],true);
      s.timer=setInterval(()=>{
        if(!root.contains(page)||++i>=ready.length){stop();draw('play');return}
        setYear(ready[i],true);draw('play');
      },1800);
      draw('play');return;
    }
    if(key==='year'&&years.includes(v)){stop();s.hold=true;setYear(v);draw(action)}
    if((key==='area'||key==='zip')&&/^\d{3}$/.test(v)){stop();s.zip=v;s.hold=true;draw(action)}
  });
  s.refresh=()=>draw();draw();
}
const api={mount,filters,comparison,countyFlows,measure};
if(typeof module!=='undefined')module.exports=api;
else globalThis.AtlasMarkets=api;
})();
