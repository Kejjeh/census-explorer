'use strict';
// Regenerate the public comparison from the selected, integrity-checked release.
// Usage: node tests/support_report.cjs "$SITE" "$OVERLAY" [--write]
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const [site,overlay,mode]=process.argv.slice(2);
global.fetch=async url=>{
  assert.match(url,/^\.\.?\//);
  const name=url.split('?')[0];
  const file=name==='../atlas.html'?path.join(overlay,'atlas.html'):
    name.startsWith('../')?path.join(site,name.slice(3)):path.join('intelligence',name.slice(2));
  return new Response(fs.readFileSync(file));
};
require('../intelligence/source');
require('../intelligence/release');
const s=require('../intelligence/support');
const million=x=>x==null?'—':(x/1e6).toFixed(2);
const pct=x=>x==null?'—':(100*x).toFixed(2)+'%';
(async()=>{
 const d=await AtlasSource.open();
 for(const key of ['history','quality','funding'])await AtlasRelease.load(d,key);
 const original=s.cohort(d),t=s.totals(original),narrow=s.cohort({...d,commercialMode:'core'});
 const summary=[],detail=[],drivers=[];
 for(const margin of [0,.02])for(const fraction of [0,.5,1]){
   const opts={margin,fraction},g=s.totals(s.cohort(d,opts)),v=s.policy(g,opts);
   summary.push([pct(margin),pct(fraction),v.remaining,...[g.removed,v.gap,v.retained,v.total].map(million)]);
 }
 const groups={existing:'Existing loss',cross:'Falls below zero',covers:'Covers expenses'};
 for(const r of t.tested){
   const link=`[${r.name.replaceAll('|',' ')}](https://kejjeh.github.io/census-explorer/intelligence/#support?site=${r.site})`;
   const p=s.plan(r,0),q=s.plan(narrow.find(x=>x.cert===r.cert),0);
   const after=s.plan(r,0,{save:.02,rate:r.share>0 ? .05 : 0});
   const a=s.series(d,r.cert).at(-2),terms=s.bridge(a,r);
   const low=terms.reduce((x,y)=>x[1]<y[1]?x:y);
   const complete=[r.depreciation,r.capex,r.capitalPrincipal].every(x=>Number.isFinite(x)&&x>=0);
   detail.push([link,groups[r.group],...[r.operating,r.aid,r.adjusted].map(million),r.trend.observed,r.trend.losses,
      pct(p.cut),pct(p.threshold),pct(q.threshold),million(after.gap)]);
   drivers.push([link,r.cert,r.end,low[0],million(low[1]),million(r.operating-a.operating),
     r.currentLiabilities>0&&Number.isFinite(r.currentAssets)?(r.currentAssets/r.currentLiabilities).toFixed(2):'—',
     million(complete?r.adjusted+r.depreciation-r.capex-r.capitalPrincipal:null)]);
 }
 function table(fields,values){
   return [fields,fields.map((_,i)=>i?'---:':'---'),...values].map(row=>'| '+row.join(' | ')+' |').join('\n');
 }
 const doc=`# Which hospitals could cover expenses after removing targeted grants?

[Open the interactive analysis](https://kejjeh.github.io/census-explorer/intelligence/#support?site=1286) · [Interpretation and decision priorities](SUSTAINABILITY.md) · [Audit disclosures](DISCLOSURES.md) · [Rebuild](../../tests/support_report.cjs)

**FY2024.** ${t.n} of ${original.length} New York operating certificate filings disclose a positive, reconciled VAP plus VAPAP amount. Withdrawing it leaves ${t.tested.filter(r=>r.group==='covers').length} covering operating expenses, ${t.tested.filter(r=>r.group==='cross').length} crossing below zero and ${t.tested.filter(r=>r.group==='existing').length} already in deficit. Other funding remains. The ${original.length-t.n} outside this test are unclassified. ${original.filter(r=>r.site).length} of the ${original.length} filings link to a current directory site ([link review](ENTITY_LINKS.md)). Each row covers the filing entity, which may serve multiple campuses.

## Annual dollars needed under stated assumptions

USD millions. The gap sums amounts needed to hit each target at fixed cost without transferring another hospital's surplus. Retained plus gap assumes existing payments remaining after the cut stay with their recipients. It does not include all government support or identify the state share. No allocation, eligibility or closure conclusion follows.

${table(['Target','Withdrawal','Below target','Removed','New gap','Retained','Retained + gap'],summary)}

## Hospital-level options

Read each row as an accounting test with 100% of the named amount removed. Reported and after are operating results in USD millions. The two year-count columns cover 2022–24. The analysis deducts eligible amounts only in years when observed. A missing amount leaves the original result in the loss count.

Each expense reduction or commercial revenue uplift is a separate break-even equivalent. An uplift over 100% would require more than doubling that proxy at unchanged volume. The final column shows the remaining gap in USD millions after combining a 2% expense reduction with a 5% uplift on the broad proxy. Missing commercial data receive zero modeled uplift. Thresholds measure scale, with no assurance of feasibility or service safety. Follow an entity link for its full history and adjustable assumptions.

${table(['Filing entity','Status','Reported','Named grants','After','Years observed','Loss years','Expense cut','Broad uplift','Narrow uplift','Combined gap'],detail)}

## What to investigate

The most adverse bridge item is the largest negative component of the 2023–24 change in reported operating income. It can be offset by favorable changes elsewhere. It need not be the cause of a hospital’s accumulated deficit. Amounts are in USD millions. The current ratio divides reported current assets by current liabilities. The capital sensitivity adds back depreciation and deducts purchases and principal from the stressed result. It omits financing, cash restrictions and working-capital changes. Dashes indicate insufficient evidence.

${table(['Filing entity','Certificate','Period end','Most adverse item','Effect','Net change','Current ratio','Capital sensitivity'],drivers)}

Source release ${d.release}. The [filing panel](HISTORY.md) explains the identities, periods and scope. The [payer notes](MIX.md) document the coverage break and mixed HMO category. Display rounding can affect addition.
`;
 const target='docs/platform/SUPPORT_RESULTS.md';
 if(mode==='--write')fs.writeFileSync(target,doc);
 else assert.equal(fs.readFileSync(target,'utf8').replaceAll('\r\n','\n'),doc);
 console.log('Verified',detail.length,'certificates and',summary.length,'portfolio scenarios.');
})().catch(e=>{console.error(e);process.exitCode=1});
