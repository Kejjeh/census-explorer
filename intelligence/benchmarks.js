'use strict';
(function(scope){
  const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
  const money=c=>c==null?'Unavailable':fmt.format(c/100);
  const option=(value,text,on)=>`<option value="${esc(value)}" ${on?'selected':''}>${esc(text)}</option>`;
  const anchor=(url,title)=>`<a href="${esc(url)}" rel="noreferrer" target="_blank">${esc(title)}</a>`;
  const card=(title,content)=>`<div class="bmMetric"><small>${title}</small><strong>${content}</strong></div>`;
  const table=(name,columns,rows)=>`<div class="scroll" role="region" aria-label="${esc(name)}" tabindex="0">
    <table><thead><tr>${columns.map(x=>`<th scope="col">${x}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
  const documents='https://github.com/Kejjeh/census-explorer/blob/review/atlas-workbench/docs/platform/PRICE_BENCHMARKS.md';
  const cms='https://data.cms.gov/provider-summary-by-type-of-service/medicare-inpatient-hospitals/medicare-inpatient-hospitals-by-provider-and-service';
  const nyc='https://www.nychealthandhospitals.org/paying-for-your-health-care/facility-charges/';
  const campuses={'245':'prices','889':'prices_southampton','891':'prices_eastern'};
  function quantile(sorted,p){
    if(!sorted.length)return null;
    const t=(sorted.length-1)*p,i=Math.floor(t);
    return sorted[i]+(t-i)*(sorted[Math.ceil(t)]-sorted[i]);
  }
  function distribution(values,selected){
    const a=values.filter(Number.isFinite).sort((x,y)=>x-y);
    const percentile=a.length>=5&&a.includes(selected)?
      100*a.reduce((s,v)=>s+(v<selected?1:v===selected?.5:0),0)/a.length:null;
    return {n:a.length,median:quantile(a,.5),low:quantile(a,.25),high:quantile(a,.75),percentile};
  }
  function regions(sites){
    const groups=new Map();
    for(const {ccn,county} of Object.values(sites)){
      if(!ccn)continue;
      const area=!county?'':['Bronx','Kings','New York','Queens','Richmond'].includes(county)?'New York City':
        ['Suffolk','Nassau'].includes(county)?'Long Island':'Other NY counties';
      groups.set(ccn,!groups.has(ccn)||groups.get(ccn)===area?area:'');
    }
    return groups;
  }
  function serviceSelect(b,attr,start){
    return `<label>Inpatient MS-DRG<select data-${attr}>${b.codes.map(k=>option(k,k+' · '+b.labels[k],k===start)).join('')}</select></label>`;
  }
  function claims(data,id,code,index,local){
    const b=data.benchmarks,ccn=data.sites[id].ccn,byRegion=regions(data.sites),area=byRegion.get(ccn);
    const group=Object.entries(b.providers).filter(([key,rows])=>rows[code]&&(!local||area&&byRegion.get(key)===area));
    const own=b.providers[ccn]?.[code],cost=own?.[index];
    const dist=distribution(group.map(([,rows])=>rows[code][index]),cost);
    const bound=Math.max(1,...group.map(([,rows])=>rows[code][index]));
    const pct=v=>100*v/bound;
    const label=local?esc(area):'New York State';
    return `<p><b>${label} · ${dist.n} reporting providers</b> for MS-DRG ${esc(code)}. ${ccn?'Selected provider '+esc(ccn)+'.':'No verified provider ID.'}
      ${own?own[0].toLocaleString('en-US')+' published discharges for the selected provider.':'No comparable record for this selection. Missing or suppressed counts are unknown.'}</p>
      <div class="bmMetrics">${card('Provider average',money(cost))}${card('Peer median',money(dist.median))}
      ${card('Provider percentile',dist.percentile===null?'Unavailable':dist.percentile.toFixed(1)+'%')}</div>
      ${dist.n?`<div class="bmBand" aria-hidden="true"><div class="bmAxis"><span>$0</span><span>${money(bound)}</span></div>
      <div class="bmTrack"><span style="left:${pct(dist.low)}%;width:${pct(dist.high-dist.low)}%"></span>
      <i style="left:${pct(dist.median)}%"></i>${own?`<b style="left:${pct(cost)}%"></b>`:''}</div></div>
      <p class="muted">Shading marks the middle half, ${money(dist.low)} to ${money(dist.high)}. The line marks the median.${own?' The dark dot marks the selected provider.':''}</p>`:''}
      <details><summary>Compare payments and discharge counts</summary>
      ${table('Provider payments',['Provider ID','Discharges','Average total','Medicare only'],group
        .sort((a,c)=>c[1][code][index]-a[1][code][index]).map(([key,rows])=>{
          const [n,total,program]=rows[code];
          const sites=Object.values(data.sites).filter(s=>s.ccn===key);
          return `<tr class="${key===ccn?'bmActive':''}"><th scope="row">${esc(key)}${key===ccn?' · Selected':''}
          <small>${sites.map(s=>esc(s.name)).join(' / ')||'Outside the hospital crosswalk'}</small></th>
          <td>${n}</td><td>${money(total)}</td><td>${money(program)}</td></tr>`;
        }))}
      </details>`;
  }
  function basket(r,plan){
    if(!r||r.codes.length!==10||r.plans.length!==6||Object.keys(r.sites).length!==11)return [];
    const rows=Object.entries(r.sites);
    if(rows.some(([,matrix])=>matrix.length!==r.codes.length||matrix.some(a=>a.length!==r.plans.length||
        a.some(v=>!Number.isSafeInteger(v)||v<=0))))return [];
    const keys=r.codes.flatMap((_,i)=>r.plans.flatMap((_,j)=>plan===-1||plan===j?[[i,j]]:[]));
    if(!keys.length)return [];
    const medians=keys.map(([i,j])=>distribution(rows.map(([,m])=>m[i][j])).median);
    return rows.map(([pfi,m])=>{
      const rel=keys.map(([i,j],k)=>m[i][j]/medians[k]);
      const score=100*Math.exp(rel.reduce((s,v)=>s+Math.log(v),0)/rel.length);
      return {pfi,score,n:rel.length};
    }).sort((a,b)=>b.score-a.score);
  }
  function nycPanel(data,id,plan){
    const rows=basket(data.payerRates,plan);
    if(!rows.length)return '<p>The complete verified basket is unavailable.</p>';
    const own=rows.find(x=>x.pfi===id);
    const d=distribution(rows.map(x=>x.score),own?.score);
    return `<p>${rows.length} locations · ${rows[0].n} matched rates per location. ${own?
      'Selected location at the '+d.percentile.toFixed(1)+' percentile within this system.':
      'The selected hospital is outside this comparison.'}</p>
      <p>Middle half of index values <b>${d.low.toFixed(1)} to ${d.high.toFixed(1)}</b>. Highest divided by lowest <b>${(rows[0].score/rows.at(-1).score).toFixed(2)}×</b>.</p>
      <div class="bmRanks">${rows.map(r=>`<div class="bmRank ${r.pfi===id?'bmActive':''}">
        <a href="#benchmarks?site=${r.pfi}">${esc(data.sites[r.pfi].name)}${r.pfi===id?' · Selected':''}</a>
        <span aria-hidden="true"><i style="width:${100*r.score/rows[0].score}%"></i><b style="left:${10000/rows[0].score}%"></b></span>
        <strong>${r.score.toFixed(1)}</strong></div>`).join('')}</div>`;
  }
  function rates(data,site,code){
    const c=data.contracts;
    if(!c||c.release!==data.release)return data.benchmarks.contracts[site]?.[code];
    const row=c.inpatient[site]?.[code];
    if(!row||row.length<3||row.length%2===0||!(row[0]===null||Number.isSafeInteger(row[0])&&row[0]>0))return;
    const out={};
    for(let k=1;k<row.length;k+=2){
      const label=c.plans[row[k]],amount=row[k+1];
      if(!label||Object.hasOwn(out,label)||!Number.isSafeInteger(amount)||amount<=0)return;
      out[label]=amount;
    }
    return [row[0],out];
  }
  function assumption(raw){
    return /^(0|[1-9][0-9]{0,8})(\.[0-9]{1,2})?$/.test(raw)?Math.round(Number(raw)*100):null;
  }
  function contractPanel(data,site,code,cost=''){
    const record=rates(data,site,code);
    if(!record)return '<p>No verified contract for this selection.</p>';
    const [ref,entries]=record,expense=assumption(cost);
    const pairs=Object.entries(entries);
    return `<p>${esc(data.sites[site].name)} · June ${site==='889'?'17':'10'}, 2026 · MS-DRG ${esc(code)}.
      ${ref?'Medicare-linked reference <b>'+money(ref)+'</b>.':'A matching reference could not be confirmed. Ratios are withheld.'}</p>
      ${table('Commercial case rates',['Commercial label','Facility case rate','Relative to reference','Assumed contribution per case'],
        pairs.map(([plan,value])=>`<tr><th scope="row">${esc(plan)}</th><td>${money(value)}</td>
          <td>${ref?(value/ref).toFixed(2)+'×':'Unavailable'}</td><td>${expense===null?'—':money(value-expense)}</td></tr>`))}
      <p>${expense!==null?'To cover assumed variable costs, each case must return '+money(expense)+'. '+pairs.filter(([,v])=>v>=expense).length+' of '+pairs.length+' posted amounts reach that level.':
        cost?'Enter a nonnegative dollar amount up to $999,999,999.99, with at most two decimal places.':'Enter a variable cost to calculate contribution.'}</p>
      <p class="muted">Assumes the posted rate is fully realized. Contribution equals that amount less one assumed variable cost for the same case across plans. Fixed costs, overhead, outliers, uncompensated balances and settlement differences can change the financial result. Actual contribution is unknown.</p>
      ${anchor(data.lab.links[campuses[site]],'Hospital price disclosures')}`;
  }
  function selection(pack,pair){
    const [plan,method]=pair.split('-').map(Number);
    return pack.outpatient.filter(r=>r[2]===plan&&r[3]===method);
  }
  function opIndex(pack,pair){
    const rows=selection(pack,pair);
    if(!rows.length||new Set(rows.map(r=>r[0]+':'+r[1])).size!==rows.length||
        rows.some(r=>r.length!==7||r.slice(4).some(x=>!Number.isSafeInteger(x)||x<=0)))return [];
    return pack.sites.map((site,i)=>{
      const logs=rows.map(r=>Math.log(r[4+i]/distribution(r.slice(4)).median));
      return {site,n:rows.length,score:100*Math.exp(logs.reduce((x,y)=>x+y)/rows.length)};
    });
  }
  function outpatient(data,id){
    const c=data.contracts;
    if(!c||c.release!==data.release)return '';
    const pairs=[...new Set(c.outpatient.map(r=>r[2]+'-'+r[3]))].sort((a,b)=>selection(c,b).length-selection(c,a).length);
    return `<section class="card"><div class="eyebrow">Stony Brook · June 2026 · Outpatient</div>
      <h2>What does the same outpatient service cost at each campus?</h2>
      <p>${c.sites.includes(id)?'The selected campus is highlighted.':'This comparison covers three Stony Brook campuses only.'}
      Compare ${(c.outpatient.length*3).toLocaleString('en-US')} posted amounts across ${new Set(c.outpatient.map(r=>r[0])).size} CPT codes.
      A match requires the same service description, revenue code, commercial product label and payment method.</p>
      <div class="inline"><label>Plan and payment method<select data-op-plan>${pairs.map((pair,i)=>{
        const [p,m]=pair.split('-').map(Number);
        return option(pair,c.plans[p]+' · '+c.methods[m]+' · '+selection(c,pair).length+' services',i===0);
      }).join('')}</select></label>
      <label>Service and revenue code<select data-op-service></select></label></div>
      <div data-op-values aria-live="polite"></div>
      <p class="muted">The basket index weights every matching service for the selected product and method equally. Each price is divided by the three-campus median for that service. An index of 100 means parity on a geometric average basis. Changing products changes the basket. The files are seven days apart and share a system. Identical product labels can still mask differences in network or contract terms.</p>
      <p class="muted">Use these amounts to study posted prices. Neither case rates nor fee schedules identify an individual’s out-of-pocket cost.</p></section>`;
  }
  function opPanel(data,id,pair,key){
    const c=data.contracts;
    const row=selection(c,pair).find(r=>r[0]+':'+r[1]===key);
    const indices=opIndex(c,pair);
    if(!row||!indices.length)return '<p>No complete matched basket.</p>';
    const med=distribution(row.slice(4)).median;
    return `<p>CPT ${esc(row[0])} · Revenue code ${esc(row[1])} · Median ${money(med)} · ${indices[0].n} services in this basket</p>
      ${table('Three-campus posted prices',['Campus and source','Posted amount','vs. median','Basket index'],indices.map(({site,score},j)=>
        `<tr class="${site===id?'bmActive':''}"><th scope="row">${anchor(data.lab.links[campuses[site]],data.sites[site].name)}<small>June ${site==='889'?'17':'10'}, 2026</small></th>
        <td>${money(row[4+j])}</td><td>${(row[4+j]/med).toFixed(2)}×</td><td>${score.toFixed(1)}</td></tr>`))}`;
  }
  function profile(data,id){
    const b=data.benchmarks,cert=data.sites[id].certificate,v=b.realization[cert];
    if(!v)return '<p>This site has no reconciled filing for the comparison.</p>';
    const asCents=x=>x==null?'Unavailable':(x/100).toFixed(2)+'¢';
    const values=Object.values(b.realization);
    const rows=[['core','Narrow commercial',v[0],values.map(row=>row[0])],
      ['medicare','Medicare excluding managed care',v[1],values.map(row=>row[1])]];
    const broad=data.contracts?.release===data.release?data.contracts?.broad:null;
    if(broad)rows.unshift(['expanded','Broad commercial proxy',broad[cert],Object.values(broad)]);
    const mode=scope.AtlasPayers?.mode?.(data)||data.commercialMode||'expanded';
    return `<p>All services under certificate <b>${esc(cert)}</b>. Each figure shows how much remains from $1 of charges after that payer’s allowances.</p>
    ${table('Charge realization',['Payer category','Per dollar','NY median','Filings'],rows.map(([key,name,value,peers])=>{
      const dist=distribution(peers,value);
      return `<tr class="${mode===key?'bmActive':''}"><th scope="row">${name}${key===mode?' · Selected':''}</th><td>${asCents(value)}</td><td>${asCents(dist.median)}</td><td>${dist.n}</td></tr>`;
    }))}
    <p class="muted">Narrow includes indemnity and self-insured categories. Broad adds HMO/PHSP Other, which can include Child Health Plus. Compare these definitions separately. The denominator here is each payer group’s own billed charges. Shared adjustments and bad debt come later. Charge schedules, services and patient populations differ. These measures cannot establish contract prices, cost coverage or cash collections.</p>
    ${anchor(data.icrSources[2024],'Audited NY ICR · Exhibit 46')}`;
  }
  function mount(root,data,id){
    const b=data.benchmarks,site=data.sites[id];
    if(!b||b.release!==data.release){
      root.innerHTML='<section class="card"><h2>Price benchmarks unavailable</h2><p>Reload to verify this release.</p></section>';return;
    }
    const area=regions(data.sites).get(site.ccn),initial=b.contracts[id]?id:'245';
    const c=data.contracts?.release===data.release?data.contracts:null;
    const cellCount=c?Object.values(c.inpatient).flatMap(m=>Object.values(m)).reduce((s,r)=>s+(r.length-1)/2,0):null;
    const first=b.codes.find(k=>b.providers[site.ccn]?.[k])||b.codes[0];
    root.innerHTML=`<div class="bm">
    <section class="card"><div class="eyebrow">Original Medicare · 2024 · Inpatient</div><h2>What did providers receive for the same service?</h2>
    <p>The provider ID can cover multiple campuses. Total payments include Medicare, beneficiary liability and third-party payments.</p>
    ${serviceSelect(b,'claims-code',first)}
    <div class="inline"><label>Payment basis<select data-basis><option value="1">Total per discharge</option><option value="2">Medicare only</option></select></label>
    <label>Comparison area<select data-area><option value="">New York State</option>${area?option(area,area,false):''}</select></label></div>
    <div data-claims aria-live="polite"></div>
    <p class="muted">Each reporting provider counts once, including the selection. Percentiles split ties and require five providers. Regions use linked campuses in one area only. Statewide results include unlinked providers. Teaching payments, local costs and case complexity can differ within a code.</p>
    ${anchor(cms,'CMS inpatient data')} · ${b.claims.selected.toLocaleString('en-US')} of ${b.claims.groups.toLocaleString('en-US')} NY groups across ${b.codes.length} codes.
    <a href="#markets?site=${id}">Explore destination concentration</a></section>
    <section class="card"><div class="eyebrow">NYC Health + Hospitals · May 2026</div><h2>Commercial price index</h2>
    <p>Every hospital contributes the same ten inpatient APR-DRGs at severity 1. An index of 110 means prices average 10% above the matched benchmarks.</p>
    ${data.payerRates?`<label>Commercial plan<select data-basket><option value="-1">All six plan labels</option>
    ${data.payerRates.plans.map((p,j)=>option(j,p,false)).join('')}</select></label>`:''}
    <div data-nyc aria-live="polite"></div>
    <p class="muted">The vertical mark is 100. Each case rate is divided by the median for its exact plan and code. The geometric mean gives each combination equal weight. Labels can share terms and sites can share owners. This index measures published rates within one system.</p>
    ${anchor(nyc,'NYC Health + Hospitals files')} · <a href="#finance?site=${id}">Compare individual contracts</a></section>
    <section class="card"><div class="eyebrow">Stony Brook Medicine · June 2026</div><h2>Commercial cases against a Medicare-linked reference</h2>
    <p>${b.contracts[id]?'Showing the selected campus initially.':'The selected hospital is outside this system.'} Compare posted inpatient facility dollars for one campus, date and MS-DRG. The reference requires three Medicare Advantage disclosures agreeing on a dollar value and specifying 100% of Medicare reimbursement.</p>
    <label>Campus<select data-campus>${Object.keys(b.contracts).map(k=>option(k,data.sites[k].name,k===initial)).join('')}</select></label>
    ${c?`<p><b>${cellCount.toLocaleString('en-US')} posted case rates</b> · ${new Set(Object.values(c.inpatient).flatMap(m=>Object.keys(m))).size} MS-DRGs across three campuses. Choose a campus first, then an exact code. Published amounts can include services with no local volume.</p>`:''}
    <div class="inline"><label>MS-DRG for this campus<select data-contract-code></select></label>
    <label>Variable cost per case ($)<input type="number" placeholder="Optional assumption" min="0" step="0.01" max="999999999.99" data-case-cost></label></div>
    <div data-contract aria-live="polite"></div>
    <p class="muted">The reference is a contractual proxy. Actual Medicare payments, outliers and final settlement terms can differ. Only explicit commercial case rates qualify. Daily rates, conditional terms and formulas are excluded. The 2024 claims above never enter these ratios.</p></section>
    ${outpatient(data,id)}
    <section class="card"><div class="eyebrow">NY reporting certificates · 2024</div><h2>How much of each billed dollar remains?</h2>
    ${profile(data,id)}</section>
    <p>${anchor(documents,'Benchmark methods, coverage and exclusions')} · ${anchor(documents.replace('PRICE_BENCHMARKS.md','CONTRACTS.md'),'Commercial rate matching')}</p></div>`;
    const get=key=>root.querySelector('[data-'+key+']');
    const update=(keys,output,fn)=>{
      const show=()=>{get(output).innerHTML=fn(...keys.map(k=>get(k)?.value))};
      keys.forEach(k=>{if(get(k))get(k).onchange=show});
      show();
    };
    update(['claims-code','basis','area'],'claims',(code,index,local)=>claims(data,id,code,+index,!!local));
    update(['basket'],'nyc',v=>nycPanel(data,id,+v));
    const cost=get('case-cost'),campus=get('campus'),code=get('contract-code');
    function show(){get('contract').innerHTML=contractPanel(data,campus.value,code.value,cost.value)}
    function reset(){cost.value='';show()}
    function changeCampus(){
      const codes=Object.keys((c?.inpatient||b.contracts)[campus.value]||{}).sort();
      const chosen=codes.includes(code.value)?code.value:codes.includes('470')?'470':codes[0];
      code.innerHTML=codes.map(k=>option(k,'MS-DRG '+k,k===chosen)).join('');
      reset();
    }
    campus.onchange=changeCampus;code.onchange=reset;cost.oninput=show;changeCampus();
    if(c){
      const pair=get('op-plan'),svc=get('op-service');
      const display=()=>{get('op-values').innerHTML=opPanel(data,id,pair.value,svc.value)};
      pair.onchange=()=>{
        const rows=selection(c,pair.value);
        const keep=svc.value;
        svc.innerHTML=rows.map(([k,r])=>option(k+':'+r,'CPT '+k+' · RC '+r,k+':'+r===keep)).join('');
        display();
      };
      svc.onchange=display;pair.onchange();
    }
  }
  const api={mount,distribution,regions,basket,claims,contractPanel,profile,nycPanel,assumption,rates,opIndex,opPanel};
  scope.AtlasBenchmarks=api;
  if(typeof module!=='undefined')module.exports=api;
})(globalThis);
