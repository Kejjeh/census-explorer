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
function cmp(a,b,desc) {
  const na=numeric(a),nb=numeric(b);
  const empty=v=>!textOf(v) || /^(not available|unavailable|n\/a)$/i.test(textOf(v));
  if(empty(a)!==empty(b)) return empty(a)?1:-1;
  const v=na!==null && nb!==null ? na-nb : textOf(a).localeCompare(textOf(b),'en',{numeric:true});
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
  const catalog=(await loadJson('index.json',document.querySelector('meta[name="catalog-digest"]').content)).datasets;
  const params=new URLSearchParams(location.search), picked=new Set();
  let restrictions=[];
  let data=[],measureList=[],meta=null,result=[],page=0,sort=1,desc=false,request=0,ready=false,slice=null;
  const peer=()=>meta.kind==='peer';
  const featured=['safety','infection','payer','safety_volume'];
  const keys=[...featured,...Object.keys(catalog).filter(k=>!featured.includes(k)).sort((a,b)=>catalog[a].title.localeCompare(catalog[b].title))];
  options($('dataset'),keys.filter(k=>catalog[k]).map(k=>[k,catalog[k].title]),'safety');
  if(params.has('dataset') && catalog[params.get('dataset')]) $('dataset').value=params.get('dataset');
  function setDataset() {
    $('benchmark').value='cohort';
    meta=catalog[$('dataset').value]; picked.clear();restrictions=[];sort=peer()?1:0;desc=false;
    $('measureSearch').value='';$('search').value='';$('exact').value='';$('availability').value='';$('county').replaceChildren();$('owner').replaceChildren();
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
        measureList=list;filterMeasures(preferred?.[0]);
        facets('county',11,'All counties');facets('owner',12,'All ownership types');
      }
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
      stats=(shortlist?'Shortlist median ':'Peer median ')+(bench.value===null?'unavailable':bench.value.toLocaleString('en-US',{maximumFractionDigits:4})+' '+(filtered[0]?.[9]||''))+
        ' · '+n+ (shortlist?' shortlisted':' unique numeric')+' reporter'+(n===1?'':'s')+(shortlist?' with comparable records. ':' before text filters or shortlist. ');
      filtered=filtered.filter(r=>(!picked.size||picked.has(r[0])) && (!$('availability').value ||
        ($('availability').value==='numeric')===slice.usable(r)));
    }
    $('restrictions').replaceChildren(...restrictions.map((f,i)=>{
      const b=node('button',(f.field===''?'All columns':f.field==='affiliation'?'Either facility CCN':meta.columns[Number(f.field)])+' '+(f.exact?'= ':'contains ')+f.term+' ×');
      b.onclick=()=>{restrictions.splice(i,1);page=0;draw();};return b;
    }));
    $('restrict').disabled=!$('search').value.trim();
    result=filtered.filter(r=>restrictions.every(f=>matches(r,f.term,f.field,f.exact))).filter(r=>matches(r,$('search').value,$('field').value,$('exact').value==='exact')).slice().sort((a,b)=>cmp(a[sort],b[sort],desc));
    const size=Number($('size').value),pages=Math.ceil(result.length/size);page=Math.min(page,Math.max(0,pages-1));
    $('summary').textContent=stats+result.length.toLocaleString('en-US')+(result.length===1?' matching record.':' matching records.');
    $('clear').disabled=!picked.size;$('export').disabled=!result.length;
    const indexes=peer()?($('details').checked?[1,3,4,5,6,7,8,0,9,10,11,12,13,14,15]:
      [1,3,4,8,13]):meta.columns.map((_,i)=>i);
    const bars=$('bars');bars.replaceChildren();
    if(peer() && picked.size && slice.displayMedian!==null) {
      const entries=result.filter(slice.usable).slice().sort((a,b)=>numeric(b[3])-numeric(a[3])).slice(0,8)
        .map(r=>[r[1],numeric(r[3])]);
      if(entries.length && entries.every(e=>e[1]>=0)){
        entries.push([$('benchmark').value==='shortlist'?'Shortlist median':'Peer median',slice.displayMedian]);
        const max=Math.max(1,...entries.map(e=>e[1]));
        for(const [label,value] of entries){
          const line=node('div',''),track=node('span',''),fill=node('i','');
          line.className='barrow';track.className='track';fill.style.width=(100*value/max)+'%';
          track.append(fill);line.append(node('span',label),track,node('strong',value.toLocaleString('en-US',{maximumFractionDigits:4})));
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
        if(peer()&&i===3&&numeric(value)!==null)value=numeric(value).toLocaleString('en-US',{maximumFractionDigits:$('dataset').value==='payer'?2:5});
        if(peer()&&i===13&&r[0]&&slice.counts.get(r[0])>1)value+=' · Multiple reported rows; excluded from median';
        row.append(node('td',textOf(value)||'—'));
      }frag.append(row);
    }$('body').replaceChildren(frag);$('page').textContent=pages?'Page '+(page+1)+' of '+pages:'No matching rows';
    $('prev').disabled=page===0;$('next').disabled=page+1>=pages;
  }
  $('dataset').onchange=setDataset;$('period').onchange=loadPeriod;
  for(const id of ['measure','county','owner','field','exact','availability','size','benchmark']) $(id).onchange=()=>{page=0;draw();};
  $('search').oninput=()=>{page=0;draw();};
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
