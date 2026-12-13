'use strict';

// NYSDOH statewide record counts reconciled to each year's archived SPARCS PFI totals.
const originTotals={2019:2339462,2020:2052408,2021:2135260,2022:2103433,2023:2125754,2024:2196737};
function marketQuery(year,source){
  if(!Object.hasOwn(originTotals,year))throw Error('Unreviewed origin year.');
  const key=Number(year)===2024?'zip_code':'zip_code_3_digits';
  return 'https://health.data.ny.gov/resource/'+source.split('/').pop()+'.json?'+new URLSearchParams({
    '$select':key+',permanent_facility_id,count(*) as n',
    '$group':key+',permanent_facility_id','$order':key+',permanent_facility_id','$limit':'50000'
  });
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
function makeMarkets(ui){
  const {D,S,ids,button,controls,select,table,link,tile,stats,info,note,panel,head,pickSite,render,focus,active,share,download,trend,both}=ui;
  const anchors=D.lab.anchors;
  const years=Object.keys(originTotals), loaded={}, loading=new Set(),problems={};
  let batch=false;
  let year='2024',base='2023',zip='',direction='to',extent='local',look='share',previousSite='';
  let cachedShapes='';
  const zoomLevels=[['local','Metro'],['region','Region'],['state','New York State']];
  const prefixList=()=>Object.keys(loaded[year]||anchors).filter(z=>/^\d{3}$/.test(z)).sort();
  const largest=(x,y)=>Object.keys(loaded[y]||{}).filter(z=>z!=='Other'&&loaded[y][z].sites[x])
    .sort((a,b)=>loaded[y][b].sites[x]-loaded[y][a].sites[x])[0];
  const match=(x,y,z)=> {
    const area=loaded[y]?.[z], n=area?.sites[x], site=D.mix[y]?.[x]?.[0];
    return {n,share:pct(n,area?.total),origin:pct(n,site),site,total:area?.total};
  };
  async function request(y){
    if(loaded[y]||loading.has(y))return;
    loading.add(y);delete problems[y];render();
    try{
      const response=await fetch(marketQuery(y,D.sparcsSources[y]),{credentials:'omit',signal:AbortSignal.timeout(90000)});
      if(!response.ok)throw Error('NYSDOH returned '+response.status);
      const rows=await response.json();
      if(!Array.isArray(rows)||rows.length>=50000)throw Error('Unexpected or truncated data.');
      loaded[y]=originMatrix(rows.map(r=>({...r,zip_code:r.zip_code??r.zip_code_3_digits})),originTotals[y],D.mix[y]);
    }catch(e){problems[y]=e.message}
    finally{loading.delete(y);if(active()==='markets'){share();render()}}
  }
  function mapView(x, ranks){
    const origin=direction==='from';
    const center=origin?S[x].point:anchors[zip];
    const project=([lat,lon])=>[(lon+79.92)*80,(45.31-lat)*108];
    const [cx,cy]=center?project(center):[340,266];
    const w=extent==='state'||!center?678:extent==='region'?185:42;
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
      const delta=r.delta, shade=look==='change'?
        (!available(delta)?'#829399':delta>0?'#007665':delta<0?'#bc4f32':'#667789'):
        selected?'#de632f':'#006c79';
      const size=unit*(4+Math.min(16,Math.sqrt(r.value||0)*1.8));
      const tip=esc(r.name+(origin?'':' · PFI '+r.key)+(available(r.n)?' · '+fmt(r.n)+' discharges · '+percent(r.value)+(available(delta)?' · '+sign(delta,n=>fmt(n,2))+' pp':''):''));
      if(center&&gap>unit*6&&available(r.value)){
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
      const sub=(origin?'':'PFI '+r.key)+(available(r.value)?(origin?'':'  ·  ')+percent(r.value):'');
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
      note((look==='change'?'Teal indicates a gain, rust a decline and gray no comparable change. ':'')+visible.length+' of '+ranks.length+' displayed groups in frame. '+(ranks.length-activeRows.length)+' lack coordinates. Choose a wider extent to see more.')+
      note('ZIP markers use the median coordinates of mapped NYSDOH facilities with each prefix. They approximate locations only. County lines are for orientation. Curves show relationships, not travel routes.');
  }
  function page(){
    const x=focus(),s=S[x],origin=direction==='from',matrix=loaded[year];
    if(previousSite!==x){if(previousSite)zip='';previousSite=x}
    const choices=prefixList();
    if(!choices.includes(zip))zip=largest(x,year)||choices.find(z=>s.zip?.startsWith(z))||choices[0];
    const data=match(x,year,zip),metric=origin?'origin':'share',old=match(x,base,zip);
    const ranks=matrix?(origin?choices:ids).map(key=>{
      const a=origin?match(x,year,key):match(key,year,zip),b=origin?match(x,base,key):match(key,base,zip);
      return {key,name:origin?'ZIP '+key:S[key].name,point:origin?anchors[key]:S[key].point,n:a.n,value:a[metric],
        delta:available(a[metric])&&available(b[metric])?a[metric]-b[metric]:null};
    }).filter(r=>available(r.n)&&available(r.value)).sort((a,b)=>b.n-a.n):[];
    const status=Object.entries(problems).map(([y,v])=>info(y+' · '+esc(v)+' The affected shares are unavailable.')).join('');
    const comparison=!!loaded[base]&&!!matrix;
    const options=controls(pickSite(),select('mDirection','View',[['to','Where residents went'],['from','Where patients came from']],direction),
      select('mZip','ZIP prefix',choices,zip),select('mYear','Year',years.slice().reverse(),year),
      select('mBase','Compare with',years.filter(y=>y!==year).reverse(),base));
    const card=(y)=>loaded[y]?`<span class="tag">✓ ${y} reconciled</span>`:loading.has(y)?`<span role="status">Checking ${y}…</span>`:button('myear:'+y,'Load '+y+' origins',y===year?'primary':'');
    const count=Object.keys(loaded).length;
    const progress=batch?`<span role="status">Loading history · ${count} of 6 years verified</span>`:count===6?'<span class="tag">✓ All six years verified</span>':button('mall','Load 2019–24');
    const requestUI=`<div class="actions">${count===6?'':card(year)+card(base)}${progress}${button('share','Copy link')}</div>`+status+
      note('Load requests statewide ZIP-prefix counts by hospital from NYSDOH. Your selections stay in this browser. The Atlas checks each year against statewide and facility totals. Counts below 11 and secondary cells are hidden.');
    const intro=head('Patient markets &nbsp; / &nbsp; 2019–2024','Where New Yorkers receive hospital care','Select an area to see its hospitals, or a hospital to see its patient origins. Shares use inpatient discharges, not individual patients.');
    const diffText=(key)=>available(data[key])&&available(old[key])?sign(data[key]-old[key],v=>fmt(v,2))+' pp since '+base:'Comparison unavailable';
    const mapControls=controls(select('mExtent','Map extent',zoomLevels,extent),...(comparison?[select('mLook','Color',[['share','Selected marker'],['change','Change in share']],look)]:[]),button('svg','Save map'));
    const controlsTable=table([origin?'ZIP prefix':'Destination',year,'Share','Δ pp'],ranks.map(r=>[
      button((origin?'mzip:':'mdest:')+r.key,r.name+(origin?'':' · '+r.key),r.key===(origin?zip:x)?'primary':''),fmt(r.n),percent(r.value),available(r.delta)?diff(r.delta,v=>fmt(v,2)):'—']));
    const rows=years.map(y=>[y,match(x,y,zip)]);
    const detail=matrix?stats(tile('Discharges',fmt(data.n),zip+' → PFI '+x),tile('Area market share',percent(data.share),diffText('share')),
      tile('Share of site stays',percent(data.origin),diffText('origin')),tile('All area stays',fmt(data.total),'Including unlinked destinations'))+
      both(panel(origin?'Origins for '+esc(s.name):'Destinations from ZIP '+zip,mapControls+mapView(x,ranks)),
        panel(origin?'Hospital catchment':'Hospital market share',note((origin?'Share of all '+fmt(data.site)+' site stays.':'Share of all '+fmt(data.total)+' stays from this area.')+' Click a row or marker to change the focus. Changes use '+base+' as the baseline.')+controlsTable+
        note('Rows omit unmatched sites and suppressed counts. '+(origin?'Unknown and out-of-state ZIP categories are omitted. ':'')+'Shares may sum to less than 100%.')),'grid')+
      panel('ZIP '+zip+' → '+esc(s.name),note('The two shares use different denominators. Compare historical use of a hospital across years, without inferring movements by individual patients.')+
        both(trend('Market share',rows.map(([y,a])=>[y,a.share]),percent),
          table(['Year','Stays','Market share','Site share'],rows.map(([y,a])=>[`<a href="${esc(D.sparcsSources[y])}">${y}</a>`,fmt(a.n),percent(a.share),percent(a.origin)])))+
        button('mexport','Export flow table')) :
      panel('Explore the flow map',note('Load '+year+' origins above to draw patient flows. Until then, the map shows hospital locations near the selected ZIP prefix, with no patient shares.')+
        controls(select('mExtent','Map extent',zoomLevels,extent))+
        mapView(x,origin?choices.map(k=>({key:k,name:'ZIP '+k,point:anchors[k]})):ids.map(k=>({key:k,name:S[k].name,point:S[k].point}))));
    return intro+options+requestUI+(matrix&&!available(data.n)?note('No reportable count for this hospital and prefix. Select a listed result to view its shares.'):'')+detail;
  }
  function set(k,v){
    switch(k){
      case 'mZip':zip=v;break;
      case 'mDirection':direction=v;break;
      case 'mExtent':extent=v;break;
      case 'mLook':look=v;break;
      case 'mYear':if(v===base)base=year;year=v;break;
      case 'mBase':base=v;break;
      default:return false;
    }
    return true;
  }
  function act(k,v){
    if(k==='myear'){request(v);return true}
    if(k==='mall'){
      if(!batch)(async()=>{
        batch=true;
        try{for(const y of [...new Set([year,base,...years.slice().reverse()])])await request(y)}
        finally{batch=false;if(active()==='markets')render()}
      })();
      return true;
    }
    if(k==='mzip')zip=v;
    else if(k==='mdest'){previousSite=v;ui.setFocus(v)}
    else if(k==='mexport'){
      const x=focus(), values=direction==='from'?prefixList().map(z=>[x,z]):ids.map(i=>[i,zip]);
      const flows=[['Year','PFI','Hospital','ZIP3','Stays','All area stays','All site stays','Market share (%)','Site share (%)','Source']];
      for(const [i,z] of values)for(const y of years){
        const a=match(i,y,z);
        if(available(a.n))flows.push([y,i,S[i].name,z,a.n,a.total,a.site,a.share,a.origin,D.sparcsSources[y]]);
      }
      download('NY-patient-markets.xlsx',atlasWorkbook({Flows:flows}),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');return true;
    }else return false;
    share();render();return true;
  }
  function restore(q){
    previousSite=focus();
    zip=/^\d{3}$/.test(q.get('zip'))?q.get('zip'):'';
    if(years.includes(q.get('year')))year=q.get('year');
    if(years.includes(q.get('base')))base=q.get('base');
    if(base===year)base=year==='2024'?'2023':'2024';
    direction=q.get('direction')==='from'?'from':'to';
    extent=zoomLevels.some(([k])=>q.get('extent')===k)?q.get('extent'):'local';
    look=q.get('look')==='change'?'change':'share';
  }
  return {page,set,act,restore,params:()=>({zip,year,base,direction,extent,look})};
}
