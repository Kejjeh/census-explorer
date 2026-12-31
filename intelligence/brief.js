'use strict';
(function(){
const AtlasLinks=typeof module!=='undefined'?require('./links.js'):globalThis.AtlasLinks;
const files=typeof module!=='undefined'?require('./brief-files.js'):globalThis.AtlasBriefFiles;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=Number.isFinite;
const f=(n,d=0)=>num(n)?n.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
// Add precision near zero and 100 so a rounded label cannot erase a real change.
const precise=(v,places)=>{
  const edge=Math.min(Math.abs(v),Math.abs(100-v));
  const digits=edge>0&&edge<.1?Math.min(15,1-Math.floor(Math.log10(edge))):places;
  return f(v,Math.max(places,digits));
};
const pct=n=>num(n)?precise(n*100,1)+'%':'—';
const money=n=>!num(n)?'—':(n<0?'−':'')+'$'+(Math.abs(n)<1e6?f(Math.abs(n)):f(Math.abs(n)/1e6,1)+'M');
const direction=n=>n>0?'rose':n<0?'fell':'held steady';
const dateList=(start,end)=>Array.from({length:end-start+1},(_,i)=>start+i);
const band=r=>r.intervals.find(v=>v.level===.8);
const range=r=>band(r)?f(band(r).lo)+' – '+f(band(r).hi):'—';
const hospitalName=d=>d.name+' · PFI '+d.id;
const sourceURL=v=>/^https:\/\/health\.data\.ny\.gov\/d\/[a-z0-9-]+$/.test(v)?v:'';
function snapshot(data,id,m={},scenario={}){
  const site=data.sites[id],cert=site.certificate;
  const activity=dateList(2009,2024).map(year=>{
    const raw=data.mix?.[year]?.[id],n=raw?.[0];
    const k=data.groups.indexOf('Medicaid'),value=raw?.[1]?.[k];
    const stays=Number.isSafeInteger(n)&&n>=11?n:null;
    // Consume only the release-masked series. Also guard a single small complementary remainder.
    const mcd=stays&&raw[3]?.[k]&&Number.isSafeInteger(value)&&value>=11&&value<=n&&(value===n||n-value>=11)?value:null;
    return {year,stays,mcd,share:mcd?mcd/stays:null,source:sourceURL(data.sparcsSources?.[year])};
  });
  const finance=dateList(2010,2024).map(year=>{
    const filing=(cert&&AtlasLinks.covers(id,year)&&data.icr?.[year]?.[cert])||{};
    const margin=num(filing.result)&&filing.net>0?filing.result/filing.net:null;
    // Linked sites only where this site's filing exists for the year.
    const sites=filing.name!==undefined||num(filing.net)?AtlasLinks.linked(cert,year,data).n||null:null;
    return {...filing,year,margin,sites,source:sourceURL(data.icrSources?.[year])};
  });
  const a=activity.at(-1),b=activity.at(-2),y=finance.at(-1),x=finance.at(-2);
  const diff=a.stays&&b.stays?a.stays-b.stays:null;
  const gap=num(y.margin)&&num(x.margin)?(y.margin-x.margin)*100:null;
  const countText=!num(diff)?'A two-year comparison needs reportable counts in both years.':
    'Inpatient stays '+direction(diff)+(diff?' by '+f(Math.abs(diff))+' ('+pct(Math.abs(diff/b.stays))+')':'')+' from 2023 to 2024.';
  const marginText=!num(gap)?'A two-year margin comparison requires two verified filings with positive net revenue.':
    'The patient service margin '+direction(gap)+(gap?' by '+precise(Math.abs(gap),2)+' percentage points':'')+' from 2023 to 2024.';
  // Scope is stated for the 2024 filing. Earlier filings carry their own linked-site count.
  const changes=cert?AtlasLinks.changes(cert,2010,2024,data):'';
  const scope=(cert?'Certificate '+cert+' · '+AtlasLinks.describe(id,cert,2024,data)+'. Amounts cover the entire filing.'+(changes?' Linked sites change by filing year ('+changes+').':''):'No period-valid certificate filing for this hospital.')+(AtlasLinks.note(id)?' '+AtlasLinks.note(id):'');
  const payer=globalThis.AtlasPayers,mode=payer?.mode(data);
  const v=payer?.lookup(data,id),share=payer?.share(v,mode);
  const commercial=(payer?.label(mode)||'Commercial')+' · 2024 revenue share '+(num(share)?f(share*100,2)+'%':'unavailable')+'.';
  const basis=mode==='expanded'?'Includes mixed HMO/PHSP Other, which can include Child Health Plus.':'Indemnity and self-insured plans only.';
  const payerNote=payer?basis+' Shares use all services after payer allowances. '+payer.flags(v).join(' '):'Payer breakdown unavailable.';
  const risks=m.risk||{},risk=cert?risks.sites?.[cert]:null;
  const flags=(m.alerts||[]).filter(r=>r.year===2024&&r.flag&&
    (r.kind==='volume'&&r.id===id||r.kind==='margin'&&cert&&r.id===cert));
  const forecasts=m.forecasts?.[id]||[];
  return {activity,finance,a,b,y,x,cert,id,name:site.name,county:site.county,release:data.release,
    countText,marginText,scope,commercial,payerNote,commercialShare:share??null,commercialLabel:payer?.label(mode)||'Commercial',risks,risk,forecasts,flags,scenario,
    warning:site.opened&&site.opened>'2023-01-01'?'Check the opening date. A partial year or identifier change may affect this comparison.':'',
    alert:flags.length?'Review unusual '+flags.map(t=>t.kind==='margin'?'filing margin':'hospital volume').join(' and ')+' movement. Check reporting scope before attributing a cause.':'',
    riskText:num(risk?.p)?'The experimental model estimates a '+pct(risk.p)+' probability of a negative '+risks.target+' patient service margin for this certificate.':
      'Insufficient verified history for a certificate estimate.',
    riskNote:'The endpoint excludes other income and cannot establish insolvency. '+(risks.flag||''),
    forecastNote:'Estimates use information through 2024. Coverage is the fraction of eligible historical site forecasts inside the range at that horizon. Intervals do not guarantee future outcomes.'};
}
function workbook(d){
  const {a,y,risks,risk}=d;
  const sheets={
    Guide:{rows:[['Field','Description'],['Hospital',hospitalName(d)],['Location',d.county],['Scope',d.scope],
      ['Activity',d.countText],['Financial trend',d.marginText],['Review',d.warning||d.alert||'Verify reporting scope across years.'],
      ['2024 payer definition',d.commercial],['Measurement',d.payerNote],
      ['Units','Discharges are stays, including repeat stays. Financial values are nominal US dollars. Percentages use fractions with Excel formatting.'],
      ['Missing data','Blank cells may indicate unavailable, suppressed or non-comparable values.'],
      ['Forecast',d.forecastNote],['Experimental endpoint',d.riskText],['Risk limits',d.riskNote],
      ['Sources','NYSDOH SPARCS inpatient discharges and institutional cost reports. Annual links appear on the source tabs.'],['Release',d.release],
      ['2024 SPARCS',a.source],['2024 ICR',y.source]]},
    Activity:{percents:[4],counts:[2,3],rows:[['Year','Site PFI','Inpatient stays','Medicaid stays','Medicaid share','NYSDOH SPARCS'],
      ...d.activity.map(r=>[r.year,d.id,r.stays,r.mcd,r.share,r.source])]},
    Filings:{percents:[7,12],counts:[2,4,5,6,8,9],rows:[['Year','Certificate','Linked current sites','Filer','Net patient revenue','Expenses','Patient service result','Service margin','Assets','Liabilities','NYSDOH ICR','Source file',d.commercialLabel+' share (2024 only)'],
      ...d.finance.map(r=>[r.year,d.cert,r.sites,r.name,r.net,r.expense,r.result,r.margin,r.assets,r.liabilities,r.source,r.file,r.year===2024?d.commercialShare:null])]},
    Forecasts:{percents:[4,7],counts:[3,5,6,8,9,10],rows:[['Site PFI','Target year','Horizon (years)','Estimated stays','Nominal coverage','Low','High','Empirical coverage','Test site-years','MAE (stays)','Baseline MAE (stays)','Method'],
      ...d.forecasts.flatMap(r=>r.intervals.map(b=>[d.id,r.year,r.horizon,r.estimate,b.level,b.lo,b.hi,b.coverage,r.n,r.mae,r.baselineMae,r.method]))]},
    Pressure:{percents:[2,3],rows:[['Certificate','Target year','Filing probability','Baseline probability','Outcome'],
      [d.cert,risks.target,risk?.p,risk?.baseline,'Negative patient service margin, experimental']]},
    Validation:{percents:[2,3],rows:[['Test year','Filings','Predicted frequency','Observed frequency','Brier score','Baseline Brier'],
      ...(risks.folds||[]).map(r=>[r.year,r.n,r.predicted,r.observed,r.brier,r.baselineBrier])]}
  };
  if(d.scenario.text)sheets.Scenario={rows:[['Hypothetical scenario','Description'],['Result',d.scenario.text],['Assumptions',d.scenario.assumptions]]};
  return files.xlsx(sheets);
}

function deck(d){
  const slides=[],ink='103345',teal='006A62',slate='486370',ember='A84828',white='FFFFFF';
  let boxes;
  const rect=(x,y,w,h,bg,name)=>boxes.push({x,y,w,h,bg,name});
  const text=(x,y,w,h,value,size=15,color=ink,bold=false,align='l')=>boxes.push({x,y,w,h,text:value,size,ink:color,bold,align,name:String(value).slice(0,62)});
  function page(label,title,source){
    boxes=[];slides.push(boxes);
    rect(0,0,960,540,'F3F7F6','Backdrop');
    rect(0,0,960,119,ink,'Heading');
    text(36,13,888,24,label,13,'96E7D2',true);
    text(36,38,888,69,title,title.length>65?22:title.length>45?25:30,white,true);
    text(36,501,842,23,source,12,slate);
    text(878,501,46,23,String(slides.length).padStart(2,'0'),13,teal,true,'r');
  }
  function tiles(rows){
    const w=(888-12*(rows.length-1))/rows.length;
    rows.forEach(([label,value],i)=>{
      const x=36+i*(w+12);
      rect(x,138,w,82,i?white:'D6F0E8','Metric');
      text(x+14,145,w-28,23,label,13,slate,true);
      text(x+14,168,w-28,43,value,26,i?ink:teal,true);
    });
  }
  function history(rows,field,formatter){
    const data=rows.slice(-6),high=Math.max(0,...data.map(r=>r[field]).filter(num));
    const low=Math.min(0,...data.map(r=>r[field]).filter(num));
    const pos=n=>398-(n-low)/(high-low||1)*108;
    rect(36,283,888,166,white,'Annual values');
    rect(52,pos(0),856,1,'ABC5C5','Zero reference');
    data.forEach((r,i)=>{
      const x=54+i*142,v=r[field],neg=v<0;
      if(num(v)&&v!==0)rect(x+47,Math.min(pos(v),pos(0)),48,Math.max(.1,Math.abs(pos(v)-pos(0))),neg?ember:teal,'Year '+r.year);
      text(x,401,140,22,formatter(v),15,neg?ember:ink,true,'ctr');
      text(x,423,140,20,r.year,12,slate,false,'ctr');
    });
  }
  page('INSIDE NEW YORK HOSPITALS     /     INPATIENT ACTIVITY     /     PFI '+d.id,d.name,'NYSDOH SPARCS 2019–24   ·   '+d.a.source);
  tiles([['2024 stays',f(d.a.stays)],['2023 stays',f(d.b.stays)],['2024 Medicaid stays',f(d.a.mcd)],['Medicaid share',pct(d.a.share)]]);
  text(36,230,888,44,d.countText,19,ink,true);
  history(d.activity,'stays',f);
  text(36,454,888,36,d.warning||'Stays include repeat discharges. Medicaid refers to the primary payer. Dashes mark unavailable or withheld values.',14,slate);
  page('INSIDE NEW YORK HOSPITALS     /     PATIENT SERVICE FINANCES',d.y.name||'Financial filing unavailable','NYSDOH ICR 2019–24   ·   '+d.y.source);
  tiles([['2024 net revenue',money(d.y.net)],['Expenses',money(d.y.expense)],['Service result',money(d.y.result)],['Service margin',pct(d.y.margin)]]);
  text(36,226,888,53,d.marginText,18,ink,true);
  history(d.finance,'margin',pct);
  text(36,451,888,47,d.scope+' '+d.commercial+' Margin excludes other income. Nominal dollars.',13,slate);
  page('INSIDE NEW YORK HOSPITALS     /     RESEARCH ESTIMATES','Discharge outlook for PFI '+d.id,'Derived from NYSDOH SPARCS and NY ICR   ·   '+d.release);
  if(d.forecasts.length){
    const left=[45,186,380,680],widths=[125,175,280,225];
    ['Year','Estimated stays','80% range','Historical coverage'].forEach((t,i)=>text(left[i],129,widths[i],28,t,14,slate,true));
    d.forecasts.slice(0,3).forEach((r,j)=>{
      rect(36,161+j*39,888,36,j%2?'DEF2EB':white,'Forecast');
      [r.year,f(r.estimate),range(r),pct(band(r)?.coverage)].forEach((v,i)=>text(left[i],161+j*39,widths[i],36,v,17,ink,true));
    });
    text(36,281,888,58,d.forecastNote,14,slate);
  }else text(36,160,888,71,'Insufficient site history for discharge forecasts.',18,slate);
  text(36,345,888,28,'CERTIFICATE '+(d.cert||'UNAVAILABLE')+'     /     EXPERIMENTAL FINANCIAL INDICATOR',13,teal,true);
  text(36,374,888,47,d.riskText,17,ink,true);
  text(36,422,888,64,d.riskNote,13,slate);
  page('INSIDE NEW YORK HOSPITALS     /     SOURCES AND LIMITS',hospitalName(d),'Release   ·   '+d.release);
  text(36,131,888,26,'REVIEW BEFORE USE',14,teal,true);
  text(36,158,888,57,d.alert||d.warning||'Confirm that the filing certificate covers the intended campuses. Changes in identifiers and classification can affect comparisons.',17,ink);
  text(36,223,888,23,'DATA AND SCOPE',14,teal,true);
  text(36,246,888,69,d.scope+' Sources include NYSDOH inpatient discharge reports and institutional cost reports. See the Excel workbook for annual source links and model checks.',15,slate);
  text(36,323,888,26,d.scenario.text?'HYPOTHETICAL SCENARIO':'INTERPRETATION',14,teal,true);
  text(36,352,888,116,d.scenario.text?d.scenario.text+' See the Scenario worksheet for the inputs.':'The forecasts use a historical reporting window. A change in discharges cannot establish the movement of individual patients. Review site openings and system changes before drawing conclusions.',16,ink);
  return files.pptx(slides);
}
function historyTable(rows,key,format,title){
  return `<div class="bf-years" aria-label="${title}">${rows.slice(-5).map(r=>`<div><small>${r.year}</small><b>${format(r[key])}</b></div>`).join('')}</div>`;
}
function markup(d){
  const item=(title,value)=>`<div><span>${title}</span><b>${value}</b></div>`;
  const source=(url,title)=>url?`<a href="${esc(url)}">${title}</a>`:title;
  return `<div class="bf">
    <div class="bf-actions"><h2>Executive briefing</h2><div>
      <button type="button" data-brief="xlsx">Download Excel</button>
      <button type="button" data-brief="pptx">Download PowerPoint</button>
      <button type="button" data-brief="print" class="primary">Print / PDF</button>
    </div></div>
    <div role="status" class="bf-status"></div>
    <article class="bf-paper">
      <div class="bf-lead"><div class="eyebrow">Inside New York Hospitals &nbsp; / &nbsp; 2024 review</div>
        <h3>${esc(d.name)}</h3>
        <p>${esc(d.county)} · PFI ${esc(d.id)} &nbsp; / &nbsp; ${esc(d.scope)}</p>
      </div>
      <div class="bf-numbers">${item('Inpatient stays',f(d.a.stays))}${item('Medicaid share',pct(d.a.share))}${item('Filer net revenue',money(d.y.net))}${item('Filer service margin',pct(d.y.margin))}</div>
      <div class="bf-pair">
        <div><div class="eyebrow">Hospital &nbsp; / &nbsp; stays</div><h3>${esc(d.countText)}</h3>
          ${historyTable(d.activity,'stays',f,'Annual site discharges')}
          <p>Counts include repeat stays. Medicaid refers to the primary payer. ${esc(d.warning)}</p></div>
        <div><div class="eyebrow">Certificate &nbsp; / &nbsp; margin</div><h3>${esc(d.marginText)}</h3>
          ${historyTable(d.finance,'margin',pct,'Annual filing margins')}
          <p><b>${esc(d.commercial)}</b> ${esc(d.payerNote)}</p>
          <p>${esc(d.y.name||'Filing unavailable')} · Patient service margin excludes other income. Dollar amounts are nominal.</p></div>
      </div>
      ${d.alert?`<p class="bf-alert">${esc(d.alert)}</p>`:''}
      <div class="bf-pair">
        <div><h3>Estimated hospital stays</h3>
        ${d.forecasts.length?`<div class="scroll"><table><thead><tr><th>Year</th><th>Stays</th><th>80% range</th><th>Coverage</th></tr></thead><tbody>${d.forecasts.map(r=>`<tr><td>${r.year}</td><td>${f(r.estimate)}</td><td>${range(r)}</td><td>${pct(band(r)?.coverage)}</td></tr>`).join('')}</tbody></table></div>
        <p>${esc(d.forecastNote)}</p>`:'<p>Insufficient site history for a forecast.</p>'}</div>
        <div><h3>Experimental filing indicator</h3><p>${esc(d.riskText)}</p><p>${esc(d.riskNote)}</p></div>
      </div>
      ${d.scenario.text?`<div class="bf-scenario"><h3>Hypothetical scenario</h3><p>${esc(d.scenario.text)}</p><p>${esc(d.scenario.assumptions)}</p></div>`:''}
      <div class="bf-foot">${source(d.a.source,'2024 NYSDOH SPARCS')} &nbsp; · &nbsp; ${source(d.y.source,'2024 NY ICR')} &nbsp; · &nbsp; ${esc(d.release)}
      <br>Dashes mark missing or withheld values. The Excel workbook includes annual source links and historical checks.</div>
    </article></div>`;
}
function mount(root,data,id,m){
  const engine=globalThis.AtlasScenarios;
  engine?.refresh?.(data,id);
  const d=snapshot(data,id,m,{text:engine?.summary?.(id),assumptions:engine?.assumptions?.(id)});
  root.innerHTML=markup(d);
  root.querySelectorAll('[data-brief]').forEach(btn=>btn.addEventListener('click',()=>{
    const ext=btn.dataset.brief;
    if(ext==='print'){window.print();return}
    try{
      const blob=ext==='xlsx'?workbook(d):deck(d),url=URL.createObjectURL(blob);
      const a=document.createElement('a');a.href=url;a.download='Inside-New-York-Hospitals-PFI-'+id+'-brief.'+ext;
      document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
      root.querySelector('.bf-status').textContent='Prepared '+a.download;
    }catch{root.querySelector('.bf-status').textContent='The export failed. Print the briefing or retry in a new tab.'}
  }));
}
const api={mount,snapshot,markup,workbook,deck};
if(typeof module!=='undefined')module.exports=api;else globalThis.AtlasBrief=api;
})();
