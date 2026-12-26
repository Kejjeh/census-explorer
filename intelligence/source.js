'use strict';
// Only already-published static content. Treat the dashboard as data, never execute fetched scripts.
globalThis.AtlasSource=(()=>{
 const seedHash='98c7c855fbae0cdc224561d77bfbb45d8e6630c2c0d44bd13981c18744121668';
 const indexHash='00c25aafbf78da0cbc829aaad9bb3b3aa23e4eecde53818c6c63f8cb6f38f075';
 const number=v=>v==null||String(v).trim()===''||!Number.isFinite(+v)?null:+v;
 async function check(bytes,want){
   const raw=await crypto.subtle.digest('SHA-256',bytes);
   if(Array.from(new Uint8Array(raw),n=>n.toString(16).padStart(2,'0')).join('')!==want)
     throw Error('The source release has changed. This view needs a matching verified release.');
 }
 async function bytes(path){
   const res=await fetch('../'+path,{mode:'same-origin',credentials:'omit',redirect:'error'});
   if(!res.ok)throw Error('The published release is temporarily unavailable. Please retry.');
   return res.arrayBuffer();
 }
 async function part(ref){
   const b=await bytes(ref.file);
   await check(b,ref.sha256);
   const block=JSON.parse(new TextDecoder().decode(b));
   for(const [j,labels] of Object.entries(block.dicts||{}))for(const row of block.rows)row[j]=labels[row[j]];
   return block.rows||block;
 }
 function mask(block){
   for(const year of Object.values(block))for(const [id,r] of Object.entries(year)){
     const [n,a,,ok]=r;
     if(!Number.isSafeInteger(n)||n<11){delete year[id];continue}
     const hidden=a.map((v,i)=>v>0&&v<11?i:-1).filter(i=>i>=0);
     const residual=n-a.reduce((s,v,i)=>s+(ok[i]&&v>=11?v:0),0);
     if(hidden.length===1||(residual>0&&residual<11)){
       const extra=a.map((v,i)=>[v,i]).filter(([v,i])=>ok[i]&&v>=11).sort((x,y)=>x[0]-y[0])[0];
       if(extra)hidden.push(extra[1]);
       else {delete year[id];continue}
     }
     for(let i=0;i<a.length;i++)if(!ok[i]||hidden.includes(i)){ok[i]=false;a[i]=null}
   }
   return block;
 }
 function filings(rows,count){
   const seen=new Map(),out={};
   for(const r of rows)if(r[0]&&r.at(-1)==='Verified filing')seen.set(r[0],(seen.get(r[0])||0)+1);
   for(const [cert,name,file,...cols] of rows){
     if(seen.get(cert)!==1||cols.at(-1)!=='Verified filing')continue;
     const [gross,net,expense,result,assets,liabilities]=cols.slice(0,6).map(number);
     out[cert]={name,file,gross,net,expense,result,assets,liabilities};
   }
   if(rows.length-Object.keys(out).length!==count)throw Error('Financial scope mismatch.');
   return out;
 }
 async function open(){
   const html=new TextDecoder().decode(await bytes('atlas.html'));
   const src=html.match(/id="records">(.+?)<\/script>/s)?.[1];
   if(!src)throw Error('The published dashboard is unavailable.');
   await check(new TextEncoder().encode(src),seedHash);
   const data=JSON.parse(src);
   data.icr={};
   await Promise.all(Object.entries(data.parts).filter(([key])=>key==='mix'||/^\d{4}$/.test(key)).map(async([k,ref])=>{
     const v=await part(ref);
     if(k==='mix')data.mix=mask(v);
     else data.icr[k]=filings(v,data.excluded[k]);
   }));
   const links=globalThis.AtlasLinks||(typeof require==='function'?require('./links'):null);
   if(!links)throw Error('The financial link review is unavailable.');
   return links.apply(data);
 }
 async function geometry(data){
   if(Object.values(data.counties).every(v=>v.shape))return;
   const map=await part(data.parts.map);
   for(const f of map.features)data.counties[f.id].shape=f.geometry;
   if(!Object.values(data.counties).every(v=>v.shape))throw Error('Incomplete geography.');
 }
 const memo=new Map();
 async function services(data){
   const index=await part({file:'data/hospitals/compare/index.json',sha256:indexHash});
   if(index.payer_groups.join()!==data.groups.join())throw Error('Unexpected payer groups.');
   return index.mixes.payer.services;
 }
 async function service(ref){
   if(!memo.has(ref.file))memo.set(ref.file,mask(await part({file:'data/hospitals/compare/'+ref.file,sha256:ref.sha256})));
   return memo.get(ref.file);
 }
 async function rateFile(ref){
   if(!/^prices(?:_eastern|_southampton)?-\d+-[0-9a-f]+\.json$/.test(ref.file))throw Error('Unknown rate file');
   return part({...ref,file:'data/hospitals/peers/'+ref.file});
 }
 return {open,geometry,services,service,filings,mask,seedHash,indexHash,rateFile};
})();
