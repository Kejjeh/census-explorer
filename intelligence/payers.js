'use strict';
(function(scope){
  const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const pct=v=>v===null?'Unavailable':(v/100).toFixed(2)+'%';
  const cash=v=>v==null?'—':v.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2});
  const ref=(url,text)=>`<a href="${esc(url)}" target="_blank" rel="noreferrer">${esc(text)} ↗</a>`;
  const digest='27717ff2919d9fb72c0470a84c80a3912772e171720c562f2b42d95346dd6f4f';
  async function load(data){
    if(data.payerMix&&data.payerRates)return;
    try{
      const r=await fetch('./NY-hospital-payers.json?v='+digest.slice(0,10),{mode:'same-origin',credentials:'omit',redirect:'error'});
      if(!r.ok)throw Error('Unavailable');
      const raw=await r.arrayBuffer(),hash=await crypto.subtle.digest('SHA-256',raw);
      if(Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('')!==digest)
        throw Error('Unexpected payer release');
      const pack=JSON.parse(new TextDecoder().decode(raw));
      if(pack.release!==data.release)throw Error('Incompatible payer release');
      data.payerMix=pack.payerMix;data.payerRates=pack.payerRates;
    }catch{ /* Preserve access to the filing and manual simulations. */ }
  }
  function lookup(data,id){
    const cert=data.sites[id]?.certificate,f=data.icr?.[2024]?.[cert],v=data.payerMix?.[cert];
    return f?.net>0&&Array.isArray(v)&&v.length===4&&v.every((a,i)=>i===0&&a===null||Number.isInteger(a)&&a>=0)
      &&v[0]<=v[1]&&v[1]+v[2]+v[3]<=10000?v:null;
  }
  const mode=data=>data?.commercialMode==='core'?'core':'expanded';
  const label=which=>which==='core'?'Narrow commercial':'Broad commercial proxy';
  function share(v,which='expanded'){
    const bp=which==='core'?v?.[0]:which==='expanded'?v?.[1]:null;
    return Number.isInteger(bp)&&bp>=0&&bp<=10000?bp/10000:null;
  }
  function flags(v){
    if(!v)return ['No verified 2024 payer breakdown.'];
    if(v[0]===null)return ['Narrow share unavailable. The mixed category cannot be split.'];
    return v[1]-v[0]>=1000?['The definitions differ by at least 10 percentage points. Test both.']:[];
  }
  function weights(v,which='expanded'){
    if(share(v,which)===null)return null;
    return {commercialWeight:v[which==='core'?0:1]/100,medicaidWeight:v[2]/100,medicareWeight:v[3]/100};
  }
  function profile(data,id){
    const v=lookup(data,id),cert=data.sites[id].certificate,which=mode(data);
    if(!v)return '<p>'+(!data.payerMix?'The payer summary could not be verified. Reload to retry.':'This site has no matching 2024 filing that passed the payer reconciliation checks.')+' Scenario defaults are illustrative.</p>';
    const i=which==='core'?0:1,alt=i?'core':'expanded',net=data.icr[2024][cert].net;
    const all=Object.values(data.payerMix);
    const peers=all.map(row=>row[i]).filter(Number.isInteger).sort((a,b)=>a-b);
    const median=peers.length?(peers[peers.length>>1]+peers[(peers.length-1)>>1])/2:null;
    const rows=[[label(which)+' (selected)',v[i]],[label(alt),v[1-i]],['Medicaid',v[2]],['Medicare',v[3]]];
    return `<p>Estimated share of 2024 patient revenue for <b>${esc(cert)}</b>. All services and linked sites share one filing.</p>
      <div class="pyGrid"><div>${rows.map(([name,b])=>`<div class="pyLine"><div><span>${name}</span><b>${pct(b)}</b></div>
        <div class="pyTrack">${b===null?'':`<i style="width:${b/100}%"></i>`}</div></div>`).join('')}</div>
      <div class="pyFocus"><div class="eyebrow">If selected rates rose 5%</div>
        <strong>${v[i]===null?'Unavailable':cash(Math.round(net*(1+5*(v[i]/100)/10000))-net)}</strong>
        <span>${label(which)}${i?' including mixed HMO/PHSP Other':''}</span>
        <p>Estimated additional revenue at fixed volume and costs, using the selected share of net patient revenue.</p>
        <button data-tab="scenarios">Test a rate change</button></div></div>
      <p class="muted">Narrow includes nonprofit and commercial indemnity plus self-insured plans. Broad adds HMO/PHSP Other, which can include Child Health Plus. The first two rows are alternatives. Other payers are omitted.</p>
      ${flags(v).map(note=>`<p class="hint">${esc(note)}</p>`).join('')}
      <button type="button" data-tab="mix">Test mixed HMO assumptions</button>
      <details><summary>How these shares compare and what they measure</summary>
        <p>${label(which)} median <b>${pct(median)}</b> across ${peers.length} of ${all.length} NY certificates with usable payer breakdowns. Reporting scope can differ across hospitals.</p>
        <p>Divide payer charges less its allowances by the total after payer allowances, before shared adjustments and bad debt. The simulator allocates remaining adjustments proportionally. Actual net collections by payer can differ. Discharge mix counts inpatient stays.</p>
        ${ref(data.icrSources[2024],'NYS audited cost reports · Exhibit 46')} · ${ref('https://github.com/Kejjeh/census-explorer/blob/review/atlas-workbench/docs/platform/PAYERS.md','Analysis and limitations')}
      </details>`;
  }
  const names=['Stroke with infarct','Pneumonia','COPD','Heart failure','Gastroenteritis','Hip replacement','Knee replacement','Cesarean delivery','Vaginal delivery','Septicemia'];
  const campuses={245:'prices',889:'prices_southampton',891:'prices_eastern'};
  const options=(pairs,value)=>pairs.map(([k,t])=>`<option value="${esc(k)}" ${String(k)===String(value)?'selected':''}>${esc(t)}</option>`).join('');
  function grid(items,id){
    const valid=items.filter(x=>x.amount>0).sort((a,b)=>a.amount-b.amount);
    if(!valid.length)return '<p>No unambiguous negotiated dollar amount for this selection.</p>';
    const mid=Math.floor(valid.length/2),median=(valid[mid].amount+valid[(valid.length-1)>>1].amount)/2;
    const high=valid.at(-1).amount;
    return `<div class="pyRead"><b>${cash(median)}</b> median · ${valid.length} facilities · ${cash(valid[0].amount)} to ${cash(high)}</div>
      <div class="scroll" tabindex="0" role="region" aria-label="Contract rates"><table class="pyCompare">
      <thead><tr><th scope="col">Hospital</th><th scope="col">Negotiated rate</th><th scope="col">vs. median</th></tr></thead>
      <tbody>${valid.map(r=>`<tr class="${r.pfi===id?'pyChosen':''}"><th scope="row"><a href="#finance?site=${r.pfi}">${esc(r.name)}</a>${r.pfi===id?' · Selected':''}</th>
      <td><span style="background-size:${100*r.amount/high}% 100%">${cash(r.amount)}</span></td>
      <td>${r.amount>median?'+':''}${(100*(r.amount/median-1)).toFixed(1)}%</td></tr>`).join('')}</tbody></table></div>`;
  }
  function nycBox(box,data,id){
    const r=data.payerRates;
    if(!r){box.innerHTML='<p>NYC rates could not be verified. Reload to retry.</p>';return}
    box.innerHTML=`<div class="inline"><label>Inpatient service<select data-service>${options(r.codes.map((c,i)=>[i,names[i]+' · '+c]),3)}</select></label>
      <label>Commercial plan<select data-plan>${options(r.plans.map((p,i)=>[i,p]),0)}</select></label></div>
      <div data-comparison aria-live="polite"></div>
      <p class="muted">Facility case rates · APR-DRG severity 1 · As of May 1, 2026. Same code and plan label across 11 locations. Each site counts once. Bars start at zero.</p>
      ${ref('https://www.nychealthandhospitals.org/paying-for-your-health-care/facility-charges/','NYC Health + Hospitals files')} · Updated September 5, 2026`;
    const show=()=>{
      const i=+box.querySelector('[data-service]').value,j=+box.querySelector('[data-plan]').value;
      box.querySelector('[data-comparison]').innerHTML=grid(Object.entries(r.sites).map(([pfi,rows])=>({
        pfi,name:data.sites[pfi].name,amount:rows[i][j]/100})),id);
    };
    box.onchange=show;show();
  }
  function dollar(rows,kind,code){
    const hits=rows.filter(r=>r[3]===kind&&r[4]===code&&r[6]===(kind==='CPT'?'outpatient':'inpatient')&&!r[7]&&r[8]==='facility');
    const vals=new Set(hits.map(r=>!r[10]&&!r[11]&&Number(r[9])>0&&Number(r[9])<1e7?Number(r[9]):null));
    return vals.size===1?[...vals][0]:null;
  }
  function stonyBox(box,data,id){
    const groups=Object.entries(campuses).map(([pfi,key])=>[pfi,key,Object.entries(data.lab.tables[key])
      .filter(([k])=>k.endsWith(' | Commercial')).map(([k,v])=>[k.split(' | ')[1],v])]);
    const common=groups[0][2].map(([name])=>name).filter(n=>groups.every(g=>g[2].filter(([k])=>k===n).length===1));
    box.onchange=null;
    box.innerHTML=`<div class="inline"><label>Commercial plan<select data-payer>${options(common.map(n=>[n,n]),'Cigna')}</select></label>
      <label>Code type<select data-kind><option>MS-DRG</option><option>CPT</option></select></label>
      <label>Billing code<input data-code value="470" maxlength="12"></label><button type="button">Compare rates</button></div>
      <div data-comparison aria-live="polite"></div>
      <p class="muted">June 2026 · MS-DRG inpatient or CPT outpatient. Try Cigna MS-DRG 470 (daily rate) or CPT 70551 (per unit). Each plan loads three verified files. Only unmodified facility rows with one positive dollar value qualify. Other rows can have different billing units or contract limits.</p>
      ${groups.map(([pfi,k])=>ref(data.lab.links[k],data.sites[pfi].name)).join(' · ')}`;
    const pick=k=>box.querySelector('[data-'+k+']');
    const status=pick('comparison'),button=box.querySelector('button');
    let token=0;
    box.oninput=()=>{token++;status.textContent='';button.disabled=false};
    button.onclick=async()=>{
      const seq=++token,plan=pick('payer').value,kind=pick('kind').value,code=pick('code').value.trim();
      status.textContent='Verifying the plan files…';button.disabled=true;
      try{
        const items=await Promise.all(groups.map(async([pfi,key,records])=>{
          const ref=records.find(([n])=>n===plan)[1],rows=await AtlasSource.rateFile(ref);
          return {pfi,name:data.sites[pfi].name,amount:dollar(rows,kind,code)};
        }));
        if(seq===token)status.innerHTML=campusGrid(items,id,plan,kind,code);
      }catch{if(seq===token)status.textContent='Could not verify these files. Try again.'}
      finally{if(seq===token)button.disabled=false}
    };
  }
  function campusGrid(items,id,plan,kind,code){
    // The legacy extracts drop contract terms. Compare only independently checked units.
    const unit=plan==='Cigna'&&kind==='MS-DRG'&&code==='470'?'per day of care':
      plan==='Cigna'&&kind==='CPT'&&code==='70551'?'per unit':null;
    if(!unit)return '<p>Individual disclosures only. Billing units or limits may differ, so a comparison is unavailable.</p>'+
      items.map(i=>`<p>${esc(i.name)} · ${i.amount===null?'No unique dollar rate':cash(i.amount)}</p>`).join('');
    return `<p><strong>Rates ${unit}</strong></p>`+grid(items,id)+
      items.filter(i=>i.amount===null).map(i=>`<small>${esc(i.name)} · No unique dollar rate. </small>`).join('');
  }
  function mount(profileEl,priceEl,data,id){
    profileEl.innerHTML=profile(data,id);
    const nyc=!!data.payerRates?.sites[id],stony=!!campuses[id];
    priceEl.innerHTML=`<p><span data-label></span>
      Facility prices use published plan labels independently of the revenue definition. Payments and patient bills can differ. Prices do not set the rate slider.</p>
      <label>Comparison group<select data-cohort><option value="ny">NYC Health + Hospitals</option>
      <option value="sb" ${stony||!data.payerRates?'selected':''}>Stony Brook Medicine</option></select></label>
      <div data-box class="pyBox"></div>`;
    const cohort=priceEl.querySelector('[data-cohort]'),box=priceEl.querySelector('[data-box]');
    cohort.onchange=()=>{
      priceEl.querySelector('[data-label]').textContent=(cohort.value==='ny'?nyc:stony)?'Compare this hospital with other locations in its system.':'Comparison only. '+data.sites[id].name+' is outside this group.';
      box.oninput=null;
      (cohort.value==='ny'?nycBox:stonyBox)(box,data,id);
    };
    cohort.onchange();
  }
  const api={load,lookup,mode,label,share,flags,weights,mount,grid,dollar,profile,campusGrid};
  scope.AtlasPayers=api;
  if(typeof module!=='undefined')module.exports=api;
})(globalThis);
