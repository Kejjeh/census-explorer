'use strict';
// Values are at certificate grain. Use the selected site only as a lookup key.
(function(){
 const is=Number.isFinite;
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const num=(v,d=0)=>is(v)?v.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
 const usd=v=>is(v)?(v<0?'−':'')+'$'+num(Math.abs(v)):'—';
 const cash=v=>!is(v)?'—':Math.abs(v)<1e6?usd(v):(v<0?'−':'')+'$'+
   (Math.abs(v)>=1e9?num(Math.abs(v)/1e9,2)+'B':num(Math.abs(v)/1e6,1)+'M');
 const rat=(x,y)=>is(x)&&is(y)&&y>0?x/y:null;
 const pct=x=>is(x)?num(x*100,1)+'%':'—';
 const sign=x=>x<0?'negative':x>0?'positive':'';
 const row=(label,value)=>`<div class="compactline"><span>${label}</span><b>${value}</b></div>`;
 const amount=(label,v)=>row(label,usd(v));
 const card=(tag,title,body)=>`<section class="card"><p class="eyebrow">${tag}</p><h2>${title}</h2>${body}</section>`;
 const muted=t=>`<p class="muted">${t}</p>`;
 const stat=(label,v,help)=>`<div class="stat"><div class="statlabel">${label}</div><strong>${v}</strong><small>${help}</small></div>`;
 const output=a=>a.discharges*rat(a.gross,a.ipGross);
 const salaryShare=a=>rat(a.salaries,a.serviceCost);
 const current=a=>a.currentAssets>=0?rat(a.currentAssets,a.currentLiabilities):null;
 const opMargin=a=>rat(a.operating,a.net+a.other);
 function valid(a,f){
   return !!a&&!!f&&['gross','net','expense','result','assets','liabilities'].every(k=>Number.isSafeInteger(a[k])&&a[k]===f[k])&&
    a.net===a.gross-a.allowances&&a.result===a.net-a.expense&&a.operating===a.result+a.other&&
    a.income===a.operating+a.nonOperating&&a.assets===a.liabilities+a.fundBalance&&
    a.liabilities===a.currentLiabilities+a.longTerm&&a.salaries+(a.fringe??0)+a.serviceOther===a.serviceCost&&
    a.other===['grants','investment','unrealized','gifts','phe','otherResidual'].reduce((sum,k)=>sum+(a[k]??0),0)&&
    a.ipGross>0&&a.discharges>0&&a.expense>0&&a.serviceCost>0&&a.net>0;
 }
 function bridge(a){
   // Start at the patient result. Large gross charges would hide the smaller steps.
   const steps=[
     ['Patient service result',0,a.result,true],
     ['Other revenue',a.result,a.operating,false],
     ['Operating income',0,a.operating,true],
     ['Other expenses & gains',a.operating,a.income,false],
     ['Net income',0,a.income,true]
   ];
   const low=Math.min(0,a.result,a.operating,a.income),high=Math.max(0,a.result,a.operating,a.income);
   const x=n=>100*(n-low)/(high-low||1);
   const rows=steps.map(([label,start,end,total],i)=>{
     const value=end-start;
     const left=x(Math.min(start,end)),width=100*Math.abs(value)/(high-low||1);
     const plus=!total&&value>0?'+':'';
     return `<div class="ac-step ${total?'ac-total':''}">
       <span>${label}</span><div class="ac-track" aria-hidden="true">
       <i class="ac-zero" style="left:${x(0)}%"></i>
       <i class="ac-fill ${total?'ac-sum':value<0?'ac-down':'ac-up'}" style="left:${left}%;width:${width}%"></i>
       ${i<4?`<i class="ac-guide" style="left:${x(end)}%"></i>`:''}</div>
       <span class="ac-amount ${sign(value)}">${plus}${usd(value)}</span></div>`;
   }).join('');
   const text=a.result<0&&a.operating>=0?'Other revenue covered the patient service loss.':
      a.result<0&&a.operating<0?'Operations recorded a loss after other revenue.':
      a.operating<0?'Other revenue brought operations below break-even.':'Patient services and operations both broke even or better.';
   return card('Exhibit 26A · USD','From patient services to net income',
     `<p>${text} ${a.income<0?'The filing ended with a net loss.':a.income>0?'The filing ended with a surplus.':'The filing broke even.'}</p>
     <div class="ac-bridge">${rows}</div>`+
     muted('The solid vertical line marks zero. <span class="ac-guide-text">Dashed lines carry the balance forward. </span> Other expenses and nonoperating gains are shown by their effect on income.'+
       (!a.deductionReported?' No separate net deduction was listed. Operating and net income agree.':''))+
     `<details><summary>Trace patient revenue and expenses</summary>${
       amount('Gross patient charges',a.gross)+amount('Allowances and discounts',-a.allowances)+
       amount('Net patient revenue',a.net)+amount('Operating expenses',-a.expense)+amount('Patient service result',a.result)
     }</details>`);
 }
 function other(a){
   return card('Exhibits 26A & 27','Inside other revenue',
     amount('Government grants · Exhibit 27',a.grants)+amount('Gifts and contributions',a.gifts)+
     amount('Investment income · line 123',a.investment)+amount('Unrealized gain or loss · line 510',a.unrealized)+
     amount('COVID-19 emergency funding · line 141',a.phe)+amount('Remaining other revenue',a.otherResidual)+
     amount('Other revenue total',a.other)+
     muted('The remainder includes all other signed items. Grants are already in revenue. The filing does not establish which amounts will recur.'));
 }
 function checks(a){
   const reasons={
     identity:'The provider and the current certificate directory do not establish a unique two-way link.',
     period:'The CMS report covers different fiscal dates.',
     report:'No unique CMS report was available.',
     basis:'Patient revenue, operating expense or service result differs between filings.',
     income:'Comparable CMS income was unavailable.'
   };
   const c=a.cms;
   const cms=typeof c==='object'&&c&&Number.isSafeInteger(c.gap)?
     muted(`CMS FY2024 · Provider ${esc(c.ccn)} · Report ${esc(c.report)}. Dates, patient revenue, expenses and service result agree.`)+
       amount('CMS income',a.income+c.gap)+amount('CMS less Exhibit 26A',c.gap):
     muted('CMS comparison withheld. '+(reasons[c]||'No verified comparison.'));
   return card('Reconciliation · separate measures','Do the other statements agree?',
     amount('Net income · Exhibit 26A',a.income)+amount('Audited statement result · Exhibit 28',a.afsResult)+
     amount('Exhibit 28 less Exhibit 26A',a.afsResult-a.income)+
     muted('Exhibit 28 is the filer’s reconciliation to audited statements. Differences can reflect scope or accounting adjustments and do not identify aid.')+
     '<h3>Medicare cost report</h3>'+cms+
     `<details><summary>Inspect Exhibit 28 totals</summary>${amount('Revenue · line 120',a.afsRevenue)+
       amount('Expenses · line 140',a.afsExpense)+amount('Result less (revenue − expenses)',a.afsResult-(a.afsRevenue-a.afsExpense))+
       muted('The difference includes gains, losses and any other reconciling amounts. Its composition is unresolved.')}</details>`);
 }
 function balance(a){
   return card('Exhibit 23 · general fund','Balance sheet',
     amount('Cash on hand and in banks',a.cash)+amount('Current assets',a.currentAssets)+amount('Current liabilities',a.currentLiabilities)+
     amount('Working capital',a.currentAssets-a.currentLiabilities)+amount('Long-term liabilities',a.longTerm)+
     amount('Total assets',a.assets)+amount('Total liabilities',a.liabilities)+amount('Fund balance',a.fundBalance)+
     muted(current(a)===null?'Unusual signed balances. Current ratio withheld. Check the underlying filing.':
       'Cash is part of current assets. A year-end balance alone does not show available operating cash.'));
 }
 function costs(a){
   return card('Exhibits 11 & 36','Staffing and service costs',
     amount('Salaries',a.salaries)+amount('Separately listed fringe benefits',a.fringe)+
     amount('Other costs',a.serviceOther)+amount('Total service costs · Exhibit 11',a.serviceCost)+
     amount('Exhibit 26A expense less service costs',a.expense-a.serviceCost)+
     row('Average staffing · full-time equivalents',num(a.fte,1))+
     muted('Salary share uses Exhibit 11 costs before adjustments. Benefits can be included elsewhere. The difference to operating expenses is held separate.')+
     `<details><summary>Capital and debt items</summary>${amount('Depreciation · Exhibit 41',a.depreciation)+
       amount('Capital purchases · Exhibit 41',a.capex)+amount('Capital debt reduction · Exhibit 41',a.capitalPrincipal)+
       amount('Capital debt interest · Exhibit 40',a.capitalInterest)+
       muted('Reported separately. Scopes may differ. Interest excludes lease interest and separate credits.')}</details>`);
 }
 const metrics=[
   ['Adjusted discharges',output,v=>num(v,1)],
   ['Operating expense per adjusted discharge',r=>rat(r.expense,output(r)),usd],
   ['Salary per adjusted discharge',r=>rat(r.salaries,output(r)),usd],
   ['FTEs per 1,000 adjusted discharges',r=>is(r.fte)?rat(1000*r.fte,output(r)):null,v=>num(v,1)],
   ['Salary share of service costs',salaryShare,pct],
   ['Patient service margin',r=>rat(r.result,r.net),pct],
   ['Operating margin',opMargin,pct],
   ['Current ratio',current,v=>num(v,2)]
 ];
 function peerRows(a,pool,mode){
   const peers=pool.filter(r=>mode==='all'||(mode==='period'?r.start===a.start&&r.end===a.end:
       output(r)>=output(a)/2&&output(r)<=output(a)*2));
   return metrics.map(([title,compute,fmt])=>{
     const v=compute(a),vals=peers.map(compute).filter(is).sort((x,y)=>x-y);
     const n=vals.length,j=Math.floor(n/2);
     const median=n<5?null:n%2?vals[j]:(vals[j-1]+vals[j])/2;
     const diff=is(v)&&is(median)?v-median:null;
     const gap=!is(diff)?'—':fmt===pct?num(diff*100,1)+' pp':fmt(diff);
     return `<tr><td>${title}</td><td>${fmt(v)}</td><td>${fmt(median)}</td><td>${gap}</td><td>${n}</td></tr>`;
   }).join('');
 }
 function peers(a,pool){
   return card('Certificate comparisons · 2024 release','Cost and output benchmarks',
    `<div class="sigfilters"><label>Compare with other filings<select id="ac-pool">
    <option value="scale">Half to twice this adjusted volume</option>
    <option value="period">Identical fiscal dates</option>
    <option value="all">All reconciled filings</option></select></label></div>
    <div class="scroll" role="region" tabindex="0" aria-label="Peer medians">
    <table><thead><tr><th scope="col">Measure</th><th scope="col">Filing</th><th scope="col">Median</th><th scope="col">Difference</th><th scope="col">Peers</th></tr></thead>
    <tbody id="ac-rows">${peerRows(a,pool,'scale')}</tbody></table></div>
    <p id="ac-note" role="status"></p>`+
    muted('Each other certificate counts once. Medians require five valid peers per measure. The difference is this filing less the median. Percentage differences use percentage points (pp).')+
    `<details open><summary>How outpatient activity enters the comparison</summary><p>${num(a.discharges)} inpatient discharges × ${usd(a.gross)} in total charges ÷ ${usd(a.ipGross)} in inpatient charges = <b>${num(output(a),1)} adjusted discharges</b>.</p>`+
    muted('This charge-based estimate uses Exhibits 26 and 30. It is sensitive to pricing, service mix and reporting scope. It does not adjust for severity or establish efficiency. Fiscal periods can differ across peers.')+'</details>');
 }
 function mount(root,data,id){
   const cert=data.sites[id]?.certificate,by=data.accounts?.byCert,filings=data.icr?.[2024];
   const a=by?.[cert],f=filings?.[cert];
   if(data.accounts?.year!==2024||!valid(a,f)){
     root.innerHTML=card('Accounts · 2024','No reconciled filing available',
       '<p>This site lacks a verified match to the accounts release. Other measures remain available.</p><button data-tab="finance">View finances</button>');
     return;
   }
   const n=Object.values(data.sites).filter(s=>s.certificate===cert).length;
   const listed=new Set(Object.values(data.sites).map(s=>s.certificate));
   const linked=Object.keys(by).filter(k=>listed.has(k)).length;
   const pool=Object.entries(by).filter(([k,v])=>k!==cert&&valid(v,filings[k])).map(([,v])=>v);
   root.innerHTML=`<div class="ac-view">
     <p class="muted"><b>${esc(f.name)} · ${esc(cert)}</b> · ${esc(a.start)} through ${esc(a.end)} · Entire certificate covering ${n} currently linked ${n===1?'site':'sites'}</p>
     <div class="stats">${
       stat('Patient service result',cash(a.result),pct(rat(a.result,a.net))+' of patient revenue')+
       stat('Operating income',cash(a.operating),pct(opMargin(a))+' of patient and other revenue')+
       stat('Net income',cash(a.income),'After other expenses and gains')+
       stat('Current ratio',num(current(a),2),'Current assets ÷ current liabilities')
     }</div><div class="widegrid">${bridge(a)}${other(a)}</div>
     <div class="grid2">${balance(a)}${checks(a)}</div>
     <div class="ac-cost">${costs(a)}${peers(a,pool)}</div>
     ${muted(`NY Department of Health · <a href="https://healthweb-back.health.ny.gov/facilities/hospital/rate_setting/instructions/docs/2025-05-27_2024_icr.pdf">2024 ICR instructions (PDF)</a> · ${pool.length+1} reconciled filings out of ${num(data.accounts.filings)} archived hospital filings. ${linked} link to a current directory site. CMS checks use <a href="https://data.cms.gov/provider-compliance/cost-reports/hospital-provider-cost-report">hospital cost reports</a>. A dash means unavailable or not separately reported.`)}
     </div>`;
   const sel=root.querySelector('#ac-pool');
   sel.addEventListener('change',()=>{
     root.querySelector('#ac-rows').innerHTML=peerRows(a,pool,sel.value);
     root.querySelector('#ac-note').textContent='Updated comparison · '+sel.selectedOptions[0].textContent;
   });
 }
 const api={mount,valid,peerRows,output,bridge,current};
 if(typeof module!=='undefined')module.exports=api;
 else globalThis.AtlasAccounts=api;
})();
