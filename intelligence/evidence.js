'use strict';
(function(scope){
const AtlasLinks=typeof module!=='undefined'?require('./links.js'):globalThis.AtlasLinks;
  const names={transition:'Prior loss status',logit:'Logistic regression',tree:'Decision tree',
    forest:'Random forest',boost:'Gradient boosting',knn:'50 nearest neighbors',
    pooled:'Partially pooled filing history',blend:'Five-model average'};
  const fmt=(n,d=1)=>n==null?'—':n.toFixed(d).replace('-','−');
  const pct=n=>n==null?'—':fmt(n*100)+'%';
  const signed=(n,d=2)=>(n>0?'+':'')+fmt(n,d);
  const range=(values,d=2)=>values.map(v=>signed(v,d)).join(' to ');
  const sum=(rows,f)=>rows.reduce((s,r)=>s+f(r),0);
  const table=(name,heads,rows)=>`<div class="scroll" tabindex="0" role="region" aria-label="${name}">
    <table><thead><tr>${heads.map(t=>`<th scope="col">${t}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(row=>`<tr>${row.map(cell=>`<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody>
    </table></div>`;
  const stat=(label,value,sub)=>`<div class="stat"><div class="statlabel">${label}</div><strong>${value}</strong><small>${sub}</small></div>`;

  function history(shifts,cert){
    if(!cert||!Object.hasOwn(shifts,cert))return 'A current filing with six uninterrupted years of margins is required. No assessment is available for this selection.';
    const r=shifts[cert];
    if(!r)return 'No split met both review thresholds for this filing.';
    return `The average patient service margin changed by <strong>${signed(r.pp)} pp</strong> between ${r.start}–${r.year-1} and ${r.year}–2024. The split was selected after reviewing the full series.`;
  }

  function chart(folds,key){
    const x=i=>49+72*i;
    const y=p=>180-165*p;
    const series=[f=>f.events/f.margin.n,f=>f.scores[key].mean];
    return `<svg viewBox="0 0 452 211" class="plot" role="img" aria-label="Annual observed decline rates and mean model probabilities. Values in the following table.">
      ${[0,.25,.50,.75,1].map(p=>`<line class="axis" x1="44" x2="436" y1="${y(p)}" y2="${y(p)}"/><text text-anchor="end" x="40" y="${y(p)+4}">${p*100}%</text>`).join('')}
      ${folds.map((f,i)=>`<text x="${x(i)}" y="204" text-anchor="middle">${f.year}</text>`).join('')}
      ${series.map((v,j)=>`<polyline class="${j?'ref':'mark'}" points="${folds.map((f,i)=>x(i)+','+y(v(f))).join(' ')}"/>
        ${folds.map((f,i)=>`<circle cx="${x(i)}" cy="${y(v(f))}" r="4" fill="${j?'#7c79ae':'#006a62'}"/>`).join('')}`).join('')}
      </svg>`;
  }

  function diagnostics(review,key){
    const {folds,scores}=review;
    const current=scores[key];
    const peak=folds.reduce((a,b)=>Math.abs(a.events/a.margin.n-a.scores[key].mean)>=Math.abs(b.events/b.margin.n-b.scores[key].mean)?a:b);
    const annual=folds.map(f=>[f.year,f.train,f.margin.n+' / '+f.eligible,pct(f.events/f.margin.n),
      pct(f.scores[key].mean),fmt(f.scores[key].brier,4),fmt(f.scores[key].auc,3)]);
    return `<div class="grid2"><div>
      <div class="legendrow"><span>Observed</span><span>Mean prediction</span></div>
      ${chart(folds,key)}</div>
      <div><h3>${names[key]}</h3>
      <p>The largest gap was in ${peak.year}. The model predicted ${pct(peak.scores[key].mean)} on average. ${peak.events} of ${peak.margin.n} filings (${pct(peak.events/peak.margin.n)}) showed a decline of at least five points.</p>
      <p><strong>${fmt(current.brier,4)}</strong> pooled Brier score · <strong>${fmt(current.auc,3)}</strong> pooled AUC</p>
      <p class="muted">Lower Brier scores indicate smaller probability errors. AUC measures ranking, with 0.5 indicating chance. Comparing years with different event frequencies can distort pooled rankings.</p>
      </div></div>
      ${table('Annual forecast checks',['Test year','Training rows','Scored / eligible','Observed','Predicted','Brier','AUC'],annual)}
      <details><summary>How well did probability bands match outcomes?</summary>
      ${table('Calibration bands',['Predicted band','Filings','Mean prediction','Observed'],current.bands.map((b,i)=>
        [i*20+'–'+((i+1)*20)+'%',b?.n??0,pct(b?.mean),pct(b?.observed)]))}
      <p class="muted">Lower bounds are inclusive. The last band includes 100%. Empty bands have no rate.</p></details>`;
  }

  function comparisons(r){
    const rows=Object.entries(names).map(([k,label])=>{
      const s=r.scores[k];
      return [label,fmt(s.brier,4),fmt(s.auc,3),k==='transition'?'Reference':signed(s.delta,4),
        k==='transition'?'—':range(s.ci,4)];
    });
    const features=['Latest margin','Previous margin','Log revenue','Log revenue growth'];
    return `<details class="card"><summary>Compare eight models and inspect the decision tree</summary>
      ${table('Paired model comparison',['Model','Brier','Pooled AUC','Brier difference','95% interval'],rows)}
      <p class="muted">Negative differences favor the challenger over prior loss status. Intervals resample whole certificates across years, holding fitted models and shared year shocks fixed. Comparing many models on the same years can exaggerate the apparent advantage of the best one.</p>
      <h3>What influenced the tree in 2024?</h3>
      <p>Mean absolute SHAP contributions show how far each feature moved the depth-three tree’s probabilities on the scored filings, in percentage points.</p>
      ${r.treeMeanAbsPP.map((v,i)=>`<div class="compactline"><span>${features[i]}</span><b>${fmt(v,2)} pp</b></div>`).join('')}
      <p class="muted">The reference group includes all training rows. Correlated inputs can create unrealistic feature combinations. Magnitudes describe this model only and do not identify causes.</p></details>`;
  }

  function intervals(review){
    const {margin:m,folds}=review;
    const row=(label,r)=>[label,r.n,fmt(r.linearMAE,2),fmt(r.carryMAE,2),
      pct(r.hits[0]/r.n),pct(r.hits[1]/r.n),fmt(r.fullWidth[0]),fmt(r.fullWidth[1])];
    const latest=folds.at(-1);
    return `<section class="card"><div class="eyebrow">Next-year margin · Split conformal intervals</div>
      <h2>How often did the ranges hold up?</h2>
      <p>Across all years, the 80% ranges contained ${m.all.hits[0]} of ${m.all.n} results. The 95% ranges contained ${m.all.hits[1]}. In ${latest.year} the linear model missed by ${fmt(latest.margin.linearMAE,2)} percentage points on average, compared with ${fmt(latest.margin.carryMAE,2)} for repeating the prior margin.</p>
      ${table('Forecast errors and coverage',['Revenue or year','Scored','Linear error','Repeat error','80% hit rate','95% hit rate','80% width','95% width'],
        [row('All filings',m.all),row('Below $250M',m.smaller),row('$250M or more',m.larger),...folds.map(f=>row(f.year,f.margin))])}
      <p class="muted">Errors are mean absolute differences. Errors and full widths use percentage points. Groups use prior-year nominal net patient revenue. The paired 95% interval for the overall error difference (linear minus repeat) is ${range(m.all.deltaCI)} pp.</p>
      <p>Each linear fit reserves the two most recent completed years to calibrate its ranges. Repeated filings and changes across years weaken coverage assumptions. These historical checks provide no guarantee for a future hospital.</p></section>`;
  }

  function persistence(rows){
    const end=rows.at(-1);
    return `<details class="card"><summary>How often did deep losses persist?</summary>
      <p>Of ${rows[0].risk} certificates above a −10% service margin in 2010, ${sum(rows,r=>r.events)} later reported two consecutive years at or below −10%. We count the event in the second year. Follow-up ends at the first gap or in 2024.</p>
      <p>Kaplan–Meier estimated that ${pct(end.free)} remained free of this event through 2024. Missing reports or changes of ownership may be related to financial stress, which can bias this estimate.</p>
      ${table('Time to a second consecutive low margin',['Year','At risk','New events','Censored','Event-free','95% interval'],
        rows.map(r=>[r.year,r.risk,r.events,r.censored,pct(r.free),r.ci?r.ci.map(pct).join(' to '):'—']))}
      <p class="muted">This measures a reporting pattern. It does not measure hospital closure or insolvency. At risk counts precede events and censoring in each year.</p></details>`;
  }

  function mount(root,data,id){
    const d=data.evidence;
    if(d?.version!==1||!d.source?.release||(data.release&&data.release!==d.source.release)){
      root.textContent='Research checks are unavailable for this release.';
      return;
    }
    const {core,expanded,review:r,shifts}=d;
    const n=r.margin.all.n;
    root.innerHTML=`<section class="card">
      <div class="eyebrow">New York · 2010–24 · Annual cost reports</div>
      <h2>Does more commercial revenue go with better margins?</h2>
      <p>After accounting for differences between reporting certificates and common changes by year, the historical relationship is uncertain. Both estimates are compatible with gains or losses. <button class="link" data-tab="mix">Compare operating margin results →</button></p>
      <div class="stats">${stat('Narrow commercial share',signed(core.pp)+' pp','95% interval '+range(core.ci)+' pp')}
      ${stat('Broad commercial proxy',signed(expanded.pp)+' pp','95% interval '+range(expanded.ci)+' pp')}
      ${stat('Matched certificate-years',core.n.toLocaleString('en-US'),core.certificates+' current reporting certificates')}</div>
      <p class="muted">Each estimate shows the associated change in patient service margin per 10 percentage points of estimated revenue share. Both use the same filings with identifiable narrow shares. The broader definition adds a mixed category. Intervals allow for repeated filings. Coding shifts, patient mix and changing costs could affect both measures.</p>
      <div class="hint"><strong>Selected certificate · Margin history</strong><p>${AtlasLinks.withheld(id).length?'A financial filing for this site is withheld in at least one year, so no margin history assessment is shown. '+esc(AtlasLinks.note(id)):history(shifts,data.sites[id]?.certificate)}</p>
      <small>We screened ${Object.keys(shifts).length} certificates. A split needs three years on each side, at least five points between averages and at least a 50% reduction in squared error. This descriptive check cannot establish a lasting change or its cause. Several sites may share one filing.</small></div>
      </section>
      <section class="card"><div class="eyebrow">Rolling tests · 2019–24</div><h2>Can we anticipate a five-point decline?</h2>
      <p>Starting with two consecutive margins, each model estimates the probability of a drop of at least five percentage points the following year. We could check ${n.toLocaleString('en-US')} of ${sum(r.folds,f=>f.eligible).toLocaleString('en-US')} eligible forecasts across ${r.certificates} certificates.</p>
      <div class="sigfilters"><label>Compare predictions with outcomes<select data-model-review>
        ${Object.entries(names).map(([k,label])=>`<option value="${k}"${k==='logit'?' selected':''}>${label}</option>`).join('')}
      </select></label></div>
      <div data-diagnostics aria-live="polite"></div></section>
      ${comparisons(r)}${intervals(r)}${persistence(d.survival)}
      <p class="muted">Statewide analyses use New York ICR filings. Only the margin history callout follows the facility selector. Historical tests assume prior reports were available at each forecast date. Publication delays and revisions can affect real-world performance. These models remain under review. <a href="https://github.com/kejjeh/census-explorer/blob/main/docs/platform/EVIDENCE.md">Methods and source checks ↗</a></p>`;
    const picker=root.querySelector('[data-model-review]');
    picker.onchange=()=>{root.querySelector('[data-diagnostics]').innerHTML=diagnostics(r,picker.value);};
    picker.onchange();
  }

  const api={mount,history,diagnostics};
  scope.AtlasEvidence=api;
  if(typeof module!=='undefined')module.exports=api;
})(globalThis);
