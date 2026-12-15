'use strict';
// Public source URLs and release checks only. No download until a user requests data.
(function(){
const sources={
 "2011": [
  "https://data.cms.gov/sites/default/files/2026-09/b9d68c82-8adb-46f0-9d9a-d49f2b3e9319/CostReport_2011_Final.csv",
  "cf893221cd007bc488dd7b99061290df7585eaebe92630c8929715f29d779086",
  4151511,
  6152,
  218,
  218
 ],
 "2012": [
  "https://data.cms.gov/sites/default/files/2026-09/1ed975f4-abc2-4e71-90c2-0d81cea4c3b8/CostReport_2012_Final.csv",
  "d15d3af87c702d11c6e627005294f6e517719a4ef38809336873178c9c6da456",
  4203668,
  6227,
  217,
  216
 ],
 "2013": [
  "https://data.cms.gov/sites/default/files/2026-09/33bcf4f2-fbaf-4d82-b945-f9ac40896525/CostReport_2013_Final.csv",
  "33d5a9c50c41e378750066b7b7992fb8f017a525a753921c9b8a03ffc5208685",
  4241430,
  6248,
  219,
  214
 ],
 "2014": [
  "https://data.cms.gov/sites/default/files/2026-09/64bbb8b4-55c1-410f-a676-afff804e571c/CostReport_2014_Final.csv",
  "7ef533424449ea46329b5f4ba18da112254b6fa83ee0d8b60c8563c6ccf078be",
  4245527,
  6250,
  212,
  212
 ],
 "2015": [
  "https://data.cms.gov/sites/default/files/2026-09/ccf521c3-429e-4ac5-889d-e2e07d9b0b82/CostReport_2015_Final.csv",
  "769cbc20bfd7804c8b27918ad7bbeb6e6507b20612a03e437de757c3e8b0e5b9",
  4241420,
  6258,
  216,
  210
 ],
 "2016": [
  "https://data.cms.gov/sites/default/files/2026-09/e35f9c2f-8b57-44d6-9b4d-20dc1ea3d89f/CostReport_2016_Final.csv",
  "525baaaf2d01115bc19fa0971f73110cb70f1d71bce8f32cdb063ab4de14af8a",
  4207542,
  6211,
  207,
  205
 ],
 "2017": [
  "https://data.cms.gov/sites/default/files/2026-09/e708feb7-2645-4e94-8e97-7780f93d41a0/CostReport_2017_Final.csv",
  "405888ab4b9e19c0e2597b59f024f0cbaddaa0d0432682ddafbfb8493760df97",
  4175965,
  6175,
  206,
  205
 ],
 "2018": [
  "https://data.cms.gov/sites/default/files/2026-09/e26efb20-0229-4b2a-861f-0552d9260bab/CostReport_2018_Final.csv",
  "784e2f27f5ff126235c36576d2a838f8752437c5edcff7c90dda62dc59f69195",
  4175984,
  6161,
  203,
  203
 ],
 "2019": [
  "https://data.cms.gov/sites/default/files/2026-09/93e2ef4e-7e38-41b8-b858-6434061194fb/CostReport_2019_Final.csv",
  "26be9187e5acbfbd867ebfd863f842a22bacd6fe423a1088f252dcdbfe797ffb",
  4159341,
  6125,
  201,
  198
 ],
 "2020": [
  "https://data.cms.gov/sites/default/files/2026-09/3751e76b-c99e-48d0-b1e5-0706d9eeaf4d/CostReport_2020_Final.csv",
  "1c9eb532587ed02e4703a1bf954900dc2e886132419ec722fb101919a3680883",
  4127703,
  6060,
  197,
  195
 ],
 "2021": [
  "https://data.cms.gov/sites/default/files/2026-10/8b21076c-309e-4eff-a3fe-bd11dff527ca/CostReport_2021_Final.csv",
  "9ad1c3655dab084e7c9666c2103aba6422f555b5acb1e860d5c80a572acfb6af",
  4133308,
  6058,
  190,
  190
 ],
 "2022": [
  "https://data.cms.gov/sites/default/files/2026-10/1be4ec08-6d9d-4e05-b871-c4d74fe81089/CostReport_2022_Final.csv",
  "4633eaa53eed156bb6480ba76c4fad426236a3b4f7a345a77f12bd511c427a4f",
  4132213,
  6069,
  191,
  190
 ],
 "2023": [
  "https://data.cms.gov/sites/default/files/2026-10/e48e1326-aeeb-4ad4-acf6-a506871b6d20/CostReport_2023_Final.csv",
  "0412fb0050b58260b1c94d4d7cbe43e249d30f37deed9e6727df705fd648b878",
  4155060,
  6109,
  189,
  189
 ],
 "2024": [
  "https://data.cms.gov/sites/default/files/2026-10/46b1f5a0-a9dd-4431-beee-2ee7194b4135/CostReport_2024_Final.csv",
  "bde32414133a7b4ae0bb092654f805ad9d20335764cb4f91feeb4ca129c4e782",
  4153389,
  6109,
  187,
  187
 ]
};
const years=Object.keys(sources).reverse(),ready=new Map(),failed=new Set();
let pending=false,refresh=()=>{};
const money=v=>v===null?'—':v.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0});
function parse(text){
  const out=[];
  let row=[],field='',quoted=false,cols;
  function finish(){
    row.push(field);field='';
    if(!cols)cols=row;
    else if(row.length>1){
      if(row.length!==cols.length)throw Error('Incomplete CMS row');
      const get=k=>row[cols.indexOf(k)]?.trim();
      if(get('State Code')==='NY'){
        const amount=k=>{
          const v=get(k);
          if(['','Not Available','Not Applicable'].includes(v))return null;
          if(!/^[+-]?\d+(?:\.\d+)?$/.test(v)||!Number.isFinite(+v))throw Error('Invalid CMS amount');
          return +v;
        };
        const date=k=>{
          const v=get('Fiscal Year '+k+' Date'),m=/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v);
          if(!m)throw Error('Invalid CMS date');
          return m[3]+'-'+m[1].padStart(2,'0')+'-'+m[2].padStart(2,'0');
        };
        const start=date('Begin'),end=date('End'),days=(Date.parse(end)-Date.parse(start))/86400000+1;
        const id=get('rpt_rec_num'),ccn=get('Provider CCN');
        if(!/^\d+$/.test(id)||!/^[A-Z0-9]{6}$/.test(ccn)||!(days>0))throw Error('Invalid CMS record');
        out.push({ccn,id,start,end,days,net:amount('Net Patient Revenue'),income:amount('Net Income'),
          cash:amount('Cash on Hand and in Banks'),assets:amount('Total Current Assets'),due:amount('Total Current Liabilities')});
      }
    }
    row=[];
  }
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(c==='"'){
      if(quoted&&text[i+1]==='"'){field+='"';i++}else quoted=!quoted;
    }else if(!quoted&&c===','){row.push(field);field=''}
    else if(!quoted&&(c==='\n'||c==='\r')){if(row.length||field)finish()}
    else field+=c;
  }
  if(quoted)throw Error('Incomplete CMS file');
  if(row.length||field)finish();
  return out;
}
async function verify(y,bytes){
  const [,hash,size,,n,count]=sources[y];
  if(bytes.byteLength!==size)throw Error('File size changed');
  const raw=await crypto.subtle.digest('SHA-256',bytes);
  if(Array.from(new Uint8Array(raw),n=>n.toString(16).padStart(2,'0')).join('')!==hash)throw Error('CMS release changed');
  const rows=parse(new TextDecoder().decode(bytes));
  if(rows.length!==n||new Set(rows.map(r=>r.id)).size!==n||new Set(rows.map(r=>r.ccn)).size!==count)throw Error('Coverage changed');
  return rows;
}
async function load(list){
  if(pending)return;
  pending=true;
  const todo=list.filter(y=>!ready.has(y));
  refresh();
  async function worker(){
    while(todo.length){
      const y=todo.shift();
      try{
        const r=await fetch(sources[y][0],{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(50000)});
        if(!r.ok)throw Error('CMS request failed');
        ready.set(y,await verify(y,await r.arrayBuffer()));failed.delete(y);
      }catch{failed.add(y)}
      refresh();
    }
  }
  try{await Promise.all([worker(),worker()])}finally{pending=false;refresh()}
}
function mount(el,ccn){
  if(!ccn||!/^[0-9A-Z]{6}$/.test(ccn)){el.innerHTML='<p>No linked Medicare provider for this site.</p>';return}
  el.innerHTML=`<p>Current Medicare provider <strong>${ccn}</strong> · Actual fiscal periods, nominal dollars. Other sites may share this report. Provider coverage can change over time.</p>
    <div class="inline"><button type="button" data-recent>Load 2022–24 · 12 MB</button><button type="button" data-history>Load 2011–24 · 58 MB</button></div>
    <p class="muted">Loads national files directly from CMS. The request omits your hospital selection. Verified New York rows stay in this tab.</p>
    <div role="status"></div><div data-results></div>`;
  const recent=el.querySelector('[data-recent]'),all=el.querySelector('[data-history]');
  recent.onclick=()=>load(years.slice(0,3));all.onclick=()=>load(years);
  refresh=()=>{
    if(!el.isConnected)return;
    recent.disabled=pending||years.slice(0,3).every(y=>ready.has(y));
    all.disabled=pending||ready.size===years.length;
    el.querySelector('[role=status]').textContent=(pending?'Checking files · ':'')+ready.size+' of 14 editions verified'+
      (failed.size?' · Could not verify '+[...failed].sort().join(', ')+'. Retry with Load.':'');
    const html=years.map(y=>{
      if(!ready.has(y)&&!failed.has(y))return '';
      const records=(ready.get(y)||[]).filter(r=>r.ccn===ccn);
      const ref=`<a href="${sources[y][0]}" rel="noreferrer">${y}</a>`;
      if(!records.length)return `<tr><td>${ref}</td><td colspan="6">${ready.has(y)?'No matching report':'File unavailable'}</td></tr>`;
      return records.sort((a,b)=>b.end.localeCompare(a.end)).map(r=>`<tr><td>${ref}</td>
        <td>${r.start} – ${r.end}${[365,366].includes(r.days)?'':' · '+r.days+' days'}</td>
        <td>${money(r.net)}</td><td>${money(r.income)}</td><td>${money(r.cash)}</td>
        <td>${r.assets!==null&&r.due>0?(r.assets/r.due).toFixed(2):'—'}</td><td>${r.id}</td></tr>`).join('');
    }).join('');
    el.querySelector('[data-results]').innerHTML=html?`<div class="scroll" tabindex="0" role="region" aria-label="CMS provider history"><table>
      <thead><tr>${['CMS file','Fiscal period','Net patient revenue','Net income','Cash','Current ratio','Report ID'].map(t=>'<th scope="col">'+t+'</th>').join('')}</tr></thead>
      <tbody>${html}</tbody></table></div><small>Select an edition for its source CSV. A dash indicates an unavailable value. Compare similar fiscal periods. Net income includes other activities. The ratio divides current assets by positive current liabilities.</small>`:'';
  };
  refresh();
}
const api={mount,parse,verify,sources};
if(typeof module!=='undefined')module.exports=api;
else globalThis.AtlasCMS=api;
})();
