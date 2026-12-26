'use strict';
globalThis.AtlasSupport=(()=>{
 const AtlasLinks=typeof module!=='undefined'?require('./links.js'):globalThis.AtlasLinks;
 const cache=new WeakMap(),finite=Number.isFinite;
 function history(pack,cert){
   if(!pack?.history?.[cert])return [];
   if(!cache.has(pack))cache.set(pack,new Map());
   const by=cache.get(pack);
   if(!by.has(cert))by.set(cert,pack.history[cert].map(row=>{
     const h=Object.fromEntries(pack.columns.map((k,i)=>[k,row[i]]));
     const days=1+(Date.parse(h.end)-Date.parse(h.start))/86400000;
     return {...h,cert,days,full:days===365||days===366,result:h.net-h.expense};
   }));
   return by.get(cert);
 }
 function screen(h,detail,scope='target',fraction=1,margin=0){
   if(!finite(fraction)||!finite(margin)||!['target','grants'].includes(scope)||!(fraction>=0&&fraction<=1&&margin>=0&&margin<1))throw RangeError('Invalid scenario');
   const revenue=h.net+h.other, grants=detail?.[90];
   // Signed inpatient and outpatient program totals. Never add their parent subtotal.
   const amount=scope==='grants'?grants:((h.year>=2014?detail?.[193]:0)||0)+((h.year>=2016?detail?.[196]:0)||0);
   let reason=h.grantMismatch||h.otherMismatch?'Detail does not reconcile':!(amount>0)?'No positive line identified':
     amount>grants||!finite(grants)?'Outside grant subtotal':'';
   const removed=reason?0:amount*fraction;
   if(!(revenue>0&&revenue>removed))return {...h,revenue,reason:'Invalid revenue',aid:null,removed:null,adjusted:null,gap:null,base:null};
   const adjusted=h.operating-removed;
   const required=h.expense/(1-margin);
   return {...h,revenue,reason,aid:reason?null:amount,removed:reason?null:removed,adjusted,
     gap:Math.max(0,required-(revenue-removed)),base:Math.max(0,required-revenue)};
 }
 const adjacent=(a,b)=>a?.full&&b?.full&&b.year===a.year+1&&Date.parse(b.start)-Date.parse(a.end)===86400000;
 function trend(rows){
   const [a,b,c]=rows.slice(-3);
   if(!adjacent(a,b)||!adjacent(b,c)||[a,b,c].some(r=>r.adjusted==null))return null;
   const slice=[a,b,c];
   return {reported:slice.filter(r=>r.operating<0).length,losses:slice.filter(r=>r.adjusted<0).length,
     floor:Math.min(...slice.map(r=>r.gap)),observed:slice.filter(r=>r.aid!=null).length,mean:slice.reduce((s,r)=>s+r.gap,0)/3};
 }
 function series(d,cert,opts={}){
   const {year=2024,scope='target',fraction=1,margin=0}=opts;
   return history(d.history,cert).filter(h=>h.year<=year).map(h=>{
     const details=d.funding.history[cert]?.find(r=>r[0]===h.year)?.[4];
     const shares=d.quality?.history?.[cert]?.find(r=>r[0]===h.year);
     const bp=shares?.[d.commercialMode==='core'?1:2];
     return {...screen(h,details,scope,fraction,margin),share:finite(bp)&&h.net>0?bp/10000:null};
   });
 }
 function group(r){
   return !r.full||r.adjusted==null?'excluded':r.aid==null?'unknown':r.operating<0?'existing':r.adjusted<0?'cross':'covers';
 }
 function cohort(d,opts={}){
   const rows=[];
   for(const cert of Object.keys(d.history.history)){
     const seq=series(d,cert,opts),r=seq.at(-1);
     if(r?.year!==(opts.year??2024))continue;
     // Open only a site this year's filing covers. Some filers have no current directory site.
     const site=Object.keys(d.sites).find(id=>d.sites[id].certificate===cert&&AtlasLinks.covers(id,r.year));
     rows.push({...r,site,name:d.icr[r.year]?.[cert]?.name||d.sites[site]?.name||cert,group:group(r),trend:trend(seq)});
   }
   return rows.sort((a,b)=>b.gap-a.gap||a.cert.localeCompare(b.cert));
 }
 function totals(rows){
   const tested=rows.filter(r=>['cross','covers','existing'].includes(r.group));
   const sum=key=>tested.reduce((s,r)=>s+r[key],0);
   return {tested,base:sum('base'),gap:sum('gap'),removed:sum('removed'),n:tested.length,
     persistent:tested.filter(r=>r.trend?.losses===3).length,known:tested.filter(r=>r.trend).length};
 }
 // Identity x1*y1 − x0*y0 = Δx × mean(y) + Δy × mean(x).
 const scale=(x,y,u,v)=>(y-x)*(u/x+v/y)/2;
 function bridge(a,b){
   if(!adjacent(a,b))return null;
   const terms=[],delta=k=>b[k]-a[k];
   if([a,b].every(r=>!r.dischargeGap&&r.discharges>0&&r.gross>=r.ipGross&&r.ipGross>0&&r.net>0)){
     const q=r=>r.discharges*r.gross/r.ipGross,vol=scale(q(a),q(b),a.net,b.net);
     terms.push(['Adjusted volume',vol],['Net yield per unit',delta('net')-vol]);
   }else terms.push(['Net patient revenue',delta('net')]);
   if([a,b].every(r=>r.aid!=null))terms.push(['Selected grants',delta('aid')],['Remaining other revenue',delta('other')-delta('aid')]);
   else terms.push(['All other operating revenue',delta('other')]);
   if(a.fte>0&&b.fte>0){
     const staffing=scale(a.fte,b.fte,a.salaries,b.salaries);
     terms.push(['Staffing level',-staffing],['Salary per FTE',staffing-delta('salaries')]);
   }else terms.push(['Salaries',-delta('salaries')]);
   terms.push(['Non-salary service costs',delta('salaries')-delta('serviceCost')],['Expense reconciliation',delta('serviceCost')-delta('expense')]);
   if(Math.abs(terms.reduce((s,t)=>s+t[1],0)-delta('operating'))>.01)throw Error('Operating bridge does not balance');
   return terms;
 }
 function plan(r,margin,{extra=0,rate=0,save=0,cases=0,contribution=0,yieldPerCase=0}={}){
   const rev=r.revenue-(r.removed??0)-extra;
   const proxy=r.share==null?null:r.net*r.share;
   if(!finite(margin)||!(r.expense>0)||!r.full||r.adjusted==null||!(rev>0)||!(margin>=0&&margin<1)||!(extra>=0&&extra<=Math.max(0,r.net-(proxy??0)))||
     (rate>0&&!(proxy>0))||![extra,rate,save,cases,contribution,yieldPerCase].every(x=>finite(x)&&x>=0)||contribution>yieldPerCase||save>1||!Number.isSafeInteger(cases))return null;
   const need=Math.max(0,r.expense-(1-margin)*rev);
   const savings=save*r.expense, price=rate*(proxy??0),volume=cases*contribution;
   const effective=contribution-margin*yieldPerCase;
   const gap=Math.max(0,(r.expense-savings-cases*effective)/(1-margin)-(rev+price));
   if(![price,volume,need,savings,gap].every(finite))return null;
   return {proxy,need,gap,price,savings,volume,threshold:proxy>0?need/(1-margin)/proxy:null,
     cases:effective>0?Math.ceil(need/effective):null,cut:need/r.expense};
 }

 const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
 const usd=x=>finite(x)?(x<0?'−':'')+'$'+Math.abs(Math.round(x)).toLocaleString('en-US'):'—';
 const money=x=>!finite(x)?'—':Math.abs(x)<1e5?usd(x):(x<0?'−':'')+'$'+(Math.abs(x)/1e6).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})+'M';
 const pct=x=>finite(x)?(x*100).toFixed(2)+'%':'—';
 const color=x=>finite(x)?x<0?'negative':'positive':'';
 const line=(k,v)=>`<div class="compactline"><span>${k}</span><b>${v}</b></div>`;
 const stat=(k,v,n)=>`<div class="stat"><span class="statlabel">${k}</span><strong>${v}</strong><small>${n}</small></div>`;
 const labels={tested:'All tested',cross:'Falls below zero',existing:'Already in deficit',covers:'Covers expenses',unknown:'Untested',excluded:'Excluded',all:'All filings'};
 const basis=d=>d.commercialMode==='core'?'Narrow commercial':'Broad commercial proxy';
 const program=o=>o.scope==='target'?'VAP + VAPAP':'Government grants';
 const table=(heads,rows)=>`<div class="scroll" tabindex="0"><table><thead><tr>${heads.map(k=>'<th scope="col">'+k+'</th>').join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
 const choice=(k,label,opts,v)=>`<label>${label}<select id="su-${k}">${Object.entries(opts).map(([key,t])=>`<option value="${key}" ${String(v)===key?'selected':''}>${t}</option>`).join('')}</select></label>`;
 const controls=(o)=>`<div class="su-controls">
   <label>Filing year<select id="su-year">${Array.from({length:15},(_,i)=>`<option ${o.year===2024-i?'selected':''}>${2024-i}</option>`).join('')}</select></label>
   ${choice('scope','Revenue tested',{target:'VAP + VAPAP',grants:'All government grants'},o.scope)}
   ${choice('fraction','Withdraw',{1:'100%',0.75:'75%',0.5:'50%',0.25:'25%',0:'0% · reported'},o.fraction)}
   ${choice('margin','Operating target',{0:'Break-even',0.01:'1% margin',0.02:'2% margin',0.05:'5% margin'},o.margin)}
   <button id="su-reset">Reset</button></div>`;
 function summary(rows,o){
   const {tested,n,base,gap,removed,persistent,known}=totals(rows);
   const count=k=>tested.filter(r=>r.group===k).length;
   return `<section class="card feature"><div class="eyebrow">NY hospital filings · ${o.year} · Operating stress test</div>
     <h2>Which hospitals could still cover expenses?</h2>
     <p>${n?`Removing ${o.fraction*100}% of reported ${program(o)} leaves <strong>${count('covers')} of ${n}</strong> tested certificates at or above operating break-even. <strong>${count('cross')}</strong> fall below zero and <strong>${count('existing')}</strong> already reported losses.`:'No eligible annual disclosures in this scope. Try a later year or the grant subtotal.'}</p>
     ${n?`<div class="su-ribbon" aria-hidden="true">${['covers','cross','existing'].map(k=>`<span style="width:${count(k)*100/n}%"></span>`).join('')}</div><div class="su-key">${['covers','cross','existing'].map(k=>`<span>${count(k)} · ${labels[k]}</span>`).join('')}</div>`:''}
     <small>${rows.length-n} of ${rows.length} certificate filings remain outside this test. ${rows.filter(r=>r.site).length} of ${rows.length} link to a current directory site for ${o.year}. Missing or unreconciled detail cannot establish independence from aid.</small>
   </section><div class="stats">
     ${stat('Annual gap to '+(o.margin?pct(o.margin):'break-even'),money(n?gap:null),n?usd(gap)+' across tested filings':'No tested filings')}
     ${stat('Before withdrawal',money(n?base:null),'Same filings and target')}
     ${stat('Additional annual gap',money(n?gap-base:null),money(n?removed:null)+' removed across filings')}
     ${stat('Three consecutive losses',known?persistent+' / '+known:'—','After observed withdrawals · continuous years')}
   </div>`;
 }
 function budgetText(t,cap){
   if(!t.n)return 'No annual cohort to evaluate.';
   if(!finite(cap)||cap<0)return 'Enter an annual budget in millions to estimate the remaining gap.';
   const cash=cap*1e6;
   return cash>=t.gap?`The assumed ceiling covers this scenario with ${usd(cash-t.gap)} left.`:
    `${usd(t.gap-cash)} remains unfunded. This budget covers ${pct(cash/t.gap)} of modeled need.`;
 }
 const strategies={none:'No changes',price:'5% commercial uplift',cost:'2% lower expenses',both:'Both changes'};
 function intervention(r,o){
   const rate=['price','both'].includes(o.strategy)&&r.share>0 ? .05 : 0;
   const save=['cost','both'].includes(o.strategy) ? .02 : 0;
   return plan(r,o.margin,{rate,save});
 }
 function policy(t,o){
   const complete=t.tested.filter(r=>r.trend?.observed===3);
   const gaps=t.tested.map(r=>intervention(r,o).gap);
   const sum=values=>values.reduce((x,y)=>x+y,0);
   const gap=sum(gaps),retained=sum(t.tested.map(r=>r.aid-r.removed));
   return {gap,retained,total:retained+gap,remaining:gaps.filter(x=>x>0).length,n:t.n,
     missing:t.tested.filter(r=>r.share==null).length,
     complete:complete.length,recurring:complete.filter(r=>r.trend.floor>0).length,
     floor:sum(complete.map(r=>r.trend.floor)),mean:sum(complete.map(r=>r.trend.mean)),latest:sum(complete.map(r=>r.gap))};
 }
 function policyView(t,o,d){
   const p=policy(t,o);
   if(!p.n)return '';
   return `<section class="card">
     <div class="cardtop"><div><div class="eyebrow">Funding envelope · ${t.n} tested certificates</div><h3>How much would still need funding?</h3></div>
     ${choice('strategy','Illustrative changes',strategies,o.strategy)}</div>
     <div class="stats">
       ${stat('Remaining annual gap',money(p.gap),usd(p.gap)+' · '+p.remaining+' gaps remain')}
       ${stat('Reduction in gap',money(t.gap-p.gap),'Across all tested certificates')}
       ${stat('Identified support retained',money(p.retained),'After selected withdrawal')}
       ${stat('Retained plus gap',money(p.total),'If retained amounts stay in place')}
     </div>
     <p class="muted">Changes apply once, at fixed volume, to ${basis(d).toLowerCase()} revenue or total expense. ${p.missing} filings lack a usable share and receive no modeled uplift. Gains above target stay at that hospital. This comparison leaves the filing table and individual exercise unchanged.</p>
     <div class="su-controls hint"><label>New annual funding ceiling ($M)<input type="number" min="0" max="1000000" step="any" placeholder="Enter a ceiling" value="${o.budget}" id="su-budget"></label>
     <div id="su-cap" aria-live="polite"></div></div>
     <small>The ceiling covers the remaining annual gap only. Affordability also depends on appropriations, match requirements, access and other commitments. These are accounting dollars across funding sources, before allocating state or federal shares.</small>
     <h3>What recurred over three years?</h3>
     ${p.complete?`<p>Before illustrative changes, ${p.complete} of ${p.n} filings had eligible amounts in each year from ${o.year-2} to ${o.year}. Of these, <strong>${p.recurring} missed target in all three years</strong>. The smallest shortfall for each certificate sums to <strong>${money(p.floor)}</strong>. This same group averaged ${money(p.mean)} a year and needed ${money(p.latest)} in ${o.year} under this stress test.</p>
     <small>Each minimum can come from a different year. This describes repeated pressure within a selected subset in nominal dollars. Future costs and sustainable appropriations may differ.</small>`:'<p>Three consecutive annual disclosures are unavailable for this group.</p>'}
   </section>`;
 }
 function ledger(rows,filter,cert){
   const t=totals(rows);
   const subset=filter==='tested'?t.tested:rows.filter(r=>filter==='all'||r.group===filter);
   return `<p class="muted">${subset.length} certificates · largest target gaps first. Select a hospital for the drivers and possible remedies below. Group labels use zero operating income even when you choose a higher target.</p>`+
    (subset.length?table(['Filing entity','Status','Reported','Withdrawn','After','Target gap','3y losses','Commercial'],subset.map(r=>{
      const ok=r.full&&r.aid!=null;
      return `<tr class="${cert===r.cert?'active':''}"><td>${r.site?`<button class="link" data-focus="${esc(r.site)}" data-target="support">${esc(r.name)}</button><br><small>${r.cert}</small>`:
        `${esc(r.name)}<br><small>${r.cert} · No current directory site for this filing</small>`}</td>
      <td>${labels[r.group]}${ok?'':'<br><small>'+(r.full?r.reason:'Partial period')+'</small>'}</td>
      <td>${money(r.operating)}</td><td>${money(ok?r.removed:null)}</td>
      <td class="${ok?color(r.adjusted):''}">${money(ok?r.adjusted:null)}</td><td><b>${money(ok?r.gap:null)}</b></td>
      <td>${ok&&r.trend?r.trend.losses+'/3':'—'}</td><td>${pct(r.share)}</td></tr>`;
    }).join('')):'<p>There are no filings in this group.</p>');
 }
 function csv(rows,o,d){
   const head=['year','certificate','name','scope','withdrawal_fraction','target_margin','status','exception','reported_operating_usd','net_income_usd','identified_usd','removed_usd','after_operating_usd','baseline_gap_usd','target_gap_usd','trailing_years_disclosed','trailing_losses','commercial_definition','share','commercial_uplift_alone','expense_reduction_alone','three_year_min_gap_usd','three_year_mean_gap_usd','portfolio_assumptions','portfolio_remaining_gap_usd','identified_retained_usd'];
   const list=rows.map(r=>{
     const ok=r.full&&r.aid!=null,p=ok?plan(r,o.margin):null;
     return [r.year,r.cert,r.name,program(o),o.fraction,o.margin,labels[r.group],r.full?r.reason:'Partial period',r.operating,r.income,r.aid,
       ...[r.removed,r.adjusted,r.base,r.gap,r.trend?.observed,r.trend?.losses].map(v=>ok?v:null),basis(d),r.share,p?.threshold,p?.cut,
       ok&&r.trend?.observed===3?r.trend.floor:null,ok&&r.trend?.observed===3?r.trend.mean:null,
       strategies[o.strategy]||strategies.none,ok?intervention(r,o).gap:null,ok?r.aid-r.removed:null];
   });
   const cell=x=>typeof x==='string'?'"'+(/^\s*[-@=+]/.test(x)?"'":'')+x.replaceAll('"','""')+'"':x??'';
   return [head,...list].map(row=>row.map(cell).join(',')).join('\r\n');
 }
 function exportRows(rows,o,d){
   const a=document.createElement('a');
   a.href=URL.createObjectURL(new Blob([csv(rows,o,d)],{type:'text/csv;charset=utf-8'}));
   a.download='NY-support-'+o.year+'-'+o.scope+'.csv';
   a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
 }
 function drivers(a,r){
   const terms=bridge(a,r);
   if(!terms)return '<p>Two adjacent, full reporting periods are required to decompose changes.</p>';
   const high=Math.max(1,...terms.map(t=>Math.abs(t[1])));
   const move=(x,y)=>finite(x)&&finite(y)?((y-x)*100).toFixed(2)+' pp':'—';
   return `<p class="muted">${a.year} to ${r.year} · contribution to reported operating income. Positive values improve the result.</p>
     ${line('Opening result',usd(a.operating))}
     ${terms.map(([label,value])=>`<div class="su-delta"><span>${label}</span><div aria-hidden="true"><i style="width:${Math.abs(value)*50/high}%;${value<0?'right:50%;background:var(--rust)':'left:50%'}"></i></div><b class="${color(value)}">${money(value)}</b></div>`).join('')}
     ${line('Net change',usd(r.operating-a.operating))}${line('Closing result',usd(r.operating))}
     ${line('Commercial share change',move(a.share,r.share))}
     <details><summary>How to interpret these drivers</summary>
     <p>Adjusted volume uses inpatient discharges scaled by total divided by inpatient gross charges. Net patient revenue per adjusted discharge combines rates, payer mix, coding and acuity. Changes in charge practices can affect both terms. Missing or inconsistent volume leaves revenue unsplit.</p>
     <p>Each two-factor split uses the average of the other factor across both years. Staffing uses reported FTEs. Non-salary service costs include benefits where reported. The reconciliation line connects service costs to total expense. Signed grant changes are separated only where both amounts pass review.</p>
     <p>Commercial share changes can reflect reporting changes, including Essential Plan reporting in 2021–22. Estimating a pure price or mix contribution requires comparable service counts and net payment by payer.</p></details>`;
 }
 function capital(r){
   const ratio=r.currentLiabilities>0&&r.currentAssets>=0&&finite(r.currentAssets)?(r.currentAssets/r.currentLiabilities).toFixed(2)+'×':'—';
   const complete=[r.depreciation,r.capex,r.capitalPrincipal].every(x=>finite(x)&&x>=0)&&r.adjusted!=null&&r.full;
   const residual=complete?r.adjusted+r.depreciation-r.capex-r.capitalPrincipal:null;
   return `${line('Net patient revenue',money(r.net))}${line('Other operating revenue',money(r.other))}
     ${line('Operating expenses',money(r.expense))}${line('Net income incl. nonoperating',money(r.income))}
     ${line('Cash as reported',money(r.cash))}${line('Current ratio',ratio)}${line('Long-term liabilities',money(r.longTerm))}
     ${line('Capital purchases',money(r.capex))}${line('Capital principal',money(r.capitalPrincipal))}
     ${line('Selected interest · memo',money(r.capitalInterest))}${line('Depreciation',money(r.depreciation))}
     ${line('Capital sensitivity',money(residual))}
     <p class="muted">${r.balanceGap?'Balance sheet failed to tie. Affected amounts withheld. ':''}${r.aid==null?'Reported':'Stressed'} operations plus depreciation less purchases and principal. Interest stays in expenses. This rough indicator omits working capital, new borrowing, restricted cash and other flows. Purchases may be irregular.</p>`;
 }

 const levers={extra:'Additional public revenue loss ($M)',rate:'Commercial uplift (%)',save:'Expense reduction (%)',cases:'Added cases',yieldPerCase:'Net revenue per case ($)',contribution:'Contribution per case ($)'};
 const defaults=()=>({year:2024,scope:'target',margin:0,fraction:1,filter:'tested',strategy:'none',budget:'',inputs:{}});
 let state=defaults();
 function action(r,o,input){
   const p=plan(r,o.margin,input);
   if(!p)return '<p role="alert">Check the case count, revenue and cost assumptions. Contribution cannot exceed case revenue. Extra public losses must fit within noncommercial patient revenue and keep total revenue positive.</p>';
   return `<div class="stats">
   ${stat('Residual funding gap',money(p.gap),usd(p.gap)+' per year')}
   ${stat('Commercial uplift alone',pct(p.threshold),money(p.proxy)+' estimated exposure')}
   ${stat('Expense reduction alone',pct(p.cut),money(p.need)+' at fixed revenue')}
   ${stat('Extra cases alone',p.cases==null?'—':p.cases.toLocaleString('en-US'),'At the contribution and target entered')}
   </div><p class="muted">Combined annual effects · ${money(p.price)} price uplift · ${money(p.savings)} savings · ${money(p.volume)} case contribution before margin reserve. Each stand-alone threshold starts before these actions and after any extra withdrawal.</p>`;
 }
 function selected(seq,r,o,d){
   const tr=r.trend;
   const past=seq.slice().reverse();
   const status=!r.full?'Partial period. Annual scenarios withheld.':r.aid==null?r.reason+'. Only the reported result is available for the portfolio test.':labels[r.group]+' after withdrawal of '+usd(r.removed)+'.';
   return `<section class="card" id="su-file">
     <div class="eyebrow">Certificate ${r.cert} · ${r.start} to ${r.end}</div>
     <h2>${esc(r.name)}</h2><p>${status} Reported operating income was <strong>${usd(r.operating)}</strong>.</p>
     <div class="support-path"><button data-tab="disclosures">Audit disclosures →</button><button data-tab="funding">Funding detail →</button><button data-tab="mix">Payer mix →</button><button data-tab="benchmarks">Prices →</button><button data-tab="projection">Five-year plan →</button></div>
     <h3>Is the pressure recurring?</h3>
     <p>${!tr?'Three contiguous full periods are unavailable.':`${tr.reported} of three years had reported losses. Removing the selected amount where disclosed gives <strong>${tr.losses} of three</strong> loss years. Positive eligible amounts were observed in ${tr.observed} of three years. ${tr.observed===3?'The average annual target gap was '+usd(tr.mean)+'. ':''}${tr.losses===3?'Persistent deficits warrant a structural review.':'This pattern alone cannot establish a temporary shock.'}`}</p>
     <div class="su-years" aria-label="Reported operating margins">${seq.map(x=>{
       const m=x.full&&x.revenue>0?x.operating/x.revenue:null;
       return `<div title="${x.year} · ${pct(m)}"><div>${m==null?'':`<i style="height:${Math.min(50,Math.abs(m)*250)}%;${m<0?'top:50%;background:var(--rust)':'bottom:50%'}"></i>`}</div><small>${String(x.year).slice(-2)}</small></div>`;
     }).join('')}</div>
     <small>Reported operating margin · percentage scale capped at ±20%. Blank bars indicate missing or partial periods or zero margin. Use the table for exact figures.</small>
     <details><summary>Review ${seq.length} filings through ${o.year}</summary>
     ${table(['Period','Days','Operating','Margin','Net income',program(o),'After withdrawal','Target gap','Commercial'],past.map(x=>`<tr><td>${x.year}</td><td>${x.days}</td><td>${usd(x.operating)}</td><td>${pct(x.revenue>0?x.operating/x.revenue:null)}</td><td>${usd(x.income)}</td><td>${usd(x.aid)}</td><td>${usd(x.full&&x.aid!=null?x.adjusted:null)}</td><td>${usd(x.full&&x.aid!=null?x.gap:null)}</td><td>${pct(x.share)}</td></tr>`).join(''))}</details>
     </section>
     <div class="widegrid"><section class="card"><div class="eyebrow">Why the result changed</div><h3>Operating income bridge</h3>${drivers(seq.at(-2),r)}</section>
     <section class="card"><div class="eyebrow">Financial capacity</div><h3>Cash, obligations and investment</h3>${capital(r)}</section></div>
     ${!r.full||r.adjusted==null?'':`<section class="card">
     <div class="eyebrow">Single hospital · hypothetical changes</div><h3>What would close the gap?</h3>
     <p>${r.aid==null?'Start from reported operations. Exposure to selected support is unknown.':'Start after the selected withdrawal.'} Target margin ${pct(o.margin)}. ${basis(d)} accounts for ${r.share==null?'an unknown portion':pct(r.share)} of net patient revenue.</p>
     <div class="su-controls su-inputs">${Object.entries(levers).map(([k,label])=>`<label>${label}<input id="su-${k}" type="number" min="0" max="${k==='save'?100:k==='rate'?10000:1e7}" step="${k==='cases'?1:'any'}" value="${o.inputs[k]??0}" ${k==='rate'&&!(r.share>0)?'disabled':''}></label>`).join('')}</div>
     <div id="su-result" aria-live="polite"></div>
     <p>Enter a separate noncommercial amount only if it is already in patient revenue for this filing and period. Leave it at zero when a statement covers a wider organization. Never subtract cash advances, awards or overlapping support.</p>
     <p class="muted">Contribution is revenue less incremental cost per added case. A positive margin target also applies to new revenue. Uplift assumes unchanged activity and full realization across the selected commercial estimate. Expense savings assume no loss in activity or care quality. These are thresholds for discussion. Check workforce capacity, access and clinical constraints before considering an intervention. Inputs affect this certificate only.</p></section>`}`;
 }
 function mount(root,d,id){
   const cert=d.sites[id]?.certificate,o=state;
   if(o.cert!==cert){o.cert=cert;o.inputs={}}
   const rows=cohort(d,o),t=totals(rows),covers=y=>AtlasLinks.covers(id,y);
   // Leave out years when this certificate's filing belongs to another hospital. The portfolio keeps every filing.
   const seq=series(d,cert,o).filter(h=>covers(h.year)),filing=covers(o.year)?rows.find(x=>x.cert===cert):null;
   const r=filing&&{...filing,trend:trend(seq)},active=r?cert:null,note=AtlasLinks.note(id);
   const $=key=>root.querySelector('#su-'+key);
   root.innerHTML=`<div class="su">
     <section class="card"><div class="eyebrow">Sustainability · annual funding needs</div>${controls(o)}
     <p class="muted">${o.scope==='target'?'VAP and VAPAP are targeted access programs. Their separate lines start in 2014 and 2016.':'This wider sensitivity removes the whole government grant subtotal, including routine grants. It replaces the targeted test.'} Other support including directed payments can remain embedded in patient revenue. Neither test establishes solvency.</p></section>
     ${summary(rows,o)}
     <section class="card"><div class="cardtop"><div><div class="eyebrow">Portfolio · one row per certificate</div><h3>Where the gap falls</h3></div>
     <div class="su-controls">${choice('filter','Show',labels,o.filter)}<button id="su-csv">Export all filings ↓</button></div></div>
     <div id="su-table">${ledger(rows,o.filter,active)}</div>
     <p class="muted">Annual need sums positive gaps without netting one hospital’s surplus against another’s loss. Only continuous 365–366 day filings with a positive, reconciled amount enter the test. Three-year counts subtract eligible amounts where reported and otherwise keep the filed result. Select a row to review evidence coverage. The CSV uses the portfolio settings above.</p>
     </section>
     ${policyView(t,o,d)}
     ${r?selected(seq,r,o,d):'<section class="card">No linked filing for the selected hospital and year. Choose another hospital or period.</section>'}
     ${note?`<p class="muted" id="su-withheld">${esc(note)}</p>`:''}
     <p class="muted">NY ICR · annual filings for certificates in the current hospital directory · nominal US dollars. Selected grants are reported accounting amounts. Separate audit evidence may cover other years and entities. <a href="https://github.com/Kejjeh/census-explorer/blob/review/atlas-workbench/docs/platform/SUSTAINABILITY.md">Read the methods and limitations ↗</a></p>
   </div>`;
   for(const key of ['scope','fraction','margin','year'])$(key).onchange=e=>{
     o[key]=key==='scope'?e.target.value:+e.target.value;
     if(key==='year'){o.inputs={};o.filter='tested'}
     mount(root,d,id);$(key).focus({preventScroll:true});
   };
   $('reset').onclick=()=>{state=defaults();mount(root,d,id);$('reset').focus()};
   $('filter').onchange=e=>{$('table').innerHTML=ledger(rows,o.filter=e.target.value,active)};
   $('csv').onclick=()=>exportRows(rows,o,d);
   const budget=()=>{
     o.budget=$('budget').value;
     $('cap').textContent=budgetText(policy(t,o),$('budget').checkValidity()?$('budget').valueAsNumber:NaN);
   };
   if($('budget')){
     $('budget').oninput=budget;budget();
     $('strategy').onchange=e=>{o.strategy=e.target.value;mount(root,d,id);$('strategy').focus({preventScroll:true})};
   }
   $('table').addEventListener('click',e=>{
     const button=e.target.closest('[data-focus]');
     if(button)state.jump=button.dataset.focus;
   });
   if(state.jump===id&&$('file')){
     delete state.jump;
     $('file').setAttribute('tabindex','-1');$('file').focus();$('file').scrollIntoView({block:'start'});
   }
   if($('result')){
     const calc=()=>{
       const args={};
       for(const k of Object.keys(levers)){
         const el=$(k);
         o.inputs[k]=el.disabled?0:el.value;
         args[k]=el.disabled?0:el.checkValidity()&&el.value!==''?el.valueAsNumber:NaN;
       }
       args.extra*=1e6;args.rate/=100;args.save/=100;
       $('result').innerHTML=action(r,o,args);
     };
     for(const k of Object.keys(levers))$(k).oninput=calc;
     calc();
   }
 }
 return {history,screen,series,trend,group,cohort,totals,bridge,plan,policy,budgetText,csv,mount};
})();
if(typeof module!=='undefined')module.exports=globalThis.AtlasSupport;
