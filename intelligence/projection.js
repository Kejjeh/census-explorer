'use strict';
// A conditional five-year exercise over a single NY reporting certificate.
(function(scope){
  const M=1e6, seed=202416, draws=500;
  const payers={medicaid:'Medicaid',medicare:'Medicare',commercial:'Commercial'};
  const fields={
    medicaid:['Medicaid rate',0,-25,25],medicare:['Medicare rate',0,-25,25],
    commercial:['Commercial rate',0,-25,25],volume:['Demand',0,-25,25],
    wages:['Pay & benefits',0,-25,25],staff:['Staffing',0,-25,25],
    supplies:['Drugs & supplies',0,-25,25],inflation:['Remaining costs',0,-25,25],
    medicaidWeight:['Medicaid share',30,0,100],medicareWeight:['Medicare share',35,0,100],
    commercialWeight:['Commercial share',25,0,100],shift:['Shift per year (pp)',0,-20,20],
    laborWeight:['Labor share',55,0,100],supplyWeight:['Supplies share',20,0,100],
    occupancy:['Starting occupancy',null,1,100],stay:['Length of stay',0,-25,25],
    beds:['Staffed beds',0,-25,25],
    lineRevenue:['Service revenue',0,-10000,10000],lineCost:['Service costs',0,-10000,10000],
    aid:['Annual support',0,-10000,10000],grant:['First year only',0,-10000,10000],
    cash:['Starting cash',null,0,100000],depreciation:['Depreciation',null,0,10000],
    interest:['Interest',null,0,10000],principal:['Principal',null,0,10000],
    capex:['Capital spending',null,0,10000],
    shock:['Shock width (pp)',2,0,10],target:['Year 5 target (%)',2,-50,50]
  };
  const initial=Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v[1]]));
  const dollars=v=>Math.round(v*M);
  const invalid=msg=>{throw new RangeError(msg)};
  function baseline(data,id,account){
    const cert=data.sites[id]?.certificate,f=data.icr?.[2024]?.[cert];
    if(!cert||!f||![f.net,f.expense,f.result].every(Number.isSafeInteger)
       ||f.net<=0||f.expense<=0||f.net-f.expense!==f.result)
      invalid('Choose a hospital with a verified 2024 filing, positive revenue and expenses, and a reconciled service result.');
    if(account){
      const a=account;
      if(![a.other,a.operating,a.income,a.nonOperating].every(Number.isSafeInteger)
         ||a.net!==f.net||a.expense!==f.expense||a.result!==f.result||f.net+a.other<=0
         ||a.operating!==f.result+a.other||a.income!==a.operating+a.nonOperating)
        invalid('The additional accounts do not reconcile to this 2024 filing. Projection paused.');
    }
    const ref={};
    for(const [k,key] of Object.entries({cash:'cash',depreciation:'depreciation',capex:'capex',
      principal:'capitalPrincipal',interest:'capitalInterest'})){
      const value=account?.[key];
      if(Number.isSafeInteger(value)&&value>=0&&value/M<=fields[k][3])ref[k]=value/M;
    }
    const mix=scope.AtlasPayers?.lookup(data,id);
    return {cert,id,release:data.release,f,account,ref,mode:scope.AtlasPayers?.mode(data)||'expanded',
      core:scope.AtlasPayers?.weights(mix,'core'),expanded:scope.AtlasPayers?.weights(mix,'expanded')};
  }
  function payerDefaults(base){
    return base[base.mode]||Object.fromEntries(Object.keys(payers).map(k=>[k+'Weight',initial[k+'Weight']]));
  }
  function defaults(base){
    return {...initial,...payerDefaults(base)};
  }
  function mixLabel(base,p,manual=false){
    if(manual)return 'Manual mix · independent of the global definition';
    const w=base[base.mode];
    if(w&&Object.keys(w).every(k=>w[k]===p[k])){
      return 'NY ICR 2024 · '+scope.AtlasPayers.label(base.mode)+(base.mode==='expanded'?' including mixed HMO/PHSP Other':'');
    }
    if(!w&&Object.keys(payers).every(k=>p[k+'Weight']===initial[k+'Weight']))return 'Illustrative mix · selected shares unavailable';
    return 'Manual mix';
  }
  function validate(b,p){
    for(const [k,[label,def,min,max]] of Object.entries(fields)){
      const v=p[k];
      if(v===null&&def===null)continue;
      if(!Number.isFinite(v)||v<min||v>max)invalid(label+' must be between '+min+' and '+max+'.');
    }
    if(p.medicaidWeight+p.medicareWeight+p.commercialWeight>100+1e-9)
      invalid('Payer shares exceed 100%.');
    if(Math.min(p.medicaidWeight-5*p.shift,p.commercialWeight+5*p.shift)<-1e-9)
      invalid('The yearly mix shift exhausts one payer before year five. Reduce the shift.');
    if(p.laborWeight+p.supplyWeight>100+1e-9)invalid('Cost shares exceed 100%.');
    if(p.occupancy===null&&(p.stay||p.beds))invalid('Enter starting occupancy to model length of stay or staffed beds.');
    if(dollars(p.depreciation)+dollars(p.interest)>b.f.expense)
      invalid('Embedded interest plus depreciation exceeds base expenses.');
  }

  // Demand can be constrained by beds. Staffing is an explicit independent choice.
  function path(b,p,random){
    const {f,account:a}=b;
    const dep=dollars(p.depreciation),interest=dollars(p.interest);
    const pool=f.expense-dep-interest;
    const labor0=Math.round(pool*p.laborWeight/100),supplies0=Math.min(pool-labor0,Math.round(pool*p.supplyWeight/100));
    const fixed0=pool-labor0-supplies0;
    const factor=v=>1+(v+(random?p.shock*(random()-random()):0))/100;
    let md=1,mc=1,com=1,demand=1,pay=1,unit=1,fixed=1,cash=p.cash===null?null:dollars(p.cash);
    const rows=[];
    for(let t=1;t<=5;t++){
      md*=factor(p.medicaid);mc*=factor(p.medicare);com*=factor(p.commercial);
      demand*=factor(p.volume);pay*=factor(p.wages)*(1+p.staff/100);
      unit*=factor(p.supplies);fixed*=factor(p.inflation);
      const pressure=p.occupancy===null?null:p.occupancy*((1+p.stay/100)/(1+p.beds/100))**t;
      const volume=pressure===null?demand:Math.min(demand,100/pressure);
      const medicaidWeight=Math.max(0,p.medicaidWeight-t*p.shift);
      const commercialWeight=Math.max(0,p.commercialWeight+t*p.shift);
      const rate=1+((md-1)*medicaidWeight+(mc-1)*p.medicareWeight+(com-1)*commercialWeight)/100;
      const net=Math.round(f.net*rate*volume)+dollars(p.lineRevenue);
      const labor=Math.round(labor0*pay),supplies=Math.round(supplies0*unit*volume),remaining=Math.round(fixed0*fixed);
      const expense=labor+supplies+remaining+dep+interest+dollars(p.lineCost);
      const aid=dollars(p.aid)+(t===1?dollars(p.grant):0);
      const revenue=net+(a?.other??0)+aid;
      if(net<=0||revenue<=0||expense<=0||expense<dep+interest)
        invalid('Check service changes and support. Each year needs positive patient revenue, total revenue and expense covering fixed charges.');
      const result=net-expense,balance=revenue-expense,margin=100*balance/revenue;
      const income=a?balance+a.nonOperating:null;
      const flow=a&&p.depreciation!==null&&p.principal!==null&&p.capex!==null?
        income+dep-dollars(p.principal)-dollars(p.capex):null;
      cash=cash===null||flow===null?null:cash+flow;
      const days=cash!==null&&cash>=0&&expense>dep?365*cash/(expense-dep):null;
      const debt=interest+dollars(p.principal);
      const cover=a&&p.interest!==null&&p.principal!==null&&p.depreciation!==null&&debt>0?
        (income+dep+interest)/debt:null;
      rows.push({year:2024+t,medicaidWeight,commercialWeight,demandIndex:100*demand,volumeIndex:100*volume,
        occupancy:pressure===null?null:volume*pressure,net,labor,supplies,remaining,expense,result,aid,revenue,
        balance,margin,income,flow,cash,days,cover,gap:Math.max(0,-balance)});
    }
    return rows;
  }
  function project(b,p){
    validate(b,p);
    return path(b,p);
  }
  // A rate increase never lowers margin when expenses and activity are fixed.
  // At low rates a closure can make net revenue nonpositive. These paths are infeasible.
  function goal(b,p,key){
    if(!Object.hasOwn(payers,key))invalid('Unknown payer.');
    const last=project(b,p).at(-1);
    const funding=Math.max(0,Math.ceil((p.target*last.revenue-100*last.balance)/(100-p.target)-1e-7));
    if((last[key+'Weight']??p[key+'Weight'])<1e-9)
      return {funding,reason:'No exposure to this payer in year five.'};
    function feasible(bp){
      try{return path(b,{...p,[key]:bp/100}).at(-1).margin>=p.target}
      catch(e){if(e instanceof RangeError)return false;throw e}
    }
    let lo=-2500,hi=2500;
    if(!feasible(hi))return {funding,reason:'The target is out of reach at +25% per year.'};
    while(lo<hi){
      const mid=Math.floor((hi+lo)/2);
      if(feasible(mid))hi=mid;
      else lo=mid+1;
    }
    return {funding,rate:lo/100};
  }
  function distribution(b,p){
    validate(b,p);
    let s=seed;
    const random=()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296);
    const samples=Array.from({length:5},()=>[]);
    for(let i=0;i<draws;i++){
      path(b,p,random).forEach((r,t)=>samples[t].push(r.margin));
    }
    return samples.map(values=>{
      values.sort((x,y)=>x-y);
      const q=f=>values[Math.ceil(draws*f)-1];
      return {p05:q(.05),p50:q(.5),p95:q(.95),negativePct:100*values.filter(x=>x<0).length/draws};
    });
  }

  const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=v=>v==null?'—':v.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0});
  const short=v=>v==null?'—':Math.abs(v)<100000?money(v):v.toLocaleString('en-US',
    {style:'currency',currency:'USD',notation:'compact',maximumFractionDigits:2});
  const pct=v=>v==null?'—':v!==0&&Math.abs(v)<.005?(v<0?'−':'')+'<0.005%':v.toFixed(2)+'%';
  const decimal=v=>v==null?'—':v.toFixed(2);
  const marginTitle=b=>b.account?'Operating margin':'Service + support margin';
  function startingMargin(b){
    const revenue=b.f.net+(b.account?.other??0);
    return 100*(revenue-b.f.expense)/revenue;
  }
  function chart(b,rows,bands,target){
    const start=startingMargin(b);
    const values=[start,...rows.map(r=>r.margin)];
    const bottom=[start,...bands.map(r=>r.p05)],top=[start,...bands.map(r=>r.p95)];
    const hi=Math.max(0,target,...top,...values),lo=Math.min(0,target,...bottom,...values);
    const span=hi-lo||1,x=i=>95+i*94,y=v=>24+156*(hi-v)/span;
    const coords=arr=>arr.map((v,i)=>x(i)+','+y(v));
    const line=(v,color,dash)=>`<line x1="95" x2="565" y1="${y(v)}" y2="${y(v)}" stroke="${color}" stroke-dasharray="${dash}"/>`;
    const tick=v=>`<text x="85" y="${y(v)+5}" text-anchor="end">${esc(Math.abs(v)>1e4?v.toExponential(1)+'%':pct(v))}</text>`;
    return `<div class="prChart"><svg viewBox="0 0 600 225" role="img" aria-label="${marginTitle(b)} from ${esc(pct(start))} to ${esc(pct(values[5]))}. Annual values follow in the ledger.">
      ${line(hi,'#d6e4e1',0)}${tick(hi)}${hi!==lo?line(lo,'#d6e4e1',0)+tick(lo):''}
      ${bands.length?`<polygon points="${[...coords(top),...coords(bottom).reverse()].join(' ')}" fill="#bfe6df"/>`:''}
      ${line(0,'#627c86',0)}${hi>.15*span&&lo<-.15*span?tick(0):''}${line(target,'#a44024','6 5')}
      <polyline points="${coords(values).join(' ')}" fill="none" stroke="#006a62" stroke-width="3"/>
      ${values.map((v,i)=>`<circle cx="${x(i)}" cy="${y(v)}" r="4.5" fill="#006a62"><title>${2024+i} · ${esc(pct(v))}</title></circle>
        <text x="${x(i)}" y="210" text-anchor="middle">${2024+i}</text>`).join('')}</svg></div>
      <div class="prLegend"><span>Scenario</span><span>Goal ${esc(pct(target))}</span>${bands.length?'<span>5th–95th percentiles</span>':''}</div>`;
  }
  function ledger(b,rows,bands){
    const lines=[
      ['Demand index','demandIndex',decimal],['Served index','volumeIndex',decimal],
      ['Occupancy','occupancy',pct],['Medicaid weight','medicaidWeight',pct],
      ['Commercial weight','commercialWeight',pct],['Net patient revenue','net'],['Labor','labor'],
      ['Drugs & supplies','supplies'],['Remaining cost pool','remaining'],['Total expense','expense'],
      ['Service result','result'],['Extra support','aid'],['Total modeled revenue','revenue'],
      [b.account?'Operating result':'Service + support','balance'],[marginTitle(b),'margin',pct],
      ['Break-even gap','gap'],['Net income','income'],['Net cash change','flow'],
      ['Closing cash','cash'],['Days cash proxy','days',decimal],['Debt cover proxy (×)','cover',decimal]
    ];
    if(bands.length)lines.push(['5th percentile','p05',pct],['Median','p50',pct],
      ['95th percentile','p95',pct],['Negative share','negativePct',pct]);
    return `<div class="scroll" tabindex="0" role="region" aria-label="Annual projection"><table>
      <thead><tr><th scope="col">Nominal USD</th>${rows.map(r=>`<th scope="col">${r.year}</th>`).join('')}</tr></thead>
      <tbody>${lines.map(([label,k,fmt=money])=>`<tr class="${k==='margin'?'active':''}"><th scope="row">${label}</th>
      ${rows.map((r,i)=>`<td>${esc(fmt(r[k]??bands[i]?.[k]))}</td>`).join('')}</tr>`).join('')}</tbody>
      </table></div>`;
  }
  function csv(b,p,lever,rows,bands,manual=false){
    const cells=[
      ['Inside New York Hospitals projection','Scenario only','Nominal USD','Mix and cost weights in percent','Signed service and support changes in millions'],
      ['release',b.release],['site',b.id],['certificate',b.cert],['source','NY ICR 2024, Exhibits 26/26A and 46'],
      ['sourceURL','https://health.data.ny.gov/d/whw3-ek2d'],['version',1],
      ['baseStart',b.account?.start],['baseEnd',b.account?.end],['year convention','ICR cycles'],
      ['scope',marginTitle(b)],['selected definition',scope.AtlasPayers?.label(b.mode)],['mix',mixLabel(b,p,manual)],['net',b.f.net],['expense',b.f.expense],
      ['result',b.f.result],['other',b.account?.other],['nonOperating',b.account?.nonOperating],
      ['cash convention','Millions input. Interest and depreciation embedded. Proxies only.'],
      ['lever',lever],['seed',seed],['draws',bands.length?draws:0],
      ['input','value','label'],...Object.entries(fields).map(([key,[label]])=>[key,p[key],label]),
      [],[...Object.keys(rows[0]),...Object.keys(bands[0]||{})],
      ...rows.map((r,i)=>[...Object.values(r),...Object.values(bands[i]||{})])
    ];
    const cell=v=>{
      if(v==null)return '';
      if(typeof v==='number')return String(v);
      return '"'+(/^\s*[=+\-@]/.test(v)?"'":'')+String(v).replace(/"/g,'""')+'"';
    };
    return cells.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n';
  }
  function download(text,id){
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'}));
    a.download='projection-'+id+'.csv';
    document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),1500);
  }
  function inputs(p,names){
    return `<div class="prInputs">${names.split(' ').map(k=>{
      const [name,def,min,max]=fields[k];
      return `<label>${name}<input type="number" step="any" min="${min}" max="${max}"
        value="${p[k]??''}" data-param="${k}" ${def===null?'placeholder="Optional"':'required'}></label>`;
    }).join('')}</div>`;
  }
  function controls(b,p){
    const reference=Object.entries(b.ref);
    return `<h3>Assumptions</h3>
      <p class="muted">Annual changes compound from 2024. Dollar inputs are in millions. Presets replace all inputs.</p>
      <div class="prButtons"><button data-run="flat">Reset</button><button data-run="cost">Cost pressure</button>
      <button data-run="lift">Rate relief</button></div>
      <details open><summary>Annual changes · %</summary>
        ${inputs(p,'medicaid medicare commercial volume wages staff supplies inflation')}
        <small>Staffing and pay multiply. Supplies scale with served demand. Other costs follow their own rate.</small></details>
      <details><summary>Payer mix · %</summary>
        <p class="muted">Move percentage points from Medicaid to commercial each year. Use negative values for the reverse. Other payers retain base prices.</p>
        <div class="prButtons"><button data-run="selected">${b[b.mode]?'Use selected shares':'Use illustrative shares'}</button></div>
        ${inputs(p,'medicaidWeight medicareWeight commercialWeight shift')}
        <small>Mix uses revenue after payer allowances where available. The broad proxy applies the rate change to all HMO/PHSP Other, which can include Child Health Plus. Shared adjustments are allocated proportionally.</small></details>
      <details><summary>Costs & capacity · %</summary>
        <p class="muted">Shares of expense after entered interest and depreciation are illustrative. Length of stay and beds change annually.</p>
        ${inputs(p,'laborWeight supplyWeight occupancy stay beds')}
        <small>Leave occupancy blank for unlimited volume. Entering a value caps all base activity at 100% bed use.</small></details>
      <details><summary>Services & support · $M</summary>
        <p class="muted">Enter incremental annual dollars from year one. Use negatives for cuts. Added services sit outside the capacity limit. Avoid duplicating existing payments.</p>
        ${inputs(p,'lineRevenue lineCost aid grant')}</details>
      ${b.account?`<details><summary>Cash & capital · $M</summary>
        <p class="muted">Assume flat annual amounts after opening cash. Interest and depreciation are already in expense. Enter zero only if you intend it.</p>
        ${inputs(p,'cash depreciation interest principal capex')}
        ${reference.length?`<p class="muted">2024 reference amounts · ${reference.map(([k,v])=>fields[k][0]+' '+short(dollars(v))).join(' · ')}. Capital debt excludes other borrowing. Cash may be restricted. Reporting scopes differ.</p>
        <button data-run="reference">Copy available amounts</button>`:''}
        <p class="muted">Confirm comparability before using these figures. Copy replaces only listed inputs.</p></details>`:''}
      <details><summary>Conditional range</summary>
        ${inputs(p,'shock')}
        <small>Each year adds independent triangular shocks to demand, all three rates, pay, supplies and remaining cost growth. Width is the maximum change in percentage points. Use zero to turn shocks off.</small></details>`;
  }

  const memory=new Map();
  function mount(root,data,id,account=data.accounts?.byCert?.[data.sites[id]?.certificate]){
    let b;
    try{b=baseline(data,id,account)}
    catch(e){root.innerHTML=`<section class="card"><h2>Five-year projection</h2><p>${esc(e.message)}</p></section>`;return}
    const key=JSON.stringify([data.release,id,b.cert,!!account]);
    const saved=memory.get(key);
    let manual=!!saved?.manual;
    let p=saved?.p||defaults(b),lever=saved?.lever||'medicaid',exportData=null,suggestion=null;
    if(saved&&!manual)p={...p,...payerDefaults(b)};
    root.innerHTML=`<div class="projection">
      <section class="card">
        <div class="cardtop"><div><div class="eyebrow">What if · 2025–29</div><h2>Five-year projection</h2></div>
        <div class="inline"><button data-tab="finance">Check filing</button>
        <button class="primary" data-run="export">Export CSV</button></div></div>
        <p><b>${esc(b.f.name)}</b> · NY ICR 2024 · ${esc(b.cert)} · All sites on this certificate</p>
        ${account?.start&&account.end?`<p class="muted">Base period · ${esc(account.start)} to ${esc(account.end)}</p>`:''}
        <div class="prBase"><span>Net patient revenue <b>${money(b.f.net)}</b></span><span>Expense <b>${money(b.f.expense)}</b></span>
          <span>${marginTitle(b)} <b>${esc(pct(startingMargin(b)))}</b></span></div>
        <p class="muted">Years label reporting cycles. All five years are hypothetical, even for periods already past. Inputs stay in this tab for the selected site until reload.</p>
        ${!b[b.mode]?'<p class="hint">Selected shares unavailable. Defaults are illustrative. Edit them under Payer mix.</p>':''}
        ${account?'':'<p class="hint">Only patient service figures are available. The model adds incremental support to service revenue. Operating income, cash and debt metrics are unavailable.</p>'}
      </section>
      <div class="prGrid"><section class="card prControls">${controls(b,p)}</section>
        <div><section class="card">
          <div data-summary aria-live="polite" aria-atomic="true"></div>
          <div data-plot></div>
          <div class="prGoal">
            <h3>Reach a year-five margin</h3>
            <div class="inline"><label>Adjust annual rate<select data-lever>
              ${Object.entries(payers).map(([k,v])=>`<option value="${k}" ${lever===k?'selected':''}>${v}</option>`).join('')}
            </select></label>${inputs(p,'target')}
            <button data-run="apply" class="primary">Apply rate</button></div>
            <div data-recommend aria-live="polite"></div>
          </div>
        </section>
        <section class="card"><h3>Annual ledger</h3>
          <div data-ledger></div>
          <p class="muted">Demand and served activity start at 100. Expense includes labor, supplies, remaining costs, service changes and any embedded interest and depreciation. A dash means unavailable. Enter cash and capital inputs to test those outcomes when operating accounts are available.</p>
          <details><summary>How to read the results</summary>
            <p>Starting shares allocate net patient revenue at base prices. A mix shift moves exposure to rate changes. It does not assign a higher starting price to commercial cases.</p>
            <p>Support is operating revenue here. Other operating revenue and net nonoperating items stay flat when available. The break-even gap is the extra revenue needed for zero margin in each year.</p>
            <p>Cash change needs depreciation, capital spending and principal. Add depreciation to net income, then deduct spending and principal. Starting cash also enables closing balances and days cash. Days use 365 times nonnegative closing cash divided by expense less depreciation.</p>
            <p>Debt cover divides income plus depreciation and interest by interest plus principal. It requires all three inputs and positive debt service. Cash timing, working capital, new borrowing and restrictions are outside this model. These proxies cannot establish liquidity, covenant compliance or default risk.</p>
            <p>Negative share is the fraction of 500 simulated paths below zero that year. Ranges describe the selected assumptions. No historical error model or confidence level is implied.</p>
          </details>
        </section></div>
      </div>
    </div>`;
    const panel=root.querySelector('.projection');
    const find=k=>panel.querySelector(k),inputsList=[...panel.querySelectorAll('[data-param]')];
    const result=find('[data-summary]'),plot=find('[data-plot]'),rec=find('[data-recommend]');
    const table=find('[data-ledger]'),apply=find('[data-run="apply"]'),save=find('[data-run="export"]');
    function update(){
      try{
        const next={...defaults(b)};
        for(const el of inputsList){
          const k=el.dataset.param;
          if(el.validity.badInput)invalid('Check '+fields[k][0]+'.');
          next[k]=el.value===''?null:el.valueAsNumber;
        }
        const rows=project(b,next),last=rows.at(-1);
        p=next;lever=find('[data-lever]').value;
        memory.set(key,{p,lever,manual});
        const g=goal(b,p,lever);
        let bands=[];
        try{bands=distribution(b,p)}
        catch(e){if(!(e instanceof RangeError))throw e}
        result.innerHTML=`<div class="eyebrow">${marginTitle(b)} · Year five</div>
          <div class="prResult"><strong>${esc(pct(last.margin))}</strong>
          <span>${short(last.balance)} ${b.account?'operating result':'after support'}</span></div>
          <p>Starting weights · ${mixLabel(b,p,manual)} · Medicaid ${esc(pct(p.medicaidWeight))} · Medicare ${esc(pct(p.medicareWeight))} · Commercial ${esc(pct(p.commercialWeight))}</p>
          ${p.shift?`<p>Year five after shift · Medicaid ${esc(pct(last.medicaidWeight))} · Commercial ${esc(pct(last.commercialWeight))}</p>`:''}`;
        const clipping=rows.find(r=>r.demandIndex>r.volumeIndex+1e-8);
        const deficit=rows.find(r=>r.cash!==null&&r.cash<0);
        plot.innerHTML=chart(b,rows,bands,p.target)+
          (bands.length?`<p class="muted">Year five · ${esc(pct(bands[4].negativePct))} of 500 paths below zero under assumed shocks. This frequency depends on your inputs.</p>`:
            '<p class="hint">Range withheld. At least one shock path yields an invalid ledger. Reduce shock width or service cuts.</p>')+
          (clipping?`<p class="hint">Capacity first limits activity in ${clipping.year}.</p>`:'')+
          (deficit?`<p class="hint">Modeled cash turns negative in ${deficit.year}. The balance shows the cumulative shortfall.</p>`:'');
        suggestion=g.rate;
        rec.innerHTML=`<p>${g.reason||`<b>${esc(pct(g.rate))}</b> yearly ${payers[lever]} change is the lowest tested rate reaching the goal.`}
          With current rates, the year-five target needs <b>${money(g.funding)}</b> in extra support.</p>
          <small>Rate search runs from −25% to +25% in steps of 0.01 percentage point. Applying replaces the chosen annual rate. Support is a separate option for year five only.</small>`;
        table.innerHTML=ledger(b,rows,bands);
        apply.disabled=suggestion===undefined;
        exportData=csv(b,p,lever,rows,bands,manual);save.disabled=false;
      }catch(e){
        if(!(e instanceof RangeError))throw e;
        result.innerHTML=`<p class="hint">${esc(e.message)}</p>`;
        plot.innerHTML=table.innerHTML=rec.innerHTML='';
        exportData=null;apply.disabled=save.disabled=true;
      }
    }
    panel.oninput=e=>{
      if(['commercialWeight','medicaidWeight','medicareWeight'].includes(e.target.dataset.param))manual=true;
      update();
    };
    panel.onclick=e=>{
      const action=e.target.closest('[data-run]')?.dataset.run;
      if(!action)return;
      if(action==='export'){if(exportData)download(exportData,id);return}
      const changes={
        flat:defaults(b),cost:{...defaults(b),volume:-1,wages:4,supplies:5,inflation:2},
        lift:{...defaults(b),medicaid:4,medicare:2,commercial:4,wages:2,supplies:2,inflation:2},
        selected:payerDefaults(b),reference:b.ref,apply:{[lever]:suggestion}
      }[action];
      if(!changes)return;
      if(['flat','cost','lift','selected'].includes(action))manual=false;
      for(const el of inputsList)if(Object.hasOwn(changes,el.dataset.param))el.value=changes[el.dataset.param]??'';
      update();
    };
    update();
  }
  const api={baseline,defaults,mixLabel,project,goal,distribution,csv,mount};
  scope.AtlasProjection=api;
  if(typeof module!=='undefined')module.exports=api;
})(globalThis);
