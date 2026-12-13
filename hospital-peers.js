'use strict';
const $ = id => document.getElementById(id);
const textOf = value => String(value ?? '').trim();
function numeric(value) {
  const s = textOf(value).replace(/^\$/, '').replace(/,/g, '');
  return /^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(s) && Number.isFinite(Number(s)) ? Number(s) : null;
}
function median(values) {
  if (!values.length) return null;
  const s = values.slice().sort((a,b) => a-b), k = Math.floor(s.length/2);
  return s.length%2 ? s[k] : (s[k-1]+s[k])/2;
}
const measureKey = r => JSON.stringify([r[2],r[9],r[10]]);
const measureLabel = r => [r[2],r[9],r[10] && (/^v/i.test(r[10])?r[10]:'v'+r[10])].filter(Boolean).join(' · ');
function peerSlice(rows,key,county,owner) {
  const cohort = rows.filter(r => measureKey(r)===key);
  const counts = new Map();
  for (const r of cohort) counts.set(r[0],(counts.get(r[0])||0)+1);
  const filtered = cohort.filter(r => (!county || r[11]===county) && (!owner || r[12]===owner));
  const usable = r => Boolean(r[0]) && counts.get(r[0])===1 && numeric(r[3])!==null && r[13]!=='Disputed filing';
  return {filtered,usable,counts,median:median(filtered.filter(usable).map(r=>numeric(r[3])))};
}
function benchmarkFor(slice,picked,shortlist) {
  const rows=slice.filtered.filter(r=>slice.usable(r) && (!shortlist || picked.has(r[0])));
  return {count:rows.length,value:median(rows.map(r=>numeric(r[3])))};
}
const compareText=new Intl.Collator('en',{numeric:true}).compare;
function cmp(a,b,desc) {
  const na=numeric(a),nb=numeric(b);
  const empty=v=>!textOf(v) || /^(not available|unavailable|n\/a)$/i.test(textOf(v));
  if(empty(a)!==empty(b)) return empty(a)?1:-1;
  const v=na!==null && nb!==null ? na-nb : compareText(textOf(a),textOf(b));
  return desc?-v:v;
}
function csvCell(x) {
  let s=textOf(x);
  if (/^[\s]*[=+@-]/.test(s) && numeric(s)===null) s="'"+s;
  return '"'+s.replace(/"/g,'""')+'"';
}
function matches(row,query,field,exact) {
  const q=query.trim().toLowerCase();
  if(!q) return true;
  return (field===''?row:field==='affiliation'?row.slice(0,2):[row[Number(field)]]).some(x=>exact?textOf(x).toLowerCase()===q:textOf(x).toLowerCase().includes(q));
}
function options(node,entries,fallback) {
  const prev=node.value;
  node.replaceChildren(...entries.map(([value,label])=>new Option(label,value)));
  if(entries.some(e=>e[0]===prev)) node.value=prev;
  else if(fallback!==undefined && entries.some(e=>e[0]===fallback)) node.value=fallback;
}
function node(tag,text) { const el=document.createElement(tag); el.textContent=text; return el; }
async function loadJson(file,sha) {
  const response=await fetch('data/hospitals/peers/'+file);
  if(!response.ok) throw Error('The requested data file could not be opened.');
  const bytes=await response.arrayBuffer();
  if(sha) {
    const hex=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
    if(hex!==sha) throw Error('Data verification failed. Reload the published snapshot.');
  }
  const obj=JSON.parse(new TextDecoder().decode(bytes));
  if(obj.dicts && Array.isArray(obj.rows)) {
    for(const [key,values] of Object.entries(obj.dicts)) for(const row of obj.rows) row[key]=values[row[key]];
    return obj.rows;
  }
  return obj;
}
async function init() {
  const manifest=await loadJson('index.json',document.querySelector('meta[name="catalog-digest"]').content);
  const catalog=manifest.datasets,V=HospitalVisuals;
  let drawMap=null,geoError='',chartFacets=[],geoPending=false;
  async function ensureMap(){
    if(drawMap||geoPending||geoError)return;
    geoPending=true;
    try{const geo=await loadJson(manifest.locations.file,manifest.locations.sha256);drawMap=V.makeMap(geo);}
    catch(e){geoError=e.message;}
    geoPending=false;if(ready)draw();
  }
  const params=new URLSearchParams(location.search), picked=new Set();
  let restrictions=[];
  let openMapOnLoad=location.hash==='#mapCard';
  let data=[],measureList=[],meta=null,result=[],page=0,sort=1,desc=false,request=0,ready=false,slice=null;
  const peer=()=>meta.kind==='peer';
  const initial=catalog[params.get('dataset')]?params.get('dataset'):'safety';
  const tabs=new Map();
  function selectCategory(label,first){
    for(const [name,button] of tabs)button.setAttribute('aria-pressed',String(name===label));
    const keys=V.groups[label].filter(k=>catalog[k]);
    $('dataset').replaceChildren();options($('dataset'),keys.map(k=>[k,catalog[k].title]),first||keys[0]);
  }
  for(const label of Object.keys(V.groups)){
    const b=node('button',label);tabs.set(label,b);$('categories').append(b);
    b.onclick=()=>{selectCategory(label);setDataset();};
  }
  selectCategory(Object.keys(V.groups).find(label=>V.groups[label].includes(initial)),initial);
  let payerEntities=new Map(),payerView='',payerPreference={};
  function configurePayer(){
    const k=$('dataset').value,audited=k==='payer',visible=audited||k==='sparcs';
    $('payerOverview').hidden=!visible;
    if(!visible)return;
    payerView=k;payerEntities=new Map();
    for(const r of data){
      if(!r[0]||!r[1])continue;
      if(!payerEntities.has(r[0]))payerEntities.set(r[0],[]);
      payerEntities.get(r[0]).push(r);
    }
    const choices=[...payerEntities].map(([id,rows])=>[id,rows[0][1]+' · '+id]).sort((a,b)=>compareText(a[1],b[1]));
    const requested=payerPreference[k]??(params.get('dataset')===k?params.get(audited?'id':'pfi'):null);
    $('payerEntity').replaceChildren();options($('payerEntity'),[['','Choose a hospital'],...choices]);
    $('payerEntity').value=requested?(payerEntities.has(requested)?requested:''):(params.has('choose')?'':choices[0]?.[0]||'');
    if(payerPreference[k]===undefined&&$('payerEntity').value)payerPreference[k]=$('payerEntity').value;
    $('payerTitle').textContent=audited?'Audited payer mix by service':'Hospital payer mix';
    $('payerEntityLabel').textContent=audited?'Reporting hospital or filer':'Hospital facility';
    $('payerBasisField').hidden=!audited;
    $('payerScope').textContent=audited?'ICR Exhibit 32 counts days or discharges for a single service. A reporting certificate may cover several campuses.':'SPARCS counts each inpatient discharge at this facility once, under its published primary payer. The breakdown includes every payer, including any hidden by the detail filters below.';
    const link=$('payerSwitch'),other=audited?'sparcs':'payer',query=new URLSearchParams({dataset:other,choose:"1"});
    if(catalog[other]?.periods[$('period').value])query.set('period',$('period').value);
    link.href='?'+query;link.textContent=audited?'Choose a facility for all inpatient discharges':'Choose a filer for audited service breakdowns';
    setPayerBasis();
  }
  function setPayerBasis(){
    const rows=payerEntities.get($('payerEntity').value)||[];
    const bases=payerView==='payer'?[...new Set(rows.map(r=>V.payerParts(r[2])?.[0]).filter(Boolean))].sort(compareText):[];
    const prev=$('payerBasis').value;
    $('payerBasis').replaceChildren();
    options($('payerBasis'),bases.map(b=>[b,b]),bases.includes(prev)?prev:bases.find(b=>/^acute.*peds discharges/i.test(b))||bases[0]);
    renderPayer();
  }
  function renderPayer(){
    const audited=payerView==='payer',id=$('payerEntity').value;
    const rows=(payerEntities.get(id)||[]).filter(r=>!audited||V.payerParts(r[2])?.[0]===$('payerBasis').value);
    const mix=V.payerMix(rows,payerView),body=$('payerBars'),details=$('payerLines');
    body.replaceChildren();details.replaceChildren();$('payerEvidence').hidden=Boolean(mix.error);
    if(mix.error){$('payerTotal').textContent=id?mix.error:'Choose a hospital for this reporting period.';return;}
    const basis=audited?$('payerBasis').value:'All inpatient discharges';
    $('payerTotal').textContent=basis+' · '+mix.denominator.toLocaleString('en-US')+' '+(/days/i.test(basis)?'days':'discharges')+' · '+$('period').value+
      (mix.blank?' · '+mix.blank+' original payer '+(mix.blank===1?'cell was':'cells were')+' left blank. Shares use reported counts.':'');
    const stacked=node('div','');stacked.className='payer-stack';stacked.setAttribute('aria-label','Shares of reconciled '+basis);body.append(stacked);
    for(const group of V.payerOrder){
      const g=mix.groups.find(item=>item.name===group)||{name:group,count:0,known:audited?0:1,lines:[]};
      const line=node('div',''),fill=node('i','');
      line.className='mixrow mixkey';
      const pct=g.count/mix.denominator*100;fill.style.width=pct+'%';fill.style.background=V.payerColor[V.payerOrder.indexOf(g.name)];
      fill.title=g.name+' · '+pct.toFixed(2)+'%';if(g.count>0)stacked.append(fill);
      const key=node('i','');key.style.cssText='display:inline-block;width:.75em;height:.75em;margin-right:.4em;background:'+fill.style.background;
      const label=node('span','');label.append(key,document.createTextNode(g.name));
      line.append(label,node('b',g.known?V.formatStat('payer',3,pct,{9:'%'})+' · '+g.count.toLocaleString('en-US'):'Unreported'));
      body.append(line);
      const name=node('h3',g.name),ul=node('ul','');
      for(const [label,n] of g.lines)ul.append(node('li',label+' — '+(n===null?'unreported':n.toLocaleString('en-US'))));
      details.append(name,ul);
    }
  }
  $('payerEntity').onchange=()=>{
    const id=$('payerEntity').value;payerPreference[payerView]=id;setPayerBasis();
    if(payerView==='sparcs'){
      $('field').value=id?'0':'';$('exact').value=id?'exact':'';$('search').value=id;
    }else{
      picked.clear();if(id)picked.add(id);
    }
    page=0;draw();
  };
  $('payerBasis').onchange=renderPayer;
  function configureChart(){
    const k=V.base($('dataset').value);
    const indexes=peer()?[3,4,5,6,7,14,15].filter(i=>data.some(r=>V.number(r[i])!==null)):V.stats[k]||[];
    const choices=indexes.map(i=>[String(i),meta.columns[i]]);
    if(!peer())choices.push(['-1','Record count']);
    $('stat').replaceChildren();options($('stat'),choices);
    $('slicers').replaceChildren();chartFacets=[];
    const fields=V.facets[k]||[];
    $('facetBar').hidden=!fields.length;
    for(const i of fields){
      const label=node('label',meta.columns[i]),select=document.createElement('select');
      label.append(select);$('slicers').append(label);chartFacets.push([i,select]);
      select.onchange=()=>{refreshFacets(i);page=0;draw();};
    }
    refreshFacets(null);
  }
  function refreshFacets(changed){
    let rows=data,update=changed===null;
    const strict=['timely','cms_hai','hcahps'].includes($('dataset').value);
    for(const [i,select] of chartFacets){
      if(update){
        const vals=[...new Set(rows.map(r=>textOf(r[i])).filter(Boolean))].sort(compareText);
        const limited=strict&&vals.length;
        options(select,[...(limited?[]:[['','All values']]),...vals.map(x=>[x,x])]);
      }
      if(select.value)rows=rows.filter(r=>textOf(r[i])===select.value);
      if(i===changed)update=true;
    }
  }
  function setDataset() {
    $('benchmark').value='cohort';
    meta=catalog[$('dataset').value]; $('measure').replaceChildren();picked.clear();restrictions=[];sort=peer()?1:0;desc=false;
    $('measureSearch').value='';$('search').value='';$('exact').value='';$('availability').value='';$('county').replaceChildren();$('owner').replaceChildren();
    $('ownerLabel').textContent=$('dataset').value==='cms_outcomes'?'CMS ownership':'Current HFIS ownership';
    const periods=Object.keys(meta.periods).sort((a,b)=> {
      const stamp=s=>/^\d{4}(-\d{4})?$/.test(s)?Date.parse(s.slice(-4)+'-12-31'):Date.parse(s);
      return (stamp(b)||0)-(stamp(a)||0)||b.localeCompare(a);
    });
    $('periodLabel').textContent=$('dataset').value.startsWith('prices')?'Price file date · payer · plan':'Reporting period';
    $('period').replaceChildren();options($('period'),periods.map(p=>[p,p]));
    for(const id of ['measureField','measureSearchField','availabilityField','comparePanel','detailsField']) $(id).hidden=!peer();
    for(const id of ['ownerField','countyField']) $(id).hidden=!peer() || $('dataset').value==='payer';
    options($('field'),[['','All columns'],...($('dataset').value==='affiliations'?[['affiliation','Either facility CCN']]:[]),...meta.columns.map((c,i)=>[String(i),c])]);$('field').value='';
    $('notes').textContent=meta.notes;$('title').textContent=meta.title;
    return loadPeriod();
  }
  async function loadPeriod() {
    $('visualArea').hidden=true;$('payerOverview').hidden=true;
    const previousMeasure=$('measure').value?JSON.parse($('measure').value):null;
    const token=++request;ready=false;result=[];slice=null;
    $('bars').replaceChildren();$('selected').replaceChildren();
    $('add').disabled=true;$('clear').disabled=true;
    $('body').replaceChildren();$('head').replaceChildren();$('summary').textContent='Loading records…';$('export').disabled=true;
    $('prev').disabled=true;$('next').disabled=true;$('page').textContent='';
    const part=meta.periods[$('period').value];
    const source=node('a','Open source');source.href=part.url||meta.url;source.target='_blank';source.rel='noopener';
    $('source').replaceChildren(node('strong',meta.scope),document.createTextNode(' · '),source);
    $('notes').textContent=[meta.notes,part.note].filter(Boolean).join(' ');
    try {
      const fetched=await loadJson(part.file,part.sha256);if(token!==request)return;
      data=fetched;if(data.length!==part.rows)throw Error('The published row count disagrees with the data.');
      if(peer()) {
        const measures=new Map(data.map(r=>[measureKey(r),measureLabel(r)]));
        const list=[...measures].sort((a,b)=>a[1].localeCompare(b[1]));
        const preferredPattern={payer:/acute.*peds discharges.*HMO\/PHSP Medicaid/i,safety:/^PSI03\b/,infection:/^CDI Hospital Onset|^C\. difficile.*hospital onset, standardized infection ratio/i}[$('dataset').value];
        const preferred=preferredPattern?list.find(e=>preferredPattern.test(e[1])):null;
        const related=previousMeasure && list.find(([key])=>{
          const m=JSON.parse(key);
          if(m[1]!==previousMeasure[1])return false;
          if(m[0]===previousMeasure[0])return true;
          const code=/^PSI[0-9]+(?:_[A-Z_]+)?\b/.exec(m[0]);
          return code && code[0]===/^PSI[0-9]+(?:_[A-Z_]+)?\b/.exec(previousMeasure[0])?.[0];
        });
        measureList=list;filterMeasures(related?.[0]||preferred?.[0]);
        facets('county',11,'All counties');facets('owner',12,'All ownership types');
      }
      configurePayer();configureChart();$('visualArea').hidden=false;
      ready=true;$('add').disabled=false;page=0;draw();
    }catch(e){if(token===request) $('summary').textContent=e.message;}
  }
  function filterMeasures(preferred) {
    const q=$('measureSearch').value.trim().toLowerCase();
    options($('measure'),measureList.filter(e=>e[1].toLowerCase().includes(q)),preferred);
  }
  function facets(id,col,all) {
    options($(id),[['',all],...[...new Set(data.map(r=>r[col]).filter(Boolean))].sort().map(s=>[s,s])]);
  }
  function draw(){
    if(!ready)return;
    let filtered=data,stats='';
    if(peer()) {
      slice=peerSlice(data,$('measure').value,$('county').value,$('owner').value);
      filtered=slice.filtered;
      const ids=new Map(filtered.filter(r=>r[0]).map(r=>[r[0],r[1]+' · '+r[0]]));
      options($('pick'),[['','Choose a hospital or filer'],...[...ids].sort((a,b)=>a[1].localeCompare(b[1]))]);
      $('selected').replaceChildren(...[...picked].map(id=>{
        const b=node('button',(ids.get(id)||id)+' ×');b.setAttribute('aria-label','Remove '+(ids.get(id)||id));
        b.onclick=()=>{picked.delete(id);page=0;draw();};return b;
      }));
      const shortlist=$('benchmark').value==='shortlist';
      const bench=benchmarkFor(slice,picked,shortlist);
      const n=bench.count;slice.displayMedian=bench.value;
      stats=(shortlist?'Shortlist median ':'Peer median ')+(bench.value===null?'unavailable':V.formatStat($('dataset').value,3,bench.value,filtered[0]))+
        ' · '+n+ (shortlist?' shortlisted':' unique numeric')+' reporter'+(n===1?'':'s')+(shortlist?' with comparable records. ':' before text filters or shortlist. ');
      filtered=filtered.filter(r=>(!$('availability').value ||
        ($('availability').value==='numeric')===slice.usable(r)));
    }
    $('restrictions').replaceChildren(...restrictions.map((f,i)=>{
      const b=node('button',(f.field===''?'All columns':f.field==='affiliation'?'Either facility CCN':meta.columns[Number(f.field)])+' '+(f.exact?'= ':'contains ')+f.term+' ×');
      b.onclick=()=>{restrictions.splice(i,1);page=0;draw();};return b;
    }));
    $('restrict').disabled=!$('search').value.trim();
    for(const [i,select] of chartFacets)if(select.value)filtered=filtered.filter(r=>textOf(r[i])===select.value);
    const matching=filtered.filter(r=>restrictions.every(f=>matches(r,f.term,f.field,f.exact))).filter(r=>matches(r,$('search').value,$('field').value,$('exact').value==='exact'));
    result=(picked.size?matching.filter(r=>picked.has(r[0])):matching).slice().sort((a,b)=>cmp(a[sort],b[sort],desc));
    const key=$('dataset').value,idx=Number($('stat').value),scope=V.siteScopes.has(key);
    const numericOk=r=>!peer() || (idx===3?slice.usable(r):Boolean(r[0]) && slice.counts.get(r[0])===1 && r[13]!=='Disputed filing');
    const category={changes:4,affiliations:2,owners:4,projects:3}[key]??1;
    const field=idx<0?meta.columns[category]:idx===3&&peer()?(result[0]?.[2]||'Measure'):meta.columns[idx];
    const label=peer()&&result.length
      ? (idx===3?field:field+' · '+result[0][2])+([3,6,7].includes(idx)?' ('+result[0][9]+')':'')
      :field;
    const style=idx<0?'distribution':$('chartStyle').value;
    $('styleLabel').hidden=idx<0;
    $('chartTitle').textContent=idx<0?'Records by '+field:style==='distribution'?'Distribution':style==='highest'?'Highest reported values':'Lowest reported values';
    const display=n=>V.formatStat(key,idx,n,matching[0]);
    if(style==='distribution')V.chart(result,idx,numericOk,category,label,display);
    else{
      const nameIndex=key.startsWith('prices')?0:key==='medicaid_rates'?3:1;
      const context=key.startsWith('prices')?[4,5,6]:V.facets[key]||[];
      V.ranked(result,idx,numericOk,style==='lowest',label,nameIndex,context,display);
    }
    $('mapCard').hidden=!scope;
    if(scope){
      if(drawMap)drawMap(matching,idx,numericOk,idx<0?'Record count':label,$('period').value,picked,peer(),row=>{
        if(peer()){
          picked.add(row[0]);page=0;draw();$('bars').scrollIntoView({block:'center'});
        }else{
          $('field').value='0';$('exact').value='exact';$('search').value=row[0];page=0;draw();
          $('summary').scrollIntoView({block:'center'});
        }
      },display);
      else{$('mapInfo').textContent=geoError||'Loading verified hospital locations…';ensureMap();}
    }
    if(openMapOnLoad && scope && drawMap && location.hash==='#mapCard'){
      openMapOnLoad=false;
      const card=$('mapCard');card.focus({preventScroll:true});card.scrollIntoView({block:'start'});
    }
    const size=Number($('size').value),pages=Math.ceil(result.length/size);page=Math.min(page,Math.max(0,pages-1));
    $('summary').textContent=stats+result.length.toLocaleString('en-US')+(result.length===1?' matching record.':' matching records.');
    $('clear').disabled=!picked.size;$('export').disabled=!result.length;
    const indexes=peer()?($('details').checked?[1,3,4,5,6,7,8,0,9,10,11,12,13,14,15]:
      [1,3,4,8,13]):meta.columns.map((_,i)=>i);
    const bars=$('bars');bars.replaceChildren();
    if(peer() && picked.size && slice.displayMedian!==null) {
      const entries=result.filter(slice.usable).slice().sort((a,b)=>numeric(b[3])-numeric(a[3])).slice(0,8)
        .map(r=>[r[1],numeric(r[3])]);
      if(entries.length){
        entries.push([$('benchmark').value==='shortlist'?'Shortlist median':'Peer median',slice.displayMedian]);
        const scale=V.signedScale(entries.map(e=>e[1]));
        for(const [label,value] of entries){
          const line=node('div','');line.className='barrow';
          line.append(node('span',label),V.signedTrack(value,scale),node('strong',V.formatStat(key,3,value,result[0])));
          bars.append(line);
        }
      }
    }
    const tr=document.createElement('tr');for(const i of indexes) {
      const th=node('th',''),b=node('button',meta.columns[i]+(i===sort?(desc?' ↓':' ↑'):''));
      th.scope='col';if(i===sort)th.setAttribute('aria-sort',desc?'descending':'ascending');
      b.onclick=()=>{desc=i===sort?!desc:false;sort=i;page=0;draw();};th.append(b);tr.append(th);
    }
    $('head').replaceChildren(tr);const frag=document.createDocumentFragment();
    for(const r of result.slice(page*size,(page+1)*size)){
      const row=document.createElement('tr');
      for(const i of indexes){let value=r[i];
        const isStat=peer()?[3,4,5,6,7,14,15].includes(i):V.stats[V.base(key)]?.includes(i);
        if(isStat && V.number(value)!==null)value=V.formatStat(key,i,V.number(value),r);
        if(peer()&&i===13&&r[0]&&slice.counts.get(r[0])>1)value+=' · Multiple reported rows; excluded from median';
        row.append(node('td',textOf(value)||'—'));
      }frag.append(row);
    }$('body').replaceChildren(frag);$('page').textContent=pages?'Page '+(page+1)+' of '+pages:'No matching rows';
    $('prev').disabled=page===0;$('next').disabled=page+1>=pages;
  }
  $('dataset').onchange=setDataset;$('period').onchange=loadPeriod;
  for(const id of ['measure','county','owner','field','exact','availability','size','benchmark','stat','mapZoom','chartStyle']) $(id).onchange=()=>{page=0;draw();};
  let timer;
  $('search').oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>{page=0;draw();},120);};
  $('details').onchange=draw;
  $('measureSearch').oninput=()=>{filterMeasures();page=0;draw();};
  $('restrict').onclick=()=>{
    if(!$('search').value.trim())return;
    restrictions.push({term:$('search').value.trim(),field:$('field').value,exact:$('exact').value==='exact'});
    $('search').value='';page=0;draw();
  };
  $('reset').onclick=()=>{
    restrictions=[];picked.clear();$('benchmark').value='cohort';
    for(const id of ['search','field','exact','availability','county','owner']) $(id).value='';
    for(const [,sel] of chartFacets)sel.replaceChildren();refreshFacets(null);
    $('measureSearch').value='';if(peer())filterMeasures();page=0;draw();
  };
  $('add').onclick=()=>{if($('pick').value)picked.add($('pick').value);page=0;draw();};
  $('clear').onclick=()=>{picked.clear();page=0;draw();};
  $('prev').onclick=()=>{page--;draw();};$('next').onclick=()=>{page++;draw();};
  $('export').onclick=()=>{
    const labels=['Dataset','Reporting period',...meta.columns,'Peer median eligibility'];
    const csv=[labels,...result.map(r=>[meta.title,$('period').value,...r,peer()?(slice.usable(r)?'Eligible':'Excluded'):''])].map(r=>r.map(csvCell).join(',')).join('\r\n');
    const url=URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=$('dataset').value+'-'+$('period').value.replace(/[^\w-]/g,'-')+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  await setDataset();
  if(params.get('period') && meta.periods[params.get('period')] && params.get('period')!==$('period').value){
    $('period').value=params.get('period');await loadPeriod();
  }
  const scoped=params.get('ccn')||params.get('npi')||params.get('facility')||params.get('pfi');
  if(scoped && !peer()){ $('field').value=params.has('facility')?'affiliation':'0';$('exact').value='exact';$('search').value=scoped;draw(); }
  if(params.get('id') && peer()){
    picked.add(params.get('id'));draw();
  }
}
if(typeof module!=='undefined' && module.exports)module.exports={numeric,median,peerSlice,benchmarkFor,matches,cmp,csvCell,measureKey};
else init().catch(e=>{$('summary').textContent=e.message;});
