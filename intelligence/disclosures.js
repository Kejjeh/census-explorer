'use strict';
// Human-reviewed audit lines, in USD thousands. Never pool issuers or join amounts to ICR.
globalThis.AtlasDisclosures=(()=>{
 const fac='https://app.fac.gov/dissemination/report/pdf/';
 const reports={
  sbh:{
   label:'SBH',entity:'St. Barnabas Hospital',end:'December 31',years:[2025,2024,2023],
   scope:'Use the consolidated accounts for the organization. They cover more than the hospital site.',
   sites:{1176:'7000014H'},
   sources:[
    ['2025 audit',fac+'2025-12-GSAFAC-0000421450','PDF pp. 7, 11, 19'],
    ['2024 audit',fac+'2024-12-GSAFAC-0000375393','PDF pp. 7, 11, 19']
   ],
   revenue:[664109,589431,563210],expense:[638767,584015,544586],result:[25342,5416,18624],
   patient:[542454,515691,490719],
   line:'Medicaid directed payments (DPT)',included:[91430,81785,66435],
   cash:[
    ['Managed-care DPT advances received', [98400,143900,null],1]
   ],
   detail:'DPT revenue is already included in net patient service revenue. Managed-care advances offset claims and can be recouped. Separately, about $27.9M in older state advances remained outstanding at December 2025, with about $19.6M due in 2026.',
   takeaway:'Managed-care DPT advances fell in 2025 while both recognized DPT revenue and operating income rose.',
   caution:'The 2024 narrative cites about $81.6M, slightly below the $81.785M in the table. We use the patient revenue table, which agrees across both audits.'
  },
  wyckoff:{
   label:'Wyckoff',entity:'Wyckoff Heights Medical Center',end:'December 31',years:[2024,2023],
   scope:'Consolidated accounts. The operating loss includes the effects of recognized grants and supplemental reimbursement.',
   sites:{1318:'7001035H'},
   sources:[['2024 audit',fac+'2024-12-GSAFAC-0000382028','PDF pp. 8, 12, 32']],
   revenue:[439164,445020],expense:[512153,483891],result:[-72989,-38871],
   patient:[332426,348090],
   cash:[
    ['VAPAP receipts',[4600,18200],1],
    ['DPT receipts',[56600,70600],1]
   ],
   other:[['All grant revenue',[60955,51442]]],
   detail:'VAPAP is New York’s Vital Access Provider Assurance Program. DPT here refers to Medicaid directed payments. The audit includes DPT revenue in patient revenue. Total grant revenue covers multiple sources.',
   takeaway:'The operating loss widened as expenses rose and revenue fell. VAPAP receipts were lower, but the change in receipts alone cannot explain the loss.',
   caution:'We lack a separately reconciled amount of VAPAP operating revenue. Subtracting the cash received from the loss would mix two accounting bases.'
  },
  jamaica:{
   label:'Jamaica',entity:'Jamaica Hospital Medical Center',end:'December 31',years:[2025,2024],
   scope:'Organization accounts. These include capitation revenue and cannot be applied to other MediSys hospitals.',
   sites:{1629:'7003003H'},
   sources:[
    ['2025 audit',fac+'2025-12-GSAFAC-0000424316','PDF pp. 8–9, 13–14, 20'],
    ['2024 audit',fac+'2024-12-GSAFAC-0000376480','PDF pp. 8–9, 14, 21']
   ],
   revenue:[1156325,1022979],expense:[1242919,1108893],result:[-86594,-85914],
   patient:[634066,598156],
   line:'Medicaid directed payments (DPT)',included:[112226,82118],
   cash:[
    ['DPT payments in financing activities',[0,27380]]
   ],
   other:[
    ['Capitation revenue',[355833,322583]],
    ['Grant revenue within other revenue',[82326,34942]],
    ['Of grants, VAPAP',[17400,0]]
   ],
   detail:'The DPT cash line covers financing activities only. At year-end 2025, the organization owed $145.508M on DPT advances. Recognized DPT revenue is already included in patient revenue. Vital Access Provider Assurance Program (VAPAP) revenue is already included in grants.',
   takeaway:'Expenses grew slightly faster in dollars than revenue in 2025. The operating loss persisted despite higher DPT and grant revenue.',
   caution:'The 2024 patient revenue note is $1,000 below the primary statement. We retain the statement amount and show the discrepancy.'
  },
  nyc:{
   label:'NYC Health + Hospitals',entity:'New York City Health and Hospitals Corporation',end:'June 30',years:[2025,2024],
   scope:'System report. Operating results use the HHC business-type activities column before MetroPlus eliminations. No share is assigned to a hospital.',
   sites:{1165:'7000002H',1172:'7000008H',1186:'7000002H',1294:'7001009H',1301:'7001016H',1438:'7002001H',
    1445:'7002009H',1454:'7002021H',1486:'7002050H',1626:'7003000H',1633:'7003007H',1692:'7001045H'},
   sources:[['2025 audit','https://hhinternet.blob.core.windows.net/uploads/2025/10/nyc-health-hospitals-audited-financial-statements-2024.pdf','PDF pp. 17–18, 32, 55']],
   revenue:[12416384,12596184],expense:[12370014,12138494],result:[46370,457690],
   patient:[8366408,8631192],
   line:'Prior-period UPL conversion revenue',included:[585200,0],
   cash:[
    ['UPL conversion receipts, including recoupments (system)',[980000,null],0],
    ['Cash appropriations received from City',[3189443,2568913]],
    ['Cash remitted to City',[-52973,-62892]],
    ['Receipts from grants',[992048,444292]]
   ],
   other:[
    ['Of patient revenue, disproportionate share supplemental pool',[520709,839000]],
    ['City appropriations, net',[2875201,2844439]],
    ['Grants revenue',[426875,944734]],
    ['Other revenue',[162700,175819]]
   ],
   detail:'The system received $522M in lump sums and $458M through claims for Medicaid Upper Payment Limit (UPL) conversion in 2025, including recoupments. The prior-period operating line is separately reported and covers a different basis.',
   takeaway:'The 2025 operating surplus was smaller than the amount of prior-period Medicaid revenue recognized that year.',
   caution:'The payer note groups some managed Medicare and Medicaid with other third parties. Treating that entire category as commercial would overstate the commercial share.'
  },
  wmc:{
   label:'Westchester',entity:'Westchester County Health Care Corporation',end:'December 31',years:[2024,2023],
   scope:'WCHCC column only. The separate Bon Secours Charity column is excluded. This corporation covers more than the Westchester Medical Center campus.',
   sites:{1139:'5957001H'},
   sources:[['2024 audit','https://www.wmchealth.org/wp-content/uploads/2025/06/2024-Financial-Statement.pdf','PDF pp. 16, 22']],
   revenue:[2343587,2201626],expense:[2377639,2239257],result:[-34052,-37631],
   patient:[2249352,2101651],
   cash:[['FEMA COVID-19 grants received',[1800,2500],1]],
   other:[
    ['Expenses before pension and other postemployment benefits',[2296960,2151031]],
    ['Other postemployment benefits',[22798,20933]],
    ['State pension expense',[30000,32500]],
    ['Noncash pension adjustment',[27881,34793]],
    ['Government stimulus grants, nonoperating',[1780,2491]]
   ],
   detail:'FEMA reimbursements cover pandemic expenses. The audit records them outside operations, so removing these receipts cannot change the reported operating result.',
   takeaway:'Revenue exceeded expenses before pension and other postemployment benefit charges in both years. The final operating result was negative after those costs.',
   caution:'Total expense here includes all three benefit charges below the audit’s first expense subtotal. The pension adjustment is noncash. An operating loss and a cash shortfall can differ.'
  }
 };

 const money=(value,decimals=3)=>value===null?'—':(value<0?'−':'')+(decimals<3?'≈':'')+'$'+
   (Math.abs(value)/1000).toLocaleString('en-US',{minimumFractionDigits:decimals,maximumFractionDigits:decimals})+'M';
 const ids=(data,report)=>Object.entries(report.sites).filter(([id,cert])=>
  data?.sites?.[id]?.certificate===cert).map(([id])=>id);
 function lookup(data,id){
  return Object.values(reports).find(report=>ids(data,report).includes(String(id)))||null;
 }
 function directory(data,selected){
  const links=Object.values(reports).map(report=>{
   const [id]=ids(data,report);
   if(!id)return '';
   return report===selected?`<strong>${report.label}</strong>`:
    `<button data-focus="${id}" data-target="disclosures">${report.label}</button>`;
  }).join('');
  return `<section class="card"><h3>Explore reviewed organizations</h3>
    <p>Each selection opens the organization’s audit through a related hospital. A system’s results cannot establish the financial position of any one site.</p>
    <div class="inline">${links||'No current directory matches.'}</div></section>`;
 }
 function table(report,title,rows){
  return `<div class="scroll" tabindex="0" role="region" aria-label="${title}">
   <table aria-label="${title}"><thead><tr><th scope="col">${title}</th>
    ${report.years.map(y=>`<th scope="col">FY ${y}</th>`).join('')}</tr></thead>
   <tbody>${rows.map(([label,values,precision])=>`<tr><th scope="row">${label}</th>${
    values.map(v=>`<td>${money(v,precision)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
 }
 function stress(report){
  if(!report.included)return '';
  const adjusted=report.result.map((amount,i)=>amount-report.included[i]);
  const [base]=report.result,[line]=report.included;
  const threshold=base<=0?'The organization reported an operating loss even with the line included.':
   `An operating surplus of ${money(base)} could absorb a ${(100*base/line).toFixed(1)}% reduction in that line before reaching break-even.`;
  return `<section class="card"><div class="eyebrow">Illustrative sensitivity · FY ${report.years[0]}</div>
    <h3>What if this one revenue line were absent?</h3>
    <p>${threshold} The calculation holds all other revenues and expenses fixed.</p>
    ${table(report,'Operating sensitivity',[
      ['Reported operating result',report.result],
      [report.line,report.included],
      ['Result if excluded',adjusted]
    ])}
    <small>Only recognized revenue is removed. This scenario leaves other support in place and makes no assumption about whether this reimbursement will continue. It cannot set a subsidy target or forecast liquidity.</small></section>`;
 }
 function render(data,id){
  const report=lookup(data,id);
  if(!report)return `<section class="card"><div class="eyebrow">Disclosure coverage</div>
    <h2>No reviewed audit linked to this hospital</h2>
    <p>This leaves actual receipts unknown. Awards and other facilities’ receipts cannot fill the gap.</p>
   </section>${directory(data)}`;
  const {years,revenue,expense,result,patient,other=[],cash}=report;
  return `<section class="card feature">
    <div class="eyebrow">Audited organization · Years ended ${report.end}</div>
    <h2>${report.entity}</h2><p>${report.takeaway}</p>
    <small>${report.scope}</small></section>
   <div class="stats">
    <div class="stat"><span class="statlabel">FY ${years[0]} operating result</span><strong>${money(result[0])}</strong>
     <small>${(result[0]*100/revenue[0]).toFixed(2)}% of operating revenue</small></div>
    <div class="stat"><span class="statlabel">Change in revenue</span><strong>${money(revenue[0]-revenue[1])}</strong>
     <small>FY ${years[0]} less FY ${years[1]}</small></div>
    <div class="stat"><span class="statlabel">Change in expense</span><strong>${money(expense[0]-expense[1])}</strong>
     <small>FY ${years[0]} less FY ${years[1]}</small></div>
   </div>
   <section class="card">
    <h3>What was received?</h3>
    <p>${report.detail}</p>
    ${table(report,'Selected receipts and cash flows',cash)}
    <small>Amounts in millions of dollars. ≈ marks rounded disclosures. A dash means no comparable amount is provided here. Zero applies only to the named line. Never add these flows to revenue or to state cost report figures.</small>
   </section>
   <section class="card">
    <h3>What was recognized?</h3>
    <p>Revenue counts in the accounting period in which it is recognized. Payment can arrive earlier or later. Selected items overlap with the totals.</p>
    ${table(report,'Organization accounts',[
     ['Net patient service revenue',patient],
     ...(report.included?[[report.line,report.included]]:[]),
     ...other,
     ['Operating revenue and support',revenue],
     ['Operating expenses including adjustments',expense],
     ['Operating result',result]
    ])}
    <div class="hint">${report.caution}</div>
   </section>
   ${stress(report)}
   <section class="card"><h3>Verify the source</h3>
    ${report.sources.map(([label,url,locator])=>`<p><a href="${url}" target="_blank" rel="noopener noreferrer">${label} ↗</a> · ${locator}</p>`).join('')}
    <small>The newer audit provides comparative amounts where available. These are selected disclosures. Certificate accounts, system totals and cash flows have distinct scopes.</small></section>
   ${directory(data,report)}`;
 }
 return {render,lookup,reports};
})();
if(typeof module!=='undefined')module.exports=globalThis.AtlasDisclosures;
