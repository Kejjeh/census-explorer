'use strict';

// NYSDOH statewide record counts reconciled to each year's archived SPARCS PFI totals.
const originTotals={2019:2339462,2020:2052408,2021:2135260,2022:2103433,2023:2125754,2024:2196737};
// Sums of the pinned primary-payer releases. Order matches marketGroups below.
const payerTotals={
  2019:[660213,927530,592832],2020:[602013,798585,524040],2021:[656204,841481,538611],
  2022:[653010,843332,514122],2023:[648713,867570,506508],2024:[635606,929267,521992]
};
const marketGroups=['Medicaid','Medicare','Commercial'];
const marketPayerNames=new Map([
  ['Medicaid','Medicaid'],['Medicare','Medicare'],['Blue Cross/Blue Shield','Commercial'],
  ['Private Health Insurance','Commercial']
]);
function marketQuery(year,source,withPayer=false){
  if(!Object.hasOwn(originTotals,year))throw Error('Unreviewed origin year.');
  const key=Number(year)===2024?'zip_code':'zip_code_3_digits';
  const fields=key+',permanent_facility_id'+(withPayer?',payment_typology_1':'');
  return 'https://health.data.ny.gov/resource/'+source.split('/').pop()+'.json?'+new URLSearchParams({
    '$select':fields+',count(*) as n',
    '$group':fields,'$order':fields,'$limit':'50000'
  });
}

function marketLayers(rows,year,mix,groups){
  const bucket={All:new Map(),Medicaid:new Map(),Medicare:new Map(),Commercial:new Map()};
  const seen=new Set();
  for(const row of rows){
    const z=row.zip_code??row.zip_code_3_digits,p=row.permanent_facility_id,category=row.payment_typology_1;
    const key=JSON.stringify([z,p]),raw=JSON.stringify([z,p,category]),n=Number(row.n);
    if(!Number.isSafeInteger(n)||n<1||seen.has(raw))throw Error('Invalid or repeated payer group.');
    seen.add(raw);
    for(const name of ['All',marketPayerNames.get(category)]){
      if(!name)continue;
      const table=bucket[name];
      if(!table.has(key))table.set(key,{zip_code:z,permanent_facility_id:p,n:0});
      table.get(key).n+=n;
    }
  }
  const out={All:originMatrix([...bucket.All.values()],originTotals[year],mix)};
  for(const [i,name] of marketGroups.entries()){
    const index=groups.indexOf(name);
    if(index<0)throw Error('Missing payer group.');
    const refs={};
    for(const [id,r] of Object.entries(mix)){
      const n=usingPayer(r,index);
      if(available(n)&&n>=11)refs[id]=[n];
    }
    const layer=originMatrix([...bucket[name].values()],payerTotals[year][i],refs);
    for(const [z,area] of Object.entries(layer)){
      if(area.total<11||out.All[z].total-area.total<11){delete layer[z];continue}
      for(const id of Object.keys(area.sites)){
        const all=out.All[z]?.sites[id];
        if(!refs[id]||!available(all)||all-area.sites[id]<11)delete area.sites[id];
      }
    }
    out[name]=layer;
  }
  // Prevent isolation of a small remainder by subtracting several visible payer groups.
  for(const [z,area] of Object.entries(out.All)){
    const totals=marketGroups.filter(k=>out[k][z]);
    const missing=area.total-totals.reduce((n,k)=>n+out[k][z].total,0);
    if(missing>0&&missing<11&&totals.length){
      const k=totals.sort((a,b)=>out[a][z].total-out[b][z].total)[0];
      delete out[k][z];
    }
    for(const [id,n] of Object.entries(area.sites)){
      const shown=marketGroups.filter(k=>available(out[k][z]?.sites[id]));
      const remainder=n-shown.reduce((v,k)=>v+out[k][z].sites[id],0);
      if(remainder>0&&remainder<11&&shown.length){
        const least=shown.sort((a,b)=>out[a][z].sites[id]-out[b][z].sites[id])[0];
        delete out[least][z].sites[id];
      }
    }
  }
  return out;
}

// Hold the initial hospital share fixed. Round once and balance the residual to whole stays.
function marketShift(a,b){
  if(![a.n,b.n,a.total,b.total].every(n=>Number.isSafeInteger(n)&&n>=11)||a.n>a.total||b.n>b.total)return null;
  const expected=Math.round(b.total*a.n/a.total);
  return {expected,demand:expected-a.n,share:b.n-expected,change:b.n-a.n,
    pp:100*(b.n/b.total-a.n/a.total)};
}

// Preserve small shares and changes without turning real volume into a displayed zero.
function marketPercent(value){
  if(!available(value))return '—';
  const edge=Math.min(Math.abs(value),Math.abs(100-value));
  const places=edge===0||edge>=1?1:edge>=.01?2:edge>=.001?3:4;
  return fmt(value,places)+'%';
}
function marketPoints(v){
  if(!available(v))return '—';
  if(v!==0&&Math.abs(v)<.005)return (v>0?'↑':'↓')+' <0.01';
  return sign(v,n=>fmt(n,2));
}
function originSpark(series){
  const values=series.map(r=>r[1]).filter(available);
  if(values.length<3)return '';
  const peak=Math.max(...values);
  let path='',dots='',join=false;
  for(const [i,[,n]] of series.entries()){
    if(!available(n)){join=false;continue}
    const x=4+i*14,y=23-19*n/peak;
    path+=(join?'L':'M')+x+' '+y;
    dots+=`<circle cx="${x}" cy="${y}" r="2.4"/>`;
    join=true;
  }
  const text=series.map(([y,n])=>y+' · '+(available(n)?fmt(n):'unavailable')).join(', ');
  return `<svg class="originSpark" role="img" aria-label="${text}" viewBox="0 0 78 27"><title>${text}</title><path d="${path}" stroke="currentColor" stroke-width="1.8" fill="none"/>${dots}</svg>`;
}

// Label boxes share a 670 × 549 drawing grid at every zoom level.
function marketBox(px,py,width,height,obstacles){
  let best=null;
  for(let y=10+height/2;y<540-height/2;y+=9){
    for(let x=10+width/2;x<660-width/2;x+=10){
      const d=Math.hypot(Math.max(0,Math.abs(x-px)-width/2),Math.max(0,Math.abs(y-py)-height/2));
      const score=d+.18*Math.hypot(x-px,y-py);
      if(best&&best.score<=score)continue;
      if(!obstacles.some(b=>Math.abs(b.x-x)<(b.width+width)/2+6&&Math.abs(b.y-y)<(b.height+height)/2+6))
        best={x,y,width,height,score};
    }
  }
  return best;
}
// Opt-in browser storage. Only already masked, directory-linked counts survive a reload.
const marketStorageKey='nyha-ready-markets-v1';
function cacheIdentity(D){
  return [D.release,D.parts?.mix?.sha256,JSON.stringify(D.sparcsSources),JSON.stringify(payerTotals)].join('|');
}
async function marketDigest(text){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
function localMarketRows(D,source){
  const output={};
  for(const y of Object.keys(originTotals)){
    const registry=output[y]={};
    for(const group of ['All',...marketGroups]){
      const index=group==='All'?-1:D.groups.indexOf(group);
      const layer=source[y]?.[group];
      if(!layer)throw Error('Incomplete years');
      const result=registry[group]={};
      for(const [z,area] of Object.entries(layer)){
        if(!/^\d{3}$/.test(z))continue;
        if(!Number.isSafeInteger(area.total)||area.total<11||area.total>originTotals[y])throw Error('Invalid market');
        const sites={};let sum=0;
        for(const [id,n] of Object.entries(area.sites)){
          if(!Object.hasOwn(D.sites,id)||!D.mix[y][id])continue;
          const limit=usingPayer(D.mix[y][id],index);
          if(!available(limit)||limit<11)continue;
          if(!Number.isSafeInteger(n)||n<11||n>limit)throw Error('Invalid count');
          sum+=n;sites[id]=n;
        }
        if(sum>area.total)throw Error('Invalid sum');
        result[z]={total:area.total,sites};
      }
      if(!Object.keys(result).length)throw Error('Missing areas');
    }
  }
  return output;
}
async function rememberMarkets(D,loaded,storage,now=Date.now()){
  const payload=JSON.stringify({id:cacheIdentity(D),saved:now,layers:localMarketRows(D,loaded)});
  const checksum=await marketDigest(payload);
  storage.setItem(marketStorageKey,checksum+payload);
  return {saved:now,size:payload.length+checksum.length};
}
async function recallMarkets(D,storage,now=Date.now()){
  const item=storage.getItem(marketStorageKey);
  if(!item)return null;
  try{
    const payload=item.slice(64);
    if(item.slice(0,64)!==await marketDigest(payload))throw Error('Integrity check');
    const rec=JSON.parse(payload);
    if(rec.id!==cacheIdentity(D)||!Number.isSafeInteger(rec.saved)||now<rec.saved||now-rec.saved>=30*86400000)
      throw Error('Stale data');
    return {saved:rec.saved,size:item.length,layers:localMarketRows(D,rec.layers)};
  }catch{
    storage.removeItem(marketStorageKey);
    return null;
  }
}
function makeMarkets(ui){
  const percent=marketPercent;
  const pointDiff=v=>`<b class="${v<0?'down':'up'}">${esc(marketPoints(v))}</b>`;
  const {D,S,ids,button,controls,select,table,link,tile,stats,info,note,panel,head,pickSite,render,focus,active,share,download,trend,both}=ui;
  const anchors=D.lab.anchors;
  const years=Object.keys(originTotals), loaded={}, loading=new Set(),problems={};
  let batch=false,payer='All',view='flows',peer='',sort='size',zoom=1;
  let checked=false,remembered=null,saving=false,cacheMessage='';
  async function recall(){
    if(checked||!D.parts)return;
    checked=true;
    try{
      const result=await recallMarkets(D,localStorage);
      if(result&&!batch&&!Object.keys(loaded).length){
        Object.assign(loaded,result.layers);
        remembered={saved:result.saved,size:result.size};
        if(active()==='markets')render();
      }
    }catch{cacheMessage='Browser storage is unavailable. You can still use the live data.'}
  }
  async function keepHistory(){
    if(saving||batch)return;
    saving=true;cacheMessage='';
    try{
      if(!years.every(y=>loaded[y]?.Medicaid))await loadYears([year,base,...years.slice().reverse()]);
      if(!years.every(y=>loaded[y]?.Medicaid)){
        cacheMessage='Only complete years can be saved. Retry to check missing years.';return;
      }
      remembered=await rememberMarkets(D,loaded,localStorage);
    }catch{cacheMessage='The browser could not save this copy. Loaded years remain usable in this tab.'}
    finally{saving=false;if(active()==='markets')render()}
  }
  function memoryControls(){
    if(!D.parts)return '';
    const all=years.every(y=>loaded[y]?.Medicaid);
    const desc=remembered?'Saved on this browser · '+new Date(remembered.saved).toISOString().slice(0,10)+' · '+fmt(remembered.size/1000)+' KB · valid for 30 days':
      'Optional · Keep verified counts in this browser for 30 days. Shared links contain filters only.';
    const action=remembered?button('mforget','Clear saved data'):button('mkeep',all?'Keep on this device':'Load & keep 6 years');
    return `<div class="marketMemory">${batch||saving?'':action}<small role="status">${esc(cacheMessage||desc)}</small></div>`;
  }
  let year='2024',base='2023',zip='',direction='to',extent='local',look='share',previousSite='';
  let cachedShapes='';
  const zoomLevels=[['local','Metro'],['region','Region'],['state','New York State']];
  const matrix=(y,k=payer)=>loaded[y]?.[k];
  const prefixList=()=>[...new Set([...Object.keys(anchors),...Object.keys(matrix(year)||{})])].filter(z=>/^\d{3}$/.test(z)).sort();
  const largest=(x,y)=>Object.keys(matrix(y)||{}).filter(z=>z!=='Other'&&matrix(y)[z].sites[x])
    .sort((a,b)=>matrix(y)[b].sites[x]-matrix(y)[a].sites[x])[0];
  const match=(x,y,z,k=payer)=> {
    const area=matrix(y,k)?.[z], n=area?.sites[x];
    const value=usingPayer(D.mix[y]?.[x],k==='All'?-1:D.groups.indexOf(k));
    const site=value>=11?value:null;
    return {n,share:pct(n,area?.total),origin:pct(n,site),site,total:area?.total};
  };
  const payerLabel=()=>payer==='All'?'All payers':payer;
  const nameFor=i=>S[i].name+' · '+i;
  async function request(y,simple=false){
    if(!years.includes(y)||loaded[y]?.Medicaid||loading.has(y)||(simple&&loaded[y]))return;
    loading.add(y);delete problems[y];if(active()==='markets')render();
    try{
      const response=await fetch(marketQuery(y,D.sparcsSources[y],!simple),{credentials:'omit',signal:AbortSignal.timeout(90000)});
      if(!response.ok)throw Error('NYSDOH returned '+response.status);
      const rows=await response.json();
      if(!Array.isArray(rows)||rows.length>=50000)throw Error('Unexpected or truncated data.');
      loaded[y]=simple?{All:originMatrix(rows.map(r=>({...r,zip_code:r.zip_code??r.zip_code_3_digits})),originTotals[y],D.mix[y])}:
        marketLayers(rows,y,D.mix[y],D.groups);
    }catch(e){problems[y]=e.message}
    finally{loading.delete(y);if(active()==='markets'){share();render()}}
  }
  async function loadYears(list,simple=false){
    if(batch)return;
    batch=true;
    try{
      const todo=[...new Set(list)];
      for(let i=0;i<todo.length;i+=2)await Promise.all(todo.slice(i,i+2).map(y=>request(y,simple)));
    }finally{batch=false;if(active()==='markets')render()}
  }
  function mapView(x, ranks,mode='flows'){
    const preview=mode==='preview',areas=mode==='areas';
    const origin=areas||(!preview&&direction==='from');
    const changeMode=areas||(!preview&&look==='change');
    const center=origin?S[x].point:anchors[zip];
    const project=([lat,lon])=>[(lon+79.92)*80,(45.31-lat)*108];
    const [cx,cy]=center?project(center):[340,266];
    const w=extent==='state'||!center?678:(extent==='region'?185:42)/zoom;
    const h=w*.82, unit=w/670;
    const lx=w===678?0:cx-w/2,ty=w===678?0:cy-h/2;
    if(!cachedShapes)cachedShapes=Object.values(D.counties).map(c=>{
      const g=c.shape, rings=g.type==='Polygon'?g.coordinates:g.coordinates.flat();
      const path=rings.map(r=>'M'+r.map(([lon,lat])=>project([lat,lon]).map(a=>a.toFixed(3)).join(',')).join('L')+'Z').join('');
      return `<path d="${path}" fill-rule="evenodd" vector-effect="non-scaling-stroke"><title>${esc(c.name)}</title></path>`;
    }).join('');
    const activeRows=ranks.filter(r=>r.point);
    const inFrame=r=>{const [a,b]=project(r.point);return a>=lx&&a<lx+w&&b>=ty&&b<ty+h};
    const visible=activeRows.filter(inFrame);
    let curves='',points='',labels='',leader='',highlight='';
    const obstacles=[{x:(cx-lx)/unit,y:(cy-ty)/unit,width:23,height:23}],callouts=[];
    for(const r of visible.slice().reverse()){
      const [px,py]=project(r.point),selected=r.key===(origin?zip:x);
      const gap=Math.hypot(px-cx,py-cy);
      const delta=r.delta, shade=changeMode?
        (!available(delta)?'#829399':delta>0?'#007665':delta<0?'#bc4f32':'#667789'):
        selected?'#de632f':'#006c79';
      const size=unit*(4+Math.min(16,Math.sqrt(r.value||0)*(preview?6:1.8)));
      const tip=esc(r.name+(origin?'':' · PFI '+r.key)+(available(r.n)?' · '+fmt(r.n)+' discharges · '+percent(r.value)+(preview?' statewide':'')+(available(delta)?' · '+pp(delta):''):''));
      if(!preview&&center&&gap>unit*6&&available(r.value)){
        const midx=(cx+px)/2+(cy-py)*.14,midy=(cy+py)/2+(px-cx)*.14;
        curves+=`<path d="M${origin?px:cx} ${origin?py:cy} Q${midx} ${midy} ${origin?cx:px} ${origin?cy:py}" fill="none" stroke="${shade}" stroke-width="${unit*(1+Math.min(6,Math.sqrt(r.value)))}" opacity=".58"><title>${tip}</title></path>`;
      }
      const act=origin?'mzip:':'mdest:';
      const dot=`<g data-do="${act}${r.key}" tabindex="0" role="button" aria-label="${tip}"><title>${tip}</title><circle cx="${px}" cy="${py}" r="${size+unit*5}" fill="transparent"/><circle cx="${px}" cy="${py}" r="${size}" stroke="${selected?'#123247':'#fff'}" stroke-width="${unit*1.8}" fill="${shade}"/></g>`;
      if(selected)highlight=dot;else points+=dot;
      const mx=(px-lx)/unit,my=(py-ty)/unit;
      obstacles.push({x:mx,y:my,width:size*2/unit,height:size*2/unit});
      if(selected||(available(r.n)&&visible.indexOf(r)<3))callouts.push({r,mx,my,selected,shade});
    }
    for(const {r,mx,my,selected,shade} of callouts.reverse().sort((a,b)=>Number(b.selected)-Number(a.selected))){
      const label=origin?'ZIP '+r.key:r.name.split(' ')[0].slice(0,15);
      const sub=(origin?'':'PFI '+r.key)+(available(r.value)?(origin?'':'  ·  ')+(preview?fmt(r.n):changeMode&&available(r.delta)?pp(r.delta):percent(r.value)):'');
      const box=marketBox(mx,my,Math.max(92,11*label.length+18,9*sub.length+20),sub?49:30,obstacles);
      if(!box)continue;
      obstacles.push(box);
      const {x:a,y:b,width:ww,height:hh}=box;
      leader+=`<path d="M${mx} ${my}L${a} ${b}" fill="none" stroke="#fff" stroke-width="4"/><path d="M${mx} ${my}L${a} ${b}" fill="none" stroke="#173950" stroke-width="1.4"/>`;
      labels+=`<g transform="translate(${a} ${b})"><rect x="${-ww/2}" y="${-hh/2}" width="${ww}" height="${hh}" rx="8" stroke="${selected?'#123247':shade}" stroke-width="${selected?2.5:1.2}" fill="#ffffff" fill-opacity=".97"/><text y="${sub?-3:5}" text-anchor="middle">${esc(label)}</text>${sub?`<text y="16" text-anchor="middle" style="font-size:14px">${esc(sub)}</text>`:''}</g>`;
    }
    const grid=`translate(${lx} ${ty}) scale(${unit})`;
    curves+=`<g transform="${grid}" pointer-events="none">${leader}</g>`;
    points+=highlight;
    labels=`<g transform="${grid}">${labels}</g>`;
    return `<svg class="flowMap" xmlns="http://www.w3.org/2000/svg" viewBox="${lx} ${ty} ${w} ${h}" aria-label="Patient flows for ${year}"><title>NY inpatient flows · ${year} · ${origin?esc(S[x].name):zip}</title><g class="counties">${cachedShapes}</g>${curves}${points}${center?`<path d="M${cx} ${cy-10*unit}l${9*unit} ${10*unit} -${9*unit} ${10*unit} -${9*unit} -${10*unit}Z" fill="#142e46" stroke="white" stroke-width="${2*unit}" pointer-events="none"/>`:''}<g class="maplabels" pointer-events="none">${labels}</g></svg>`+
      `<div class="flowKey">◆ ${origin?'Focus hospital':'ZIP prefix marker'} &nbsp; ● ${origin?'Origin':'Hospital'} · larger circles indicate greater share</div>`+
      note((preview?'Larger circles indicate more discharges at each site, from all origins. The diamond marks the selected ZIP area. ':changeMode?'Teal indicates a gain, rust a decline and gray no comparable change. ':'')+visible.length+' of '+ranks.length+' in frame · '+(ranks.length-activeRows.length)+' without coordinates. ZIP points are approximate.'+(preview?'':' Lines connect sites and origins.'));
  }
  const pp=v=>available(v)?marketPoints(v)+' pp':'—';
  const pickPayer=()=>select('mPayer','Primary payer',[['All','All payers'],...marketGroups],payer);
  const pickYear=()=>select('mYear','Year',years.slice().reverse(),year);
  const pickBase=()=>select('mBase','Compare with',years.filter(y=>y!==year).reverse(),base);
  function displayName(i){
    return esc(S[i].name)+' <span class="pfi">PFI '+i+'</span>';
  }
  function results(x,z,origin=false){
    const entries=origin?prefixList():ids;
    return entries.map(key=>{
      const p=origin?x:key,q=origin?key:z;
      const a=match(p,year,q),b=match(p,base,q),m=origin?'origin':'share';
      return {key,name:origin?'ZIP '+key:S[key].name,point:origin?anchors[key]:S[key].point,
        n:a.n,value:a[m],prior:b[m],shift:marketShift(b,a),delta:available(a[m])&&available(b[m])?a[m]-b[m]:null};
    }).filter(r=>available(r.n)&&available(r.value)).sort((a,b)=>b.n-a.n||a.key.localeCompare(b.key));
  }
  function serviceRows(x){
    return results(x,zip,true).map(r=>{
      const now=match(x,year,r.key),then=match(x,base,r.key);
      return {...r,start:then.n,value:now.share,delta:r.shift?.pp??null};
    }).sort((a,b)=>Number(!!b.shift)-Number(!!a.shift)||
      Math.abs(b.shift?.change||0)-Math.abs(a.shift?.change||0)||b.n-a.n);
  }
  function serviceArea(x,tools){
    const rows=serviceRows(x),paired=rows.filter(r=>r.shift),top=paired[0];
    const now=match(x,year,zip).site,then=match(x,base,zip).site;
    const coverage=paired.length?pct(paired.reduce((n,r)=>n+r.n,0),now):null;
    const change=available(now)&&available(then)?sign(now-then):'—';
    const summary=`<div class="marketKpi">${tile('All site stays',fmt(now),payerLabel()+' · '+year)}${tile('Site change',change,base+' → '+year)}
      ${tile('Matched coverage',percent(coverage),paired.length+' paired ZIP prefixes · '+year)}
      ${tile('Largest change',top?'ZIP '+top.key:'—',top?sign(top.shift.change)+' stays':'No paired areas')}</div>`;
    const hint=matrix(base)?'Ranked by absolute change in stays. Coverage is the share of this year’s site stays with a reportable origin in both years.':'Load '+base+' to compare areas.';
    const trends=rows.map(r=>originSpark(years.map(y=>[y,match(x,y,r.key).n])));
    const spark=trends.some(Boolean);
    const detail=table(['ZIP',base,year,'Δ stays','Area share','Δ pp'],rows.map((r,i)=>[
      button('mzip:'+r.key,r.key,r.key===zip?'primary':'')+trends[i],fmt(r.start),fmt(r.n),
      r.shift?`<b class="${r.shift.change>0?'areaUp':r.shift.change<0?'areaDown':''}">${sign(r.shift.change)}</b>`:'—',
      percent(r.value),pp(r.delta)
    ]),'No reportable origins for this hospital and payer in '+year+'.');
    return summary+`<div class="marketFlows servicePanel"><section>
      <div class="row"><h2>Local market share</h2>${tools}</div>
      ${controls(select('mExtent','Map extent',zoomLevels,extent))}
      ${mapView(x,rows,'areas')}</section><section>
      <div class="eyebrow">${displayName(x)}</div><h2>Which areas drove the change?</h2>
      ${note(hint)}${detail}
      ${spark?note('Trends show stays from 2019 to 2024, scaled separately from zero to each area’s peak. Gaps indicate unavailable years.') : ''}
      ${note('Select a ZIP to see the calculation below. Each share uses all stays from that area for the selected payer in '+year+'. Only reportable origins are shown, so changes may not sum to the site total.')}
      ${button('mflow','Explore destinations from '+zip)}</section></div>`+readout(x);
  }
  function activePeer(x,ranks){
    return peer&&peer!==x&&ids.includes(peer)?peer:ranks.find(r=>r.key!==x)?.key;
  }
  function shiftText(change){
    if(!change)return '';
    const stays=change.change===0?'Stays held steady':'Stays '+(change.change>0?'rose by ':'fell by ')+fmt(Math.abs(change.change));
    const pts=Math.abs(change.pp);
    const part=pts===0?'held steady':(change.pp>0?'rose by ':'fell by ')+(pts<.005?'less than 0.01':fmt(pts,2))+' percentage points';
    return stays+'. Market share '+part+'.';
  }
  function readout(x){
    const a=match(x,base,zip),b=match(x,year,zip),s=marketShift(a,b);
    if(!s)return note('A reportable count in both years is required to explain the change.');
    const partial=S[x].opened&&S[x].opened>[year,base].sort()[0]+'-01-01';
    const unit=(t,v,k)=>`<div><small>${t}</small><b>${v}</b><span>${k}</span></div>`;
    return `<section class="effect"><div><div class="eyebrow">${payerLabel()} · ZIP ${zip} · ${base} → ${year}</div>
      <h2>${shiftText(s)}</h2><p>${displayName(x)} recorded <b>${fmt(b.n)}</b> stays. At its ${base} share of ${percent(a.share)}, the same area volume would have produced about <b>${fmt(s.expected)}</b>.</p></div>
      <div class="equation">${unit('Area volume',sign(s.demand),'at prior share')}<i>+</i>${unit('Share effect',sign(s.share),'at final volume')}<i>=</i>${unit('Net stays',sign(s.change),base+' to '+year)}</div></section>`+
      (partial?info('Check the baseline. This facility identifier has an opening date after the start of the earlier year. Partial reporting may affect the comparison.'):'');
  }
  function providerTable(x,ranks,origin){
    const z=match(x,year,zip),total=origin?z.site:z.total;
    const used=sum(ranks.map(r=>r.n));
    const sorted=sort==='size'?ranks:ranks.slice().sort((a,b)=>{
      if(!available(a.delta)||!available(b.delta))return Number(available(b.delta))-Number(available(a.delta));
      return (sort==='gain'?1:-1)*(b.delta-a.delta);
    });
    const label=origin?'Origin':'Hospital';
    const widest=Math.max(1,...ranks.map(r=>r.value));
    const rows=sorted.map(r=>{
      const selected=r.key===(origin?zip:x);
      const tag=origin?'ZIP '+r.key:displayName(r.key);
      return `<tr class="${selected?'selected':''}"><td><button data-do="${origin?'mzip':'mdest'}:${r.key}" ${selected?'aria-pressed="true"':''}><span>${tag}</span></button>
        <div class="miniRail"><i style="width:${100*r.value/widest}%"></i></div></td><td>${fmt(r.n)}</td><td>${percent(r.value)}</td><td>${available(r.delta)?pointDiff(r.delta):'—'}</td></tr>`;
    }).join('');
    return `<div class="row"><h2>${origin?'Where stays began':'Destinations'}</h2>${select('mSort','Rank by',[['size','Most stays'],['gain','Share gains'],['loss','Share losses']],sort)}</div>`+
      note((origin?'Share of hospital stays':'Share of area stays')+' · Change in percentage points from '+base+'. Select a row to refocus the map.')+
      (rows?`<div class="scroll marketRows" tabindex="0" role="region" aria-label="Market rankings"><table><thead><tr><th>${label}</th><th>Stays</th><th>Share</th><th>Δ pp</th></tr></thead><tbody>${rows}</tbody></table></div>`:note('No eligible flows.'))+
      note(ranks.length+' listed · '+fmt(used)+' of '+fmt(total)+' stays ('+percent(pct(used,total))+'). Totals include suppressed and unlisted records.');
  }
  function movementView(x,ranks){
    const pairs=ranks.filter(r=>r.shift),a=match(x,base,zip),b=match(x,year,zip);
    const changesList=pairs.slice().sort((a,b)=>b.delta-a.delta);
    const maximum=Math.max(.001,...pairs.map(r=>Math.abs(r.delta)));
    const movers=(good)=>{
      const rows=(good?changesList:changesList.slice().reverse()).filter(r=>good?r.delta>0:r.delta<0).slice(0,5);
      return panel(good?'Largest share gains':'Largest share declines',rows.length?`<div class="moveList">${rows.map(r=>
        `<button data-do="mdest:${r.key}"><span>${displayName(r.key)}</span><b class="${good?'up':'down'}">${pp(r.delta)}</b><i style="width:${100*Math.abs(r.delta)/maximum}%"></i></button>`).join('')}</div>`:note('None in these matched records.'));
    };
    if(!matrix(base))return info('Load the comparison year to rank share changes for ZIP '+zip+'.');
    const scoped=pairs.filter(r=>S[r.key].opened>[year,base].sort()[0]+'-01-01');
    return readout(x)+both(movers(true),movers(false))+
      panel('Discharge change by hospital',note(pairs.length+' matched hospitals in ZIP '+zip+' · '+payerLabel()+'. Area stays changed from '+fmt(a.total)+' to '+fmt(b.total)+'. '+(ranks.length-pairs.length)+' current destinations lack a comparable starting value. '+scoped.length+' matched facilities have a possible partial baseline.')+
      table(['Hospital',base+' share',year+' share','Δ pp','Area volume','Share effect','Net stays','Compare'],changesList.map(r=>[
        button('mdest:'+r.key,nameFor(r.key),r.key===x?'primary':'')+(scoped.includes(r)?'<small>Check baseline</small>':''),
        percent(r.prior),percent(r.value),pointDiff(r.delta),diff(r.shift.demand),diff(r.shift.share),diff(r.shift.change),
        r.key===x?'Focus':button('mversus:'+r.key,'Compare')]))+
      note('The area volume effect applies each initial share to the change in local stays. The share effect is the remaining change. These describe arithmetic contributions. They cannot identify transfers between hospitals.'));
  }
  function lines(x,other,interactive=true){
    const series=[x,other].filter(Boolean).map(k=>years.map(y=>match(k,y,zip).share));
    const hi=Math.max(1,Math.ceil(Math.max(...series.flat().filter(available))*1.12));
    const X=i=>57+94*i,Y=n=>186-159*n/hi,colors=['#00786d','#6650ae'];
    let plot='';
    for(const tick of [0,hi/2,hi]){
      plot+=`<path d="M57 ${Y(tick)}H527" stroke="#d5e1e4"/><text x="49" y="${Y(tick)+4}" text-anchor="end">${tick}%</text>`;
    }
    years.forEach((y,i)=>{
      if(y===year||y===base)plot+=`<path d="M${X(i)} 17V188" stroke="#96afb9" stroke-dasharray="3 4"/>`;
      plot+=`<text x="${X(i)}" y="211" text-anchor="middle">${y}</text>`;
    });
    series.forEach((values,k)=>{
      for(let i=0;i<values.length;i++){
        const v=values[i];
        if(!available(v))continue;
        const label='PFI '+[x,other][k]+' · '+years[i]+' · '+percent(v);
        if(available(values[i-1]))plot+=`<path d="M${X(i-1)} ${Y(values[i-1])}L${X(i)} ${Y(v)}" stroke="${colors[k]}" stroke-width="3" ${k?'stroke-dasharray="7 4"':''}/>`;
        plot+=`<g ${interactive?`role="button" tabindex="0" aria-label="${label}" data-do="mtime:${years[i]}"`:''}><title>${label}</title>
          <circle cx="${X(i)}" cy="${Y(v)}" r="11" fill="transparent"/><circle cx="${X(i)}" cy="${Y(v)}" r="${year===years[i]?6:4.5}" fill="${colors[k]}" stroke="white" stroke-width="1.5"/></g>`;
      }
    });
    return `<svg class="marketPlot" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 564 228" role="group" aria-label="Hospital share of ZIP ${zip} discharges">${plot}</svg>`;
  }
  function versus(x,ranks){
    const other=activePeer(x,ranks);
    const options=ids.filter(k=>k!==x).sort((a,b)=>S[a].name.localeCompare(S[b].name)).map(i=>[i,nameFor(i)]);
    const a=match(x,year,zip),b=other?match(other,year,zip):{};
    const picker=controls(select('mPeer','Compare with hospital',options,other||options[0]?.[0]),...(other?[button('mswap','Swap hospitals')]:[]));
    if(!other)return picker+note('Choose a comparison hospital with a reportable count.');
    const gap=(a,b)=>available(a)&&available(b)?pp(a-b):'—';
    const legend=(i,k)=>`<div class="series${k}"><i></i><span>${displayName(i)}</span><b>${percent(match(i,year,zip).share)}</b></div>`;
    const common=prefixList().map(z=>[z,match(x,year,z),match(other,year,z)])
      .filter(([,u,v])=>available(u.n)&&available(v.n)).sort((a,b)=>b[1].n+b[2].n-a[1].n-a[2].n);
    return picker+both(
      panel('Market share · ZIP '+zip,`<div class="seriesKey">${legend(x,0)}${legend(other,1)}</div>`+lines(x,other)+
        note('Select a point to change the year. Gaps indicate missing, withheld or unloaded observations.')),
      panel(year+' difference · '+gap(a.share,b.share),note('First hospital minus second, in percentage points. Both use the same ZIP and payer denominator.')+
        table(['Year','PFI '+x,'PFI '+other,'Difference'],years.map(y=>{
          const u=match(x,y,zip),v=match(other,y,zip);
          return [button('mtime:'+y,y,y===year?'primary':''),percent(u.share),percent(v.share),gap(u.share,v.share)];
        }))+note(fmt(a.total)+' area stays in '+year+'. '+payerLabel()+'.')))+
      panel('Shared service areas',note('Select a ZIP prefix to compare both hospitals in another area. Only prefixes with reportable stays at both sites in '+year+' appear. The gap uses share of all area stays.')+
        table(['ZIP prefix','Area stays',x+' stays',x+' share',other+' stays',other+' share','Gap'],common.map(([z,u,v])=>[
          button('mzip:'+z,z,z===zip?'primary':''),fmt(u.total),fmt(u.n),percent(u.share),fmt(v.n),percent(v.share),gap(u.share,v.share)])))+
      readout(x);
  }
  function comparePayers(x){
    if(!loaded[year]?.Medicaid)return '';
    const rows=['All',...marketGroups].map(group=>{
      const a=match(x,base,zip,group),b=match(x,year,zip,group),s=marketShift(a,b);
      return [button('mpayer:'+group,group==='All'?'All payers':group,group===payer?'primary':''),fmt(b.total),fmt(b.n),percent(b.share),percent(b.origin),
        s?pointDiff(s.pp):'—',s?diff(s.change):'—'];
    });
    return panel('Payer breakdown · ZIP '+zip, note(displayName(x)+' · '+year+'. Choose a row to change the entire analysis. Changes compare '+year+' with '+base+'.')+
      table(['Primary payer','Area stays','At this site','Area share','Of site stays','Δ pp','Δ stays'],rows)+
      note('Both shares use the payer in that row. All payers includes additional categories, including unspecified managed care. Dashes can reflect a missing or withheld hospital total. No estimate is shown for those cells.'));
  }
  function paper(x,ranks){
    const other=activePeer(x,ranks);
    const a=match(x,base,zip),b=match(x,year,zip),shift=marketShift(a,b);
    const period=y=>'<a href="'+esc(D.sparcsSources[y])+'">'+y+'</a>';
    const legend=(i,k)=>`<div class="series${k}"><i></i><span>${displayName(i)}</span><b>${percent(match(i,year,zip).share)}</b></div>`;
    const row=(k)=>{
      const u=match(x,base,zip,k),v=match(x,year,zip,k),change=marketShift(u,v);
      return [k==='All'?'All payers':k,fmt(u.n),fmt(v.n),change?sign(change.change):'—',percent(u.share),percent(v.share),pp(change?.pp)];
    };
    const top=ranks.slice(0,4);
    if(!top.some(r=>r.key===x)&&ranks.some(r=>r.key===x))top.push(ranks.find(r=>r.key===x));
    const baseline=S[x].opened>[year,base].sort()[0]+'-01-01';
    const shareURL='https://kejjeh.github.io/census-explorer/atlas.html#markets/'+x+'?'+new URLSearchParams({...params(),view:'brief',...(other?{peer:other}:{})});
    const selected=years.filter(y=>matrix(y));
    return `<article class="marketPaper">
      <div class="paperBrand"><b>Inside New York Hospitals</b><span>Market brief &nbsp; / &nbsp; ${base} → ${year}</span></div>
      <h2>${esc(S[x].name)}</h2>
      <div class="eyebrow">PFI ${x} · ZIP ${zip} · ${payerLabel()} · Inpatient discharges</div>
      <div class="paperLead"><h3>${shift?shiftText(shift):'A matched comparison is unavailable for this selection.'}</h3>
        <p>${shift?`Of ${fmt(b.total)} area stays in ${year}, ${fmt(b.n)} went to this hospital. Holding its ${base} share constant gives about ${fmt(shift.expected)} stays. Area volume accounts for ${sign(shift.demand)} stays and the change in share accounts for ${sign(shift.share)}.`:'Two reportable years are needed to estimate the effect of area volume and share.'}
        ${baseline?' Check the starting period for a new facility identifier or partial year.':''}</p></div>
      <div class="paperPair"><div><h3>Share of ZIP ${zip} stays</h3>
        <div class="seriesKey">${legend(x,0)}${other?legend(other,1):''}</div>${lines(x,other,false)}</div>
        <div><h3>Leading destinations · ${year}</h3>${table(['Hospital','Stays','Share'],top.map(r=>[displayName(r.key),fmt(r.n),percent(r.value)]))}
          <p>${ranks.length} reportable destinations in the directory. The focus hospital is included below the top four when available.</p></div></div>
      <h3>Hospital stays from ZIP ${zip} by primary payer</h3>
      ${table(['Payer',base+' stays',year+' stays','Change',base+' share',year+' share','Δ share'],['All',...marketGroups].map(row))}
      <div class="paperNotes"><p>Each share uses all ZIP ${zip} discharges for its payer and year, including unlisted hospitals. The selected payer totals were ${fmt(a.total)} in ${base} and ${fmt(b.total)} in ${year}. Changes in share use unrounded fractions and are shown in percentage points (pp).</p>
      <p>Dashes and chart gaps indicate missing, unloaded or withheld cells. Other payers are included in the overall total. Commercial combines Blue Cross/Blue Shield and Private Health Insurance. Stays can include repeat visits. The breakdown is descriptive and cannot establish that patients switched hospitals.</p>
      <p>NYSDOH SPARCS · ${selected.map(period).join(' · ')} &nbsp; / &nbsp; <a href="${esc(shareURL)}">Open this analysis</a></p></div>
    </article>`;
  }
  function saveBrief(){
    const title=esc(S[focus()].name)+' · ZIP '+zip+' · '+payerLabel()+' · '+year;
    const html='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+title+'</title><style>'+document.querySelector('style').textContent+'</style><main>'+paper(focus(),results(focus(),zip))+'</main></html>';
    download('Market-'+focus()+'-'+zip+'-'+payer+'-'+year+'.html',html,'text/html;charset=utf-8');
  }
  function page(){
    const x=focus(),s=S[x],origin=direction==='from',data=matrix(year);
    if(previousSite!==x){if(previousSite)zip='';previousSite=x}
    const choices=prefixList();
    if(!choices.includes(zip))zip=largest(x,year)||choices.find(z=>s.zip?.startsWith(z))||choices[0];
    const current=match(x,year,zip),old=match(x,base,zip),loadedPair=!!(data&&matrix(base));
    const ranks=results(x,zip),shown=origin?results(x,zip,true):ranks;
    if(data&&!peer&&['dual','brief'].includes(view))peer=activePeer(x,ranks)||'';
    const count=years.filter(y=>matrix(y)).length;
    const status=Object.entries(problems).map(([y,v])=>info(y+' · '+esc(v)+' '+(loaded[y]?'Payer details unavailable.':button('msimple:'+y,'Try all payers only')))).join('');
    const nav=[['flows','Flow map'],['areas','Service area'],['change','Share changes'],['dual','Head to head']];
    const menu=`<div class="marketTabs" role="group" aria-label="Analysis view">${nav.map(([k,t])=>`<button aria-pressed="${view===k}" data-do="mview:${k}">${t}</button>`).join('')}</div>`;
    const yearsBar=`<div class="yearTabs" role="group" aria-label="Discharge year">${years.map(y=>
      `<button data-do="mtime:${y}" aria-pressed="${year===y}" class="${matrix(y)?'ready':''}" aria-label="${y} · ${matrix(y)?'verified':loading.has(y)?'checking':'not loaded'}">${y}</button>`).join('')}</div>`;
    const controlsRow=`<div class="controls marketOptions">${pickSite()}${pickPayer()}${select('mZip','ZIP prefix',choices,zip)}${pickYear()}${pickBase()}</div>`;
    const pending=batch||loading.size>0;
    const actions=pending?`<span class="busy" role="status">Checking ${[...loading].join(' and ')} · ${count} of 6 years ready</span>`:
      (count===6?'<span class="tag">✓ Six years verified</span>':
      ((!loadedPair?button('mpair',!data&&!matrix(base)?'Load '+base+' + '+year:'Load '+(!data?year:base),'primary'):'')+
      button('mall','Load 2019–24',loadedPair?'primary':'')));
    const title=`<div class="row marketTitle"><div><div class="eyebrow">NY SPARCS &nbsp; / &nbsp; 2019–2024</div><h1>Patient markets</h1></div>${menu}</div>`;
    const toolbar=`<div class="marketBar"><div class="actions">${actions}${button('share','Copy link') }${data&&!pending?button('mexport','Export Excel')+(view==='brief'?'':button('mview:brief','Market brief','primary')):''}</div>${yearsBar}</div>`;
    const details=`<details class="marketMethods"><summary>How shares are calculated &amp; checked</summary>
      <p>Each load requests statewide counts by three-digit ZIP prefix, facility and primary payer from NYSDOH. Your selected ZIP and hospital are never sent. A point represents a group of inpatient discharges. One person may have multiple stays.</p>
      <p>Area share divides stays for a ZIP and hospital by all stays for that ZIP. Site share uses all stays at that hospital. Both denominators use the same payer and year. They include unlisted records. Small cells below 11 and additional cells are withheld. A dash means no reportable value.</p>
      <p>Medicaid and Medicare use the corresponding primary payer categories. Commercial combines Blue Cross/Blue Shield and Private Health Insurance. The other categories are included in all payers. Results are checked against archived totals each year before display.</p>
      <p>Location markers use the median coordinates of state-listed facilities in each ZIP prefix. County outlines provide orientation. Curves represent flows, not travel routes. A change in percentage points (pp) describes a difference between shares. It does not establish why an individual chose a hospital.</p>
      <p>Source releases · ${years.map(y=>`<a href="${esc(D.sparcsSources[y])}">${y}</a>`).join(' · ')}</p></details>`;
    const peerPicker=()=>controls(select('mPeer','Comparison hospital',[['','Leading alternative'],...ids.filter(i=>i!==x).sort((a,b)=>S[a].name.localeCompare(S[b].name)).map(i=>[i,nameFor(i)])],peer));
    const intro=title+controlsRow+toolbar+memoryControls()+status;
    if(!data){
      const baseline=usingPayer(D.mix[base]?.[x],payer==='All'?-1:D.groups.indexOf(payer));
      const index=marketGroups.indexOf(payer);
      const statewide=y=>index<0?originTotals[y]:payerTotals[y][index];
      const missing=loaded[year]?'The fallback contains only all-payer totals. Load payer details to continue.':'Load the selected years to calculate shares, compare destinations and trace where stays began.';
      const start=`<section class="marketWelcome"><div class="eyebrow">ZIP ${zip} · ${payerLabel()} · ${year}</div><h2>${view==='brief'?'Build a market brief':view==='areas'?'Which areas drove the change?':view==='dual'?'How do two hospitals compare?':view==='change'?'Who gained share in this area?':'Where did residents receive care?'}</h2>
        <p>${missing}</p><p>Only statewide grouped counts are requested. Each year is checked before it appears.</p>
        ${view==='dual'||view==='brief'?peerPicker():''}
        <div class="startNames">${displayName(x)}</div>
        ${table(['Coverage',base,year],[['All origins at site',fmt(baseline>=11?baseline:null),fmt(current.site)],['New York hospitals',fmt(statewide(base)),fmt(statewide(year))]])}
        ${note('The map shows each hospital’s total activity from all origins. Choose a load option above to trace stays from ZIP '+zip+'.')}
        <h3>Try a comparison</h3><div class="actions"><a href="#markets/1176?zip=104&amp;year=2024&amp;base=2023&amp;payer=Medicaid&amp;view=change">Bronx Medicaid</a>
        <a href="#markets/1176?zip=104&amp;year=2024&amp;base=2019&amp;view=dual&amp;peer=1169">SBH and Montefiore</a></div></section>`;
      const facilities=ids.map(k=>{
        const n=usingPayer(D.mix[year]?.[k],payer==='All'?-1:D.groups.indexOf(payer));
        return {key:k,name:S[k].name,point:S[k].point,n,value:pct(n,statewide(year))};
      }).filter(r=>r.n>=11).sort((a,b)=>b.n-a.n);
      return intro+`<div class="marketStart">${start}${panel('Hospital stays · '+payerLabel()+' · '+year,controls(select('mExtent','Map extent',zoomLevels,extent))+mapView(x,facilities,'preview'))}</div>`+details;
    }
    if(view==='brief')return intro+`<div class="row paperTools">${peerPicker()}<div class="actions">${pending?'':button('msave','Save HTML')+button('print','Print / PDF','primary')}</div></div>`+paper(x,ranks)+details;
    const subt=(key)=>available(current[key])&&available(old[key])?pp(current[key]-old[key])+' vs '+base:'Comparison unavailable';
    const summary=`<div class="marketKpi">${tile('Stays at site',fmt(current.n),zip+' → PFI '+x)}${tile('Area market share',percent(current.share),subt('share'))}${tile('Share of site stays',percent(current.origin),subt('origin'))}${tile('All area stays',fmt(current.total),payerLabel()+' · '+year)}</div>`;
    const history=panel('ZIP '+zip+' → '+esc(s.name),note(payerLabel()+' · Each share uses a different denominator. Compare the hospital’s local share with its reliance on this area.')+
      both(trend('Market share',years.map(y=>[y,match(x,y,zip).share]),percent),
        table(['Year','Stays','Area share','Site share'],years.map(y=>{
          const a=match(x,y,zip);return [`<a href="${esc(D.sparcsSources[y])}">${y}</a>`,fmt(a.n),percent(a.share),percent(a.origin)];
        }))));
    const mode=controls(select('mDirection','View',[['to','Where residents went'],['from','Where patients came from']],direction),
      select('mExtent','Map extent',zoomLevels,extent),...(loadedPair?[select('mLook','Color',[['share','Selected site or ZIP'],['change','Change in share']],look)]:[]));
    const tools=`<div class="actions mapTools">${extent!=='state'?button('mzoom:out','−')+button('mzoom:in','+') : ''}${button('svg','Save map')}</div>`;
    if(view==='areas')return intro+serviceArea(x,tools)+history+details;
    let body;
    if(view==='change')body=movementView(x,ranks);
    else if(view==='dual')body=versus(x,ranks);
    else body=`<div class="marketFlows"><section><div class="row"><h2>${origin?'Origins for '+esc(s.name):'Destinations from '+zip}</h2>${tools}</div>
      ${mode}${mapView(x,shown)}</section><section>${providerTable(x,shown,origin)}</section></div>`+readout(x);
    return intro+(!available(current.n)?note('No reportable count for this hospital, ZIP and payer. Select another row to inspect its share.'):'')+
      summary+body+comparePayers(x)+history+details;
  }
  function set(k,v){
    switch(k){
      case 'mZip':zip=v;break;
      case 'mPayer':payer=v;break;
      case 'mPeer':peer=v;break;
      case 'mSort':sort=v;break;
      case 'mDirection':direction=v;break;
      case 'mExtent':extent=v;zoom=1;break;
      case 'mLook':look=v;break;
      case 'mYear':if(v===base)base=year;year=v;break;
      case 'mBase':base=v;break;
      default:return false;
    }
    return true;
  }
  function selectHospital(v){
    if(!ids.includes(v))return;
    if(v===peer)peer=focus();
    previousSite=v;ui.setFocus(v);
  }
  function exportMarket(){
    const x=focus(),origin=view==='areas'||(view==='flows'&&direction==='from');
    const values=origin?prefixList().map(z=>[x,z]):ids.map(i=>[i,zip]);
    const flows=[['Year','PFI','Hospital','ZIP3','Primary payer','Stays','All area stays','All site stays','Market share (%)','Site share (%)','Source']];
    for(const [i,z] of values)for(const y of years){
      const a=match(i,y,z);
      if(available(a.n))flows.push([y,i,S[i].name,z,payerLabel(),a.n,a.total,a.site,a.share,a.origin,D.sparcsSources[y]]);
    }
    const pairs=(view==='areas'?serviceRows(x):results(x,zip)).filter(r=>r.shift);
    const shifts=[['PFI','Hospital','ZIP3','Primary payer',base+' stays',year+' stays',base+' area',year+' area','Area effect','Share effect','Net change','Share change (pp)'],
      ...pairs.map(r=>{
        const i=view==='areas'?x:r.key,z=view==='areas'?r.key:zip;
        return [i,S[i].name,z,payerLabel(),match(i,base,z).n,r.n,match(i,base,z).total,match(i,year,z).total,r.shift.demand,r.shift.share,r.shift.change,r.shift.pp];
      })];
    const payerSheet=[flows[0]];
    for(const k of ['All',...marketGroups])for(const y of years){
      const a=match(x,y,zip,k);
      if(available(a.n))payerSheet.push([y,x,S[x].name,zip,k==='All'?'All payers':k,a.n,a.total,a.site,a.share,a.origin,D.sparcsSources[y]]);
    }
    const other=view==='dual'?activePeer(x,results(x,zip)):null;
    const documentation=[['Filter','Selection'],['Hospital',nameFor(x)],['ZIP prefix',zip],['Primary payer',payerLabel()],['Earlier selection',base],['Selected year',year],
      ['View',view==='areas'?'Service area':view==='change'?'Share changes':view==='dual'?'Head to head':origin?'Origins':'Destinations'],['Verified years',years.filter(y=>matrix(y)).join(', ')],
      ['Scope','NY SPARCS inpatient stays. Only reportable, loaded flows are included. Missing cells are not zero.'],
      ['Area effect','Change in ZIP stays times the initial hospital share, rounded. Remaining stay change is the share effect.'],
      ['Shares','Area and site denominators use the selected payer and include unlisted stays. Percentage columns use 0–100 units.'],
      ['Commercial','Blue Cross/Blue Shield and Private Health Insurance. Other categories are included in the all-payer total.']];
    const sheets={Selection:documentation,Flows:flows,Changes:shifts,Payers:payerSheet};
    if(other){
      documentation.push(['Compared with',nameFor(other)]);
      const pair=[['Year','ZIP3','Primary payer','Area stays',x+' stays',x+' share (%)',other+' stays',other+' share (%)','Difference (pp)']];
      for(const y of years)for(const z of prefixList()){
        const u=match(x,y,z),v=match(other,y,z);
        if(available(u.n)&&available(v.n))pair.push([y,z,payerLabel(),u.total,u.n,u.share,v.n,v.share,u.share-v.share]);
      }
      sheets.Comparison=pair;
    }
    download('NY-'+zip+'-'+payer+'-'+year+'.xlsx',atlasWorkbook(sheets),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  }
  function act(k,v){
    if(k==='mkeep'){keepHistory();return true}
    if(k==='mforget'){
      try{localStorage.removeItem(marketStorageKey);remembered=null;cacheMessage='Saved copy cleared. Current results remain open until you reload.'}
      catch{cacheMessage='Unable to clear browser storage.'}
      render();return true;
    }
    if(k==='mpair'){loadYears([year,base]);return true}
    if(k==='msimple'){payer='All';loadYears([v],true);return true}
    if(k==='mall'){loadYears([year,base,...years.slice().reverse()]);return true}
    if(k==='msave'){saveBrief();return true}
    if(k==='mzip')zip=v;
    else if(k==='mflow'){direction='to';view='flows'}
    else if(k==='mtime')set('mYear',v);
    else if(k==='mview')view=v;
    else if(k==='mpayer')payer=v;
    else if(k==='mzoom')zoom=Math.min(4,Math.max(.5,zoom*(v==='in'?2:.5)));
    else if(k==='mdest')selectHospital(v);
    else if(k==='mversus'){peer=v;view='dual'}
    else if(k==='mswap'){
      const x=focus(),other=activePeer(x,results(x,zip));
      if(other){selectHospital(other);peer=x}
    }
    else if(k==='mexport'){exportMarket();return true}
    else return false;
    render();share();return true;
  }
  function restore(q){
    recall();
    previousSite=focus();
    zip=/^\d{3}$/.test(q.get('zip'))?q.get('zip'):'';
    year=years.includes(q.get('year'))?q.get('year'):'2024';
    base=years.includes(q.get('base'))?q.get('base'):'2023';
    if(base===year)base=year==='2024'?'2023':'2024';
    direction=q.get('direction')==='from'?'from':'to';
    extent=zoomLevels.some(([k])=>q.get('extent')===k)?q.get('extent'):'local';
    zoom=[.5,1,2,4].includes(+q.get('scale'))?+q.get('scale'):1;
    look=q.get('look')==='change'?'change':'share';
    payer=marketGroups.includes(q.get('payer'))?q.get('payer'):'All';
    view=['dual','change','brief','areas'].includes(q.get('view'))?q.get('view'):'flows';
    sort=['gain','loss'].includes(q.get('sort'))?q.get('sort'):'size';
    peer=ids.includes(q.get('peer'))&&q.get('peer')!==focus()?q.get('peer'):'';
  }
  function params(){
    const other=view==='dual'?activePeer(focus(),results(focus(),zip)):peer;
    return {zip,year,base,direction,extent,look,payer,view,sort,scale:String(zoom),...(other?{peer:other}:{})};
  }
  return {page,set,act,restore,params,selectHospital,brief:()=>view==='brief'};
}
