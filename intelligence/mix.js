'use strict';
(function(scope){
  const AtlasLinks=typeof module!=='undefined'?require('./links.js'):scope.AtlasLinks;
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const finite=Number.isFinite;
  const fmt=v=>finite(v)?v.toFixed(2).replace('-','−'):'—';
  const pct=v=>finite(v)?fmt(v/100)+'%':'—';
  const pp=v=>finite(v)?fmt(v/100)+' pp':'—';
  const source=(url,label)=>`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`;
  const stat=(k,v,n)=>`<div class="stat"><div class="statlabel">${k}</div><strong>${v}</strong><small>${n}</small></div>`;
  const labels={
    nonprofit:'Nonprofit indemnity',commercial:'For-profit indemnity',selfInsured:'Self-insured',
    mixed:'Other HMO / PHSP',medicare:'Medicare FFS',medicareManaged:'Medicare managed',
    medicaid:'Medicaid FFS',medicaidManaged:'Medicaid managed',essential:'Essential Plan',
    workers:'Workers’ compensation',auto:'No-fault',uninsured:'Uninsured / self-pay',other:'Government, charity & courtesy'
  };
  function flags(data,cert,year=2024){
    const q=data.quality,rows=q?.history[cert]||[],v=rows.find(r=>r[0]===year);
    if(!v||!finite(v[2]))return ['Payer reconciliation unavailable'];
    const out=[],old=rows.find(r=>r[0]===year-1);
    if(!finite(v[1]))out.push('Narrow share unavailable');
    else if(v[2]-v[1]>=1000)out.push('Definitions differ by ≥10 pp');
    if(old&&finite(old[2])&&Math.abs(v[2]-old[2])>=1000)out.push('Broad share shifted ≥10 pp');
    if(old&&finite(old[1])&&finite(v[1])&&Math.abs(v[1]-old[1])>=1000)out.push('Narrow share shifted ≥10 pp');
    if(old&&finite(old[2])&&finite(old[1])!==finite(v[1]))out.push('Narrow coverage changed');
    if(year===2024&&q.signed.includes(cert))out.push('Signed component below zero');
    if([2021,2022].includes(year))out.push('Essential Plan reporting transition');
    return out;
  }
  function adjusted(row,percent){
    if(!row||!finite(row[1])||!finite(row[2])||row[2]<row[1]||!finite(percent)||percent<0||percent>100)return null;
    return row[1]+(row[2]-row[1])*percent/100;
  }
  function plot(rows){
    const x=y=>45+(y-2010)*37,y=v=>180-1.58*v/100;
    const point=(r,i)=>`<circle r="3.5" cx="${x(r[0])}" cy="${y(r[i])}"><title>${r[0]} · ${['','Narrow','Broad','Medicaid','Medicare','Inpatient'][i]} ${pct(r[i])}</title></circle>`;
    return `<svg viewBox="0 0 590 210" role="img" class="plot" aria-label="Commercial shares from 2010 through 2024. The table below provides values and flags.">
      <rect x="${x(2021)-13}" y="14" width="63" height="166" fill="#fff1d8"/>
      ${[0,25,50,75,100].map(v=>`<path d="M45 ${y(v*100)}H568" stroke="#d9e4e8"/><text x="38" text-anchor="end" y="${y(v*100)+4}">${v}%</text>`).join('')}
      ${[2010,2013,2016,2019,2022,2024].map(v=>`<text x="${x(v)}" y="201" text-anchor="middle">${v}</text>`).join('')}
      ${[[2,'#006a62',''],[1,'#6753a4','8,4'],[5,'#b44617','2,5']].map(([i,color,dash])=>{
        let path='',previous=-1;
        for(const r of rows)if(finite(r[i])){
          path+=(r[0]===previous+1?'L':'M')+x(r[0])+' '+y(r[i]);previous=r[0];
        }
        return `<g fill="${color}"><path d="${path}" stroke="${color}" stroke-width="2.5" stroke-dasharray="${dash}" fill="none"/>${rows.filter(r=>finite(r[i])).map(r=>point(r,i)).join('')}</g>`;
      }).join('')}</svg>`;
  }
  const table=(title,headers,rows)=>`<div class="scroll" tabindex="0" role="region" aria-label="${title}"><table><thead><tr>${headers.map(v=>`<th scope="col">${v}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(v=>`<td>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  function composition(q,cert){
    const cells=q.detail[cert];
    if(!cells)return '<p>No 2024 payer breakdown passed reconciliation for this certificate.</p>';
    return `<div class="mix-parts">${q.columns.map((key,i)=>{
      const b=cells[i],kind=i<3?'narrow':i===3?'mixed':'outside';
      return `<div class="mix-row ${kind}"><span>${labels[key]}</span><span class="mix-track"><i style="width:${finite(b)?Math.min(100,Math.max(0,b/100)):0}%"></i></span><b>${pct(b)}</b></div>`;
    }).join('')}</div>
    <p class="muted">The first three categories form narrow commercial. Broad adds the mixed HMO category. Remaining rows are outside both. Components are signed and rounded separately. Blank source fields remain dashes. A negative value means deductions exceed charges.</p>`;
  }
  function exercise(r){
    if(!finite(r?.[1]))return '<p>The narrow component is unavailable. A partial commercial allocation would require an unsupported starting value.</p>';
    if(r[1]===r[2])return '<p>No measurable gap between the two definitions at published precision.</p>';
    return `<label for="mix-weight">Assumed commercial portion of the mixed category</label>
      <div class="mix-control"><input id="mix-weight" type="range" min="0" max="100" step="1" value="100">
      <output id="mix-percent" for="mix-weight">100%</output></div>
      <div class="mix-output"><span>Illustrative share</span><strong id="mix-share" aria-live="polite">${pct(r[2])}</strong></div>
      <p class="muted">0% gives narrow and 100% gives broad. This is a sensitivity test. The filing cannot isolate Child Health Plus. Your assumption applies only here.</p>`;
  }
  function evidence(q){
    const m=q.matched,[n,b]=m.correlations;
    const rows=Object.entries(m.operating).flatMap(([start,values])=>values.map((v,i)=>[start+'–24',i?'Broad':'Narrow',v.n.toLocaleString('en-US'),v.certificates,fmt(v.pp)+' pp',v.ci.map(fmt).join(' to ')]));
    return `<section class="card"><div class="eyebrow">Across reporting certificates</div><h2>Which definition tracks patient mix?</h2>
      <p>Among ${m.common} linked 2024 filings with both definitions, the median narrow share was ${fmt(m.medians[0])}% and the median broad share was ${fmt(m.medians[1])}%. The definitions differed by at least ten percentage points in ${m.sensitive} filings.</p>
      ${table('2024 correlations',['2024 matched observations','Pearson','Spearman'],[['Broad vs. inpatient share',fmt(b[0]),fmt(b[1])],['Narrow vs. inpatient share',fmt(n[0]),fmt(n[1])]])}
      <p class="muted">${m.matched} certificates met the same volume and filing checks. A stronger correlation shows closer co-movement. Different services, rates, definitions and billing periods prevent interpreting this as validation of the revenue percentage.</p>
      <h3>Changes in commercial share and operating margin</h3>
      <p>For a 10 percentage point higher share within a certificate, the table estimates the associated difference in operating margin after common year effects. Each comparison uses the same matched filings for both definitions.</p>
      ${table('Within-certificate operating margin estimates',['Years','Share','Filings','Certificates','Margin difference','95% interval (pp)'],rows)}
      <p class="muted">Equal-weight, full-year reports with at least two eligible observations per certificate. Intervals use certificate-clustered errors. The shorter period begins with mandatory separate Essential Plan reporting. Payer coding, shared ownership, costs and unobserved service changes can influence either estimate. These estimates do not predict the effect of switching patients or contracts.</p>
      <button class="link" data-tab="evidence">Compare with patient service margins →</button></section>`;
  }
  // Years when the certificate's filing covers this site. Other years belong to another hospital.
  const covered=(data,id)=>(data.quality.history[data.sites[id]?.certificate]||[]).filter(r=>AtlasLinks.covers(id,r[0]));
  function csv(data,cert,rows=data.quality.history[cert]){
    return [['Certificate','Year','Narrow percent','Broad proxy percent','Medicaid percent','Medicare percent','SPARCS inpatient percent','Review flags'],
      ...rows.map(r=>[cert,r[0],...r.slice(1).map(v=>finite(v)?(v/100).toFixed(2):''),flags(data,cert,r[0]).join(' | ')])].map(row=>row.join(',')).join('\r\n');
  }
  function mount(root,data,id){
    const cert=data.sites[id]?.certificate,q=data.quality;
    if(q?.version!==1||q.release!==data.release)throw Error('Cannot verify payer analysis.');
    const rows=covered(data,id),r=rows.find(v=>v[0]===2024),note=AtlasLinks.note(id);
    const i=data.commercialMode==='core'?1:2,notes=flags(data,cert);
    if(!rows.length){
      root.innerHTML='<section class="card"><h2>Payer mix unavailable</h2><p>This site has no history linked to a verified reporting certificate. No amount or share is assigned.</p>'+(note?`<p class="muted" id="mix-withheld">${esc(note)}</p>`:'')+'</section>'+evidence(q);return;
    }
    if(data.payerMix?.[cert]&&JSON.stringify(data.payerMix[cert])!==JSON.stringify(r?.slice(1,5)))throw Error('Inconsistent 2024 payer summary.');
    const scopeCount=Object.values(data.sites).filter(v=>v.certificate===cert).length;
    const income=data.icr[2024]?.[cert];
    const detail=rows.slice().reverse().map(v=>[v[0],pct(v[1]),pct(v[2]),pct(v[5]),flags(data,cert,v[0]).join(' · ')||'—']);
    root.innerHTML=`<div class="mix-view">
      <p class="muted">${esc(income?.name||'ICR')} · ${esc(cert)} · ${scopeCount} currently linked site${scopeCount===1?'':'s'} · All services unless indicated</p>
      ${note?`<p class="muted" id="mix-withheld">${esc(note)}</p>`:''}
      <div class="stats">
        ${stat('2024 · '+(i===1?'Narrow commercial':'Broad commercial proxy'),pct(r?.[i]),'Estimated patient revenue exposure')}
        ${stat('Other definition',pct(r?.[3-i]),i===1?'Broad including mixed HMO':'Narrow excluding mixed HMO')}
        ${stat('Definition gap',finite(r?.[1])?pp(r[2]-r[1]):'—','Broad minus narrow')}
        ${stat('Inpatient payer share',pct(r?.[5]),'SPARCS primary payer · discharges')}
      </div>
      ${notes.length?`<div class="hint"><b>Review before comparing</b> · ${notes.join(' · ')}${q.excluded[cert]?' · 2024 check failed ('+esc(q.excluded[cert])+')':''}</div>`:''}
      <div class="widegrid"><section class="card"><div class="eyebrow">2010–24 · current links</div><h2>Revenue exposure and patient volume</h2>
        <div class="mix-legend"><span>Broad</span><span>Narrow</span><span>Inpatient</span></div>${plot(rows)}
        <p>In 2021 separate Essential Plan reporting became optional. It became mandatory in 2022. The shaded band highlights this change. A gap means no eligible observation.</p>
        <p class="muted">Inpatient share counts discharges with Blue Cross/Blue Shield or Private Health Insurance as primary payer. It requires complete public counts at all linked sites, at least 500 stays and positive filing revenue. A stay can repeat.</p>
        <div class="cardtop"><h3>Annual review</h3><button id="mix-csv">Download CSV</button></div>
        <details><summary>Show all ${rows.length} filings and flags</summary>
        ${table('Annual payer sensitivity',['Year','Narrow','Broad','Inpatient','Review'],detail)}
        <p class="muted">A change of at least 10 points in consecutive annual filings prompts review. A change in reporting scope, ownership or coding can move a share without a change in patients.</p></details>
      </section><section class="card"><div class="eyebrow">2024 · definition sensitivity</div><h2>How much of mixed HMO is commercial?</h2>
        <p>New York groups some private plans with Child Health Plus. Including the entire category can overstate commercial exposure. Excluding it can miss commercially insured patients.</p>
        ${exercise(r)}
        <h3>Four questions to keep separate</h3>
        <p><b>Volume</b> counts stays. <b>Revenue</b> weights the services billed after payer allowances. <b>Price</b> requires comparable service and contract terms. <b>Contribution</b> requires attributable costs and collections, unavailable here.</p>
        <button class="link" data-tab="benchmarks">Examine price comparisons →</button>
      </section></div>
      <section class="card"><div class="eyebrow">2024 ICR · Exhibit 46</div><h2>What enters each share?</h2>
      <p>Each available line divides charges less that payer’s allowances by all charges less payer allowances. Remaining adjustments and bad debt are unallocated. These are estimates of revenue exposure. Actual collections can differ.</p>
      ${composition(q,cert)}
      <p class="muted">${source('https://healthweb-back.health.ny.gov/facilities/hospital/rate_setting/instructions/docs/2025-05-27_2024_icr.pdf','NY instructions')} · ${source('https://healthweb-back.health.ny.gov/facilities/hospital/rate_setting/faqs/2022-faqs.htm','Essential Plan transition')} · ${source('https://github.com/Kejjeh/census-explorer/blob/review/atlas-workbench/docs/platform/MIX.md','Methods and coverage')}</p></section>
      ${evidence(q)}</div>`;
    const input=root.querySelector('#mix-weight');
    if(input)input.oninput=()=>{
      root.querySelector('#mix-percent').textContent=input.value+'%';
      root.querySelector('#mix-share').textContent=pct(adjusted(r,+input.value));
    };
    root.querySelector('#mix-csv').onclick=()=>{
      const a=document.createElement('a');
      a.href=URL.createObjectURL(new Blob([csv(data,cert,rows)],{type:'text/csv;charset=utf-8'}));
      a.download='NY-mix-'+cert+'.csv';a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    };
  }
  const api={mount,flags,adjusted,csv,plot,covered};
  scope.AtlasMix=api;
  if(typeof module!=='undefined')module.exports=api;
})(globalThis);
