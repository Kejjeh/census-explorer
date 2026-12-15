'use strict';
// All amounts are nominal USD. Keep certificate inputs separate from consolidated audits.
const FiveYear=(()=>{
 // timing 'elapsed' (proposed default) compounds growth over every fiscal year since the base report ends.
 // timing 'bridge' reproduces the original method: a flat 2025 bridge year, growth from fiscal 2026.
 const base={pay:0,cost:0,cut:0,capital:100,reserve:30,timing:'elapsed'};
 const TIMINGS=['elapsed','bridge'];
 function validate(o){
  for(const [k,lo,hi] of [['pay',-10,10],['cost',-10,10],['cut',0,100],['capital',0,200],['reserve',0,90]])
   if(!Number.isFinite(o[k])||o[k]<lo||o[k]>hi)throw RangeError(k);
  if(!TIMINGS.includes(o.timing))throw RangeError('timing');
 }
 function sequence(open,steps){
  let balance=open,unfunded=open;
  return steps.map(r=>{
   if(!Number.isFinite(balance)||!Number.isFinite(r.flow)){
    balance=null;
    return {...r,raw:null,bridge:null,closing:null};
   }
   unfunded+=r.flow;
   const before=balance+r.flow,bridge=Math.max(0,r.floor-before);
   balance=before+bridge;
   return {...r,raw:unfunded,bridge,closing:balance};
  });
 }
 // Fiscal years elapsed between the base report's end and a modeled fiscal year end.
 // A report ending in 2024 is 2 years before the fiscal year ending 2026; one ending in 2025 is 1.
 const steps=(h,year,timing='elapsed')=>timing==='bridge'?year-2025:year-+h.end.slice(0,4);
 function model(h,o=base){
  validate(o);
  const end=+h.end.slice(0,4);
  if(![2024,2025].includes(end))throw RangeError('Base date');
  const ready=[h.cash,h.depreciation,h.capex,h.capitalPrincipal].every(v=>Number.isFinite(v)&&v>=0);
  // A 2024 base needs a carry year ending in 2025. Market growth applies to it because the time passes.
  // Policy levers (targeted withdrawal, capital spending share) start in fiscal 2026 and are not applied.
  // Do not erase a carried deficit.
  const carry=end===2024?(()=>{
   const g=o.timing==='bridge'?0:1;
   const net=h.net*(1+o.pay/100)**g,expense=h.expense*(1+o.cost/100)**g,operating=net+h.other-expense;
   return {year:2025,steps:g,net,expense,operating,flow:ready?operating+h.depreciation-h.capex-h.capitalPrincipal:null};
  })():null;
  const open=ready?h.cash+(carry?carry.flow:0):null;
  const removed=h.target==null?null:h.target*o.cut/100;
  const years=sequence(open,Array.from({length:5},(_,i)=>{
   const n=steps(h,2026+i,o.timing),net=h.net*(1+o.pay/100)**n,expense=h.expense*(1+o.cost/100)**n;
   const revenue=net+h.other-(removed??0),operating=revenue-expense;
   const capex=h.capex==null?null:h.capex*o.capital/100;
   const flow=ready?operating+h.depreciation-capex-h.capitalPrincipal:null;
   return {year:2026+i,steps:n,net,expense,revenue,removed,operating,gap:Math.max(0,-operating),
           uplift:net>0?Math.max(0,-operating)/net:null,capex,principal:h.capitalPrincipal,
           floor:expense*o.reserve/365,flow};
  }));
  return {years,carry,open,ready,gap:years.reduce((s,r)=>s+r.gap,0),
          bridge:ready?years.reduce((s,r)=>s+r.bridge,0):null,short:years.find(r=>r.raw!=null&&r.raw<0)?.year??null};
 }
 function audit(h,o=base){
  validate(o);
  const schedule=h.due;
  return sequence(h.cash,schedule.map((principal,i)=>{
   const capex=h.capex==null?null:h.capex*o.capital/100;
   return {year:i+2026,principal,capex,floor:0,
     flow:[h.cfo,principal,capex].every(Number.isFinite)?h.cfo-principal-capex:null};
  }));
 }
 return {base,model,audit,steps,timings:TIMINGS};
})();
if(typeof module!=='undefined')module.exports=FiveYear;
