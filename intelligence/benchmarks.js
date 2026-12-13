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
          <small>${sites.map(s=>esc(s.name)).join(' / ')||'Outside the Atlas crosswalk'}</small></th>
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
  function contractPanel(data,site,code){
    const b=data.benchmarks,record=b.contracts[site]?.[code];
    if(!record)return '<p>No verified contract for this selection.</p>';
    const [ref,rates]=record;
    return `<p>${esc(data.sites[site].name)} · June ${site==='889'?'17':'10'}, 2026 · MS-DRG ${esc(code)}.
      ${ref?'Medicare-linked reference <b>'+money(ref)+'</b>.':'A matching reference could not be confirmed. Ratios are withheld.'}</p>
      ${table('Commercial case rates',['Commercial label','Facility case rate','Relative to reference'],
        Object.entries(rates).map(([plan,value])=>`<tr><th scope="row">${esc(plan)}</th><td>${money(value)}</td>
          <td>${ref?(value/ref).toFixed(2)+'×':'Unavailable'}</td></tr>`))}
      ${anchor(data.lab.links[campuses[site]],'Hospital price disclosures')}`;
  }
  function profile(data,id){
    const b=data.benchmarks,cert=data.sites[id].certificate,v=b.realization[cert];
    if(!v)return '<p>This site has no reconciled filing for the comparison.</p>';
    const asCents=x=>x==null?'Unavailable':(x/100).toFixed(2)+'¢';
    return `<p>All services under certificate <b>${esc(cert)}</b>. Each figure shows how much remains from $1 of charges after that payer’s allowances.</p>
    ${table('Charge realization',['Payer category','Per dollar','NY median','Filings'],['Core commercial','Medicare excluding managed care'].map((name,i)=>{
      const dist=distribution(Object.values(b.realization).map(row=>row[i]),v[i]);
      return `<tr><th scope="row">${name}</th><td>${asCents(v[i])}</td><td>${asCents(dist.median)}</td><td>${dist.n}</td></tr>`;
    }))}
    <p class="muted">Core includes indemnity and self-insured categories. Charge schedules, services and patient populations differ. These accounting estimates precede shared adjustments and bad debt. They cannot measure relative contract prices or cash collections.</p>
    ${anchor(data.icrSources[2024],'Audited NY ICR · Exhibit 46')}`;
  }
  function mount(root,data,id){
    const b=data.benchmarks,site=data.sites[id];
    if(!b||b.release!==data.release){
      root.innerHTML='<section class="card"><h2>Price benchmarks unavailable</h2><p>Reload to verify this release.</p></section>';return;
    }
    const area=regions(data.sites).get(site.ccn),initial=b.contracts[id]?id:'245';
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
    ${serviceSelect(b,'contract-code','470')}
    <div data-contract aria-live="polite"></div>
    <p class="muted">The reference is a contractual proxy. Actual Medicare payments, outliers and final settlement terms can differ. Only explicit commercial case rates qualify. Daily rates, conditional terms and formulas are excluded. The 2024 claims above never enter these ratios.</p></section>
    <section class="card"><div class="eyebrow">NY reporting certificates · 2024</div><h2>How much of each billed dollar remains?</h2>
    ${profile(data,id)}</section>
    <p>${anchor(documents,'Benchmark methods, coverage and exclusions')}</p></div>`;
    const get=key=>root.querySelector('[data-'+key+']');
    const update=(keys,output,fn)=>{
      const show=()=>{get(output).innerHTML=fn(...keys.map(k=>get(k)?.value))};
      keys.forEach(k=>{if(get(k))get(k).onchange=show});
      show();
    };
    update(['claims-code','basis','area'],'claims',(code,index,local)=>claims(data,id,code,+index,!!local));
    update(['basket'],'nyc',v=>nycPanel(data,id,+v));
    update(['campus','contract-code'],'contract',(s,code)=>contractPanel(data,s,code));
  }
  const api={mount,distribution,regions,basket,claims,contractPanel,profile,nycPanel};
  scope.AtlasBenchmarks=api;
  if(typeof module!=='undefined')module.exports=api;
})(globalThis);
