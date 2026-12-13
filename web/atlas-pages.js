'use strict';
// Only read content already published in this site's checked release.
async function hydrateAtlas(data, readPart) {
  const entries = Object.entries(data.parts);
  const blocks = Object.fromEntries(await Promise.all(entries.map(async ([key, part]) => {
    const block = await readPart(part);
    if (block.dicts) {
      for (const [col, labels] of Object.entries(block.dicts)) {
        for (const row of block.rows) row[col] = labels[row[col]];
      }
    }
    return [key, block.rows || block];
  })));
  const sites = data.sites;
  for (const f of blocks.map.features) data.counties[f.id].shape = f.geometry;
  data.mix = blocks.mix;
  for (const year of Object.values(data.mix)) {
    for (const [id, [n, counts, , flags]] of Object.entries(year)) {
      if (n < 11) { delete year[id]; continue; }
      const hidden = counts.map((v,i)=>v>0 && v<11 ? i : -1).filter(i=>i>=0);
      if (hidden.length === 1) {
        const next = counts.map((v,i)=>[v,i]).filter(([v])=>v>=11).sort((a,b)=>a[0]-b[0])[0];
        if (!next) { delete year[id]; continue; }
        hidden.push(next[1]);
      }
      for (const i of hidden) { flags[i] = false; counts[i] = null; }
    }
  }
  data.icr = {};
  for (const [year,rows] of Object.entries(blocks)) {
    if (!/^\d{4}$/.test(year)) continue;
    const tally = new Map();
    const verified = rows.filter(r => r[0] && r.at(-1)==='Verified filing');
    for (const [cert] of verified) tally.set(cert, (tally.get(cert)||0)+1);
    const group = data.icr[year] = {};
    for (const [cert,name,file,...values] of verified) {
      if (tally.get(cert)!==1) continue;
      const [gross,net,expense,result,assets,liabilities] = values.slice(0,6)
        .map(v => v==null || String(v).trim()==='' || !Number.isFinite(+v) ? null : +v);
      group[cert]={name,file,gross,net,expense,result,assets,liabilities};
    }
    if (Object.keys(group).length !== rows.length-data.excluded[year]) throw Error('Filing scope mismatch');
  }
  const los = {};
  for (const [id,s] of Object.entries(sites)) {
    s.infections=[]; s.diagnoses=[]; s.history=blocks.history[id]||{}; los[id]=[];
  }
  for (const [id,,length,n] of blocks.stays) {
    if (sites[id]) los[id].push([parseInt(length,10),n]);
  }
  for (const [id,,code,label,n] of blocks.diagnoses) {
    if (sites[id] && n>=11) sites[id].diagnoses.push([code,label,n]);
  }
  for (const r of blocks.infections) {
    if (sites[r[0]] && r[3]!=null && r[4]>=11 && r[13]==='Current HFIS match')
      sites[r[0]].infections.push([r[2],r[3],r[9],r[4],r[8]]);
  }
  for (const [id,s] of Object.entries(sites)) {
    s.diagnoses=s.diagnoses.sort((a,b)=>b[2]-a[2]).slice(0,6);
    const n=los[id].reduce((a,r)=>a+r[1],0);
    let cumulative=0;
    const median=los[id].sort((a,b)=>a[0]-b[0]).find(r=>(cumulative+=r[1])*2>=n);
    s.stay=n>=11?[median[0],n]:[null,null];
  }
  return data;
}

async function readPublishedPart({file,sha256}) {
  const response=await fetch(file,{mode:'same-origin'});
  if(!response.ok) throw Error('Missing Atlas file');
  const buf=await response.arrayBuffer();
  const actual=await crypto.subtle.digest('SHA-256',buf);
  const hex=Array.from(new Uint8Array(actual),v=>v.toString(16).padStart(2,'0')).join('');
  if(hex!==sha256) throw Error('Release mismatch');
  return JSON.parse(new TextDecoder().decode(buf));
}

if(typeof module!=='undefined')module.exports={hydrateAtlas};
