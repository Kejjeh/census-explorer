'use strict';
const $=id=>document.getElementById(id);
const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(n,d=0)=>Number.isFinite(n)?n.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
const pct=v=>Number.isFinite(v)?fmt(v*100,1)+'%':'—';
const signed=(v,d=0)=>(v>0?'+':'')+fmt(v,d);
const mean=a=>a.reduce((t,v)=>t+v,0)/a.length;
const years=[2019,2020,2021,2022,2023,2024];
const methods=['baseline','regression','tree','forest','boost','knn'];
const views=['volume','risk','peers'];
const colors=['#006f67','#7053ad','#b85530','#286da5'];
const options=(items,current)=>items.map(([v,t])=>`<option value="${esc(v)}" ${String(v)===String(current)?'selected':''}>${esc(t)}</option>`).join('');
const table=(labels,rows)=>`<div class="scroll" tabindex="0"><table><thead><tr>${labels.map(l=>`<th scope="col">${l}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
const row=(items,active=false)=>`<tr ${active?'class="active"':''}>${items.map(v=>`<td>${v}</td>`).join('')}</tr>`;
const stat=(name,value,note)=>`<div><small>${name}</small><strong>${value}</strong><small>${note}</small></div>`;
const params=new URLSearchParams(location.hash.slice(1));
let year=years.includes(+params.get('year'))?+params.get('year'):2024;
let site=/^\d+$/.test(params.get('site'))?params.get('site'):'1176';
let view=views.includes(params.get('view'))?params.get('view'):'volume';
let selected=methods.includes(params.get('model'))?params.get('model'):null;
if(['Medicaid','Commercial','Medicare'].includes(params.get('task')))$('task').value=params.get('task');
let source,result;
const cache=new Map();
const name=id=>source.sites[id]?.name||'PFI '+id;
const label=key=>({baseline:view==='risk'?'Historical rate':'Last year',regression:view==='risk'?'Logistic regression':'Linear regression',
  tree:'Decision tree',forest:'Random forest',boost:'Gradient boosting',knn:'K-nearest neighbors'})[key];
const siteButton=id=>`<button class="link" data-site="${id}">${esc(name(id))}</button>`;
const metric=v=>view==='risk'?fmt(v,4):fmt(v,0);
const sparkYear=y=>`<button data-year="${y}" aria-pressed="${year===y}">${y}</button>`;

$('timeline').innerHTML=years.map(y=>`<div><b>${y}</b>${Array.from({length:13},(_,j)=>2012+j).map(t=>
  `<i class="${t<y?'train':t===y?y===2024?'final':'valid':''}"></i>`).join('')}</div>`).join('');
$('year').innerHTML=options(years.toReversed().map(y=>[y,y+(y===2024?' · Final':'')]),year);
async function loadSource(){
  const response=await fetch('../atlas.html',{mode:'same-origin'});
  if(!response.ok)throw Error('Could not read the hospital directory.');
  const content=(await response.text()).match(/id="records">(.+?)<\/script>/s);
  if(!content)throw Error('Directory metadata unavailable.');
  const d=JSON.parse(content[1]),part=d.parts.mix;
  if(part.sha256!=='f9b74292adbfd028b33fcb0597aa821b29fbcf66d62b3d556f8315f051b2fc96'||
    d.groups.join('|')!=='Commercial|Other government|Medicaid|Medicare|Other'||
    !/^data\/hospitals\/compare\/mix-sparcs-[a-f0-9]+\.json$/.test(part.file))throw Error('This release needs a new review.');
  const table=await fetch('../'+part.file,{mode:'same-origin'});
  if(!table.ok)throw Error('Could not read the SPARCS series.');
  const buf=await table.arrayBuffer(),digest=await crypto.subtle.digest('SHA-256',buf);
  if(Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('')!==part.sha256)throw Error('The SPARCS checksum changed.');
  const links=Object.entries(d.sparcsSources).filter(([y,u])=>/^\d{4}$/.test(y)&&/^https:\/\/health\.data\.ny\.gov\/d\/[a-z0-9-]+$/.test(u));
  $('source').innerHTML+=' '+links.map(([y,url])=>`<a href="${url}">${y}</a>`).join(' · ');
  return {mix:JSON.parse(new TextDecoder().decode(buf)),sites:d.sites};
}
function train(task){
  return new Promise((resolve,reject)=>{
    const worker=new Worker('engine.js');
    const finish=()=>worker.terminate();
    worker.onerror=()=>{finish();reject(Error('The browser could not run the model worker.'))};
    worker.onmessage=({data})=>{
      if(data.year){
        $('status').textContent='Testing '+data.year+' with outcomes through '+(data.year-1)+'…';
        $('progress').querySelector('progress').value=data.year-2019;
      }else{
        finish();
        if(data.error)reject(Error(data.error));else resolve(data.result);
      }
    };
    worker.postMessage({mix:source.mix,task});
  });
}
async function start(){
  const task=$('task').value;
  for(const id of ['run','task','year','site','share'])$(id).disabled=true;
  $('status').textContent='Verifying the data release…';
  $('progress').hidden=false;$('progress').querySelector('progress').value=0;
  $('analysis').hidden=true;
  try{
    source??=await loadSource();
    if(!cache.has(task))cache.set(task,await train(task));
    result=cache.get(task);
    $('status').textContent='';
    render();
    $('analysis').hidden=$('siteField').hidden=$('yearField').hidden=$('share').hidden=false;
    $('run').hidden=$('intro').hidden=true;
  }catch(e){
    $('status').textContent=e.message+' Please retry.';
    $('run').hidden=false;
    $('share').hidden=$('siteField').hidden=$('yearField').hidden=true;
    $('intro').hidden=false;
  }finally{
    for(const id of ['run','task','year','site','share'])$(id).disabled=false;
    $('progress').hidden=true;
  }
}
function updateURL(){
  const q=new URLSearchParams({task:result.task,view,year,site});
  if(selected&&view!=='peers')q.set('model',selected);
  history.replaceState(null,'','#'+q);
  const market=new URLSearchParams({payer:result.task,year,base:year===2019?2020:year-1,view:'areas'});
  $('markets').href='../atlas.html#markets/'+site+'?'+market;
}
function render(){
  const fold=result.folds.find(f=>f.year===year);
  const list=(view==='peers'?fold.peers:fold.rows).map(r=>[r.id,name(r.id)+' · '+r.id]).sort((a,b)=>a[1].localeCompare(b[1]));
  const missing=!list.some(([id])=>id===site);
  if(missing)site=list[0][0];
  $('site').innerHTML=options(list,site);
  $('year').value=String(year);
  for(const button of document.querySelectorAll('[data-view]'))button.setAttribute('aria-pressed',String(view===button.dataset.view));
  $('results').innerHTML=(missing?'<p class="notice">Previous focus unavailable here. Showing the first eligible hospital.</p>':'')+
    (view==='peers'?peers(fold):performanceView(fold));
  updateURL();
}
function performanceView(fold){
  const risk=view==='risk',metricName=risk?'brier':'mae',pick=result.selection[view];
  const ranked=methods.slice().sort((a,b)=>result.validation[a][metricName]-result.validation[b][metricName]);
  const model=selected||ranked.find(k=>k!=='baseline'),benchmark=fold.scores.baseline[metricName],test=fold.scores[model][metricName];
  const better=test<benchmark,delta=benchmark?Math.abs(test/benchmark-1):0;
  const id=fold.rows.find(r=>r.id===site),events=fold.rows.filter(r=>r.event).length;
  const title=risk?'Declines of at least 5%':'Inpatient discharge volume';
  const outcome=risk?'Brier score':'Mean absolute error';
  const headline=model==='baseline'?'The benchmark for '+year:label(model)+' '+(test===benchmark?'ties':better?'beats':'trails')+' the baseline'+(test!==benchmark?' by '+pct(delta):'');
  const text=risk?'Average predicted probability was <b>'+pct(mean(fold.rows.map(r=>r.risk[model])))+'</b>. A decline occurred at <b>'+pct(events/fold.rows.length)+'</b> of hospitals ('+events+' of '+fold.rows.length+'). Lower Brier scores mean smaller squared probability errors.':
    'Each error is the absolute difference between predicted and reported stays. Each hospital carries equal weight.';
  const head=`<section class="summary"><div class="kicker">${title} &nbsp; / &nbsp; ${year===2024?'Final test':'Validation'} · ${year}</div>
    <h2>${headline}</h2><p>${text}</p><div class="stats">
    ${stat(outcome,metric(test),label(model))}
    ${stat('Baseline',metric(benchmark),label('baseline'))}
    ${stat('Sites scored',fold.rows.length,fold.eligible+' eligible · '+(fold.eligible-fold.rows.length)+' unscored')}
    ${stat('Training rows',fmt(fold.train),'2012–'+(year-1)+' · hospital-years')}</div></section>`;
  const league=`<section><div class="kicker">Model comparison</div><h3>Which approach held up?</h3>
    <p>Ranked on ${fmt(result.validationN)} hospital-years from 2019–23. <b>${label(pick)}</b> ranked first. Choose a row to compare it with the baseline.</p>
    ${table(['Method','2019–23 ↓',year+' ↓',...(risk?['AUC ↑','Log loss ↓']:['Bias','RMSE ↓'])],ranked.map(k=>{
      const s=fold.scores[k];
      return row([`<button data-model="${k}" class="link" aria-pressed="${k===model}">${label(k)}</button>${k===pick?'<small class="picked">Selected on 2019–23</small>':''}`,
        metric(result.validation[k][metricName]),'<b>'+metric(s[metricName])+'</b>',...(risk?[fmt(s.auc,3),fmt(s.logLoss,3)]:[signed(s.bias),fmt(s.rmse)])],k===model);
    }))}
    <small>${risk?'AUC measures how well the ranking separates events from non-events. AUC is blank with only one outcome class. Log loss penalizes confident errors.':'Bias is mean predicted minus actual stays. Root mean squared error (RMSE) puts more weight on larger misses.'}</small></section>`;
  const timeline=`<section><div class="kicker">Annual tests</div><h3>${outcome} by year</h3><div class="key"><span>${label(model)}</span><span>${label('baseline')}</span></div>
    <div class="bars">${annualBars(metricName,model)}</div><small>Select a year to see its full results. The 2024 test was excluded from model selection. Changes in reporting and the pandemic can shift errors across years.</small></section>`;
  const profile=`<section class="profile"><div class="kicker">Hospital detail · PFI ${site}</div><h3>${esc(name(site))}</h3>
    <div class="stats">${stat(year-1+' stays',fmt(id.base),'Prior year')}
    ${stat(risk?'Estimated probability':'Estimated stays',risk?pct(id.risk[model]):fmt(id.volume[model]),label(model))}
    ${stat('Reported stays',fmt(id.actual),signed(100*id.growth,1)+'% vs '+(year-1))}
    ${risk?stat('Decline ≥5%',id.event?'Yes':'No','Observed in '+year):stat('Estimate − actual',signed(id.volume[model]-id.actual),'Stays in '+year)}</div>
    <div class="actions"><a href="../atlas.html#profile/${site}">Hospital profile ↗</a><a href="${marketLink()}">Service area ↗</a><button class="link" data-view="peers">See peer group →</button></div></section>`;
  return head+`<div class="grid">${league}${timeline}</div>`+profile+diagnostics(fold,model,risk);
}
function marketLink(){
  return '../atlas.html#markets/'+site+'?'+new URLSearchParams({year,base:year===2019?2020:year-1,payer:result.task,view:'areas'});
}
function annualBars(m,model){
  const max=Math.max(.00001,...result.folds.flatMap(f=>[f.scores[model][m],f.scores.baseline[m]]));
  const bar=v=>`<div><i style="width:${v/max*100}%"></i><b>${metric(v)}</b></div>`;
  return result.folds.map(f=>`<div class="pair ${f.year===year?'current':''}">${sparkYear(f.year)}<div>
    ${bar(f.scores[model][m])}${bar(f.scores.baseline[m])}</div></div>`).join('');
}
// Sample paired site losses within the displayed year. Hold model fits fixed.
function pairedRange(gaps){
  let seed=273196;
  const draws=[];
  for(let b=0;b<2000;b++){
    let total=0;
    for(let i=0;i<gaps.length;i++){
      seed=(Math.imul(1664525,seed)+1013904223)>>>0;
      total+=gaps[Math.floor(seed/4294967296*gaps.length)];
    }
    draws.push(total/gaps.length);
  }
  draws.sort((a,b)=>a-b);
  return [draws[49],draws[1949]];
}
function sensitivity(gaps,risk){
  const [lo,hi]=pairedRange(gaps),precision=risk?4:1;
  const gap=v=>signed(v,precision);
  return `<div class="sensitivity">
    <b>Model minus baseline · ${risk?'Brier score':'mean absolute error in stays'}</b>
    <p>${gap(mean(gaps))} overall &nbsp; · &nbsp; 95% paired bootstrap range <b>${gap(lo)} to ${gap(hi)}</b></p>
    <small>${lo<=0&&hi>=0?'The range includes zero, so the ordering may change with the hospitals sampled.':'Negative differences favor the model. Positive differences favor the baseline.'}
    We resampled hospitals in this year 2,000 times, keeping predictions fixed. Shared system effects, refitting and future shocks are outside this range.</small>
  </div>`;
}
function diagnostics(fold,key,risk){
  const rows=fold.rows,loss=(r,k)=>risk?(r.risk[k]-r.event)**2:Math.abs(r.volume[k]-r.actual);
  const gaps=rows.map(r=>loss(r,key)-loss(r,'baseline'));
  const win=gaps.filter(v=>v<0).length,lose=gaps.filter(v=>v>0).length;
  const comparison=key==='baseline'?'Select another model to compare individual errors with the baseline.':
    `${label(key)} had a smaller error at <b>${win}</b> sites, a larger error at <b>${lose}</b> and tied at <b>${rows.length-win-lose}</b>.`;
  const band=key==='baseline'?'':sensitivity(gaps,risk);
  if(risk){
    const bins=Array.from({length:5},(_,i)=>rows.filter(r=>Math.min(4,Math.floor(r.risk[key]*5))===i));
    return `<section><div class="kicker">Calibration · ${year}</div><h3>How often did the predicted decline occur?</h3>
      <p>${comparison}</p>${band}${table(['Probability band','Hospitals','Mean prediction','Observed rate','Events'],bins.map((b,i)=>
        row([i*20+'–'+(i+1)*20+'%',b.length,pct(mean(b.map(r=>r.risk[key]))),pct(mean(b.map(r=>r.event))),b.length?b.filter(r=>r.event).length:'—'])))}
      <small>Each band includes its lower bound. Small groups and rare events make the observed rate unstable. A strong ranking alone does not guarantee accurate probabilities.</small></section>`;
  }
  const misses=rows.slice().sort((a,b)=>loss(b,key)-loss(a,key)).slice(0,8);
  return `<section><div class="kicker">Error review · ${year}</div><h3>Where were the largest misses?</h3><p>${comparison} Combined absolute error was ${pct(fold.scores[key].wape)} of reported stays.</p>${band}
    ${table(['Hospital','Prior stays','Estimate','Reported','Error'],misses.map(r=>row([siteButton(r.id),fmt(r.base),fmt(r.volume[key]),fmt(r.actual),signed(r.volume[key]-r.actual)],r.id===site)))}
    <small>Review changes in facility identifiers and reporting scope before interpreting large errors.</small></section>`;
}
function peers(fold){
  const list=fold.peers,focus=list.find(r=>r.id===site),group=list.filter(r=>r.group===focus.group);
  const distance=r=>Math.sqrt(r.x.reduce((s,v,i)=>s+(v-focus.x[i])**2,0));
  const near=group.filter(r=>r.id!==site).sort((a,b)=>distance(a)-distance(b)).slice(0,10);
  const min=Math.log(500),max=Math.log(Math.max(100000,...list.map(r=>r.total)));
  const x=r=>52+473*(Math.log(r.total)-min)/(max-min),y=r=>280-r.medicaid*252;
  const chart=`<svg class="scatter" viewBox="0 0 560 345" role="group" aria-label="Prior volume and Medicaid share">
    ${[0,.25,.5,.75,1].map(v=>`<path d="M52 ${280-252*v}H526"/><text x="44" y="${284-252*v}" text-anchor="end">${v*100}%</text>`).join('')}
    ${[500,2000,10000,50000].map(n=>`<text x="${x({total:n})}" y="302" text-anchor="middle">${fmt(n)}</text>`).join('')}
    <text x="290" y="332" text-anchor="middle">All-payer stays · logarithmic scale</text>
    ${[...list.filter(r=>r!==focus),focus].map(r=>{
      const title=esc(name(r.id)+' · '+fmt(r.total)+' stays · '+pct(r.medicaid)+' Medicaid');
      return `<circle data-site="${r.id}" role="button" tabindex="0" aria-label="${title}" cx="${x(r)}" cy="${y(r)}" r="${r===focus?8:4.6}" fill="${colors[r.group]}" stroke="${r===focus?'#112c40':'white'}" stroke-width="${r===focus?3:1}"><title>${title}</title></circle>`;
    }).join('')}</svg>`;
  const groups=colors.map((color,i)=>{
    const members=list.filter(r=>r.group===i);
    return row([`<i class="dot" style="background:${color}"></i>Group ${i+1}`,members.length,fmt(mean(members.map(r=>r.total))),pct(mean(members.map(r=>r.medicaid))),pct(mean(members.map(r=>r.medicare)))],i===focus.group);
  });
  return `<section class="summary"><div class="kicker">K-means · History through ${year-1}</div>
    <h2>${esc(name(site))}</h2><p>Group ${focus.group+1} · ${group.length} of ${list.length} eligible hospitals. Groups use prior size, growth and payer mix. They are descriptive and carry no quality ranking.</p>
    <div class="stats">${stat(year-1+' stays',fmt(focus.total),'All payers')+stat('Medicaid share',pct(focus.medicaid),'Primary payer')+stat('Medicare share',pct(focus.medicare),'Primary payer')+stat('Commercial share',pct(focus.commercial),'Primary payer')}</div></section>
    <div class="grid"><section><div class="kicker">Select a hospital</div><h3>Medicaid share vs. site volume</h3>${chart}
    <small>The outlined dot marks the selected site. This view plots two inputs. The grouping uses all the features described below.</small></section>
    <section><div class="kicker">Group profiles</div><h3>How the groups differ</h3>
    ${table(['Group','Sites','Mean stays','Medicaid','Medicare'],groups)}
    <p>Shares are hospital averages. The payer filter also adds that payer’s volume and growth to the grouping when selected.</p>
    <a href="${marketLink()}">Open the selected service area ↗</a></section></div>
    <section><div class="kicker">Within group ${focus.group+1}</div><h3>Closest profiles to ${esc(name(site))}</h3>
    ${near.length?table(['Hospital','County','All stays','Medicaid','Medicare','Distance'],near.map(r=>row([siteButton(r.id),esc(source.sites[r.id]?.county||'—'),fmt(r.total),pct(r.medicaid),pct(r.medicare),fmt(distance(r),2)]))):'<p>This site is alone in its group.</p>'}
    <small>Smaller distances indicate more similar standardized features. Distance is unrelated to geographic proximity.</small></section>`;
}
$('run').addEventListener('click',start);
$('task').addEventListener('change',()=>{selected=null;if(result)start()});
$('site').addEventListener('change',()=>{site=$('site').value;render()});
$('year').addEventListener('change',()=>{year=+$('year').value;render()});
$('learn').addEventListener('click',e=>{e.preventDefault();$('methods').open=true;$('methods').scrollIntoView()});
$('share').addEventListener('click',async()=>{
  try{await navigator.clipboard.writeText(location.href);$('status').textContent='Link copied. Open it and run the test to restore this view.'}
  catch{$('status').textContent='Copy the link from your address bar.'}
});
$('analysis').addEventListener('click',e=>{
  const el=e.target.closest('[data-view],[data-site],[data-model],[data-year]');
  if(!el)return;
  const d=el.dataset;
  if(d.view){view=d.view;selected=null}
  if(d.site)site=d.site;
  if(d.model)selected=d.model;
  if(d.year)year=+d.year;
  $('status').textContent='';render();
  if(d.view||d.site)$('analysis').scrollIntoView();
  if(d.model||d.year)document.querySelector(d.model?'[data-model="'+selected+'"]':'[data-year="'+year+'"]')?.focus({preventScroll:true});
});
$('analysis').addEventListener('keydown',e=>{
  if(['Enter',' '].includes(e.key)&&e.target.matches('circle[data-site]')){
    e.preventDefault();e.target.dispatchEvent(new MouseEvent('click',{bubbles:true}));
  }
});
