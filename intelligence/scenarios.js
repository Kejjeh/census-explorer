'use strict';

// Illustrative counterfactuals on two distinct reporting units. No network calls.
(function(scope){
  const YEAR=2024;
  const numeric=Number.isFinite;
  const total=xs=>xs.reduce((s,x)=>s+x,0);
  const fmt=(v,d=0)=>numeric(v)?v.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
  const dollars=v=>numeric(v)?(v<0?'−':'')+'$'+fmt(Math.abs(v)):'—';
  const money=v=>Math.abs(v)<100000?dollars(v):(v<0?'−':'')+'$'+fmt(Math.abs(v)/1e6,2)+'M';
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const percent=v=>{
    const p=100*v;
    if(p!==0&&Math.abs(p)<.0005)return p>0?'&lt;0.001%':'−&lt;0.001%';
    return fmt(p,p!==0&&Math.abs(p)<.05?3:1)+'%';
  };
  const fSpec={
    volume:['Service volume',-30,30,.5,0,'%'],
    medicaid:['Medicaid rate',-25,25,.5,0,'%'],
    medicare:['Medicare rate',-25,25,.5,0,'%'],
    commercial:['Commercial rate',-25,25,.5,0,'%'],
    wages:['Labor unit cost',-20,25,.5,0,'%'],
    funding:['Funding change',-250,250,.5,0,'M'],
    spread:['Shock half-width',0,10,.5,3,' pp'],
    medicaidWeight:['Medicaid revenue share',0,100,.01,30,'%'],
    medicareWeight:['Medicare revenue share',0,100,.01,35,'%'],
    commercialWeight:['Commercial revenue share',0,100,.01,25,'%'],
    variable:['Variable expense share',0,100,1,30,'%'],
    labor:['Labor expense share',0,100,1,55,'%']
  };
  const cSpec={
    diversion:['Stays displaced',0,100,5,100,'%'],
    radius:['Search radius',1,150,1,20,' mi'],
    spare:['Assumed spare beds',0,30,1,8,'%'],
    days:['Assumed length of stay',1,20,.5,5,' days'],
    growth:['Added volume ceiling',0,50,1,15,'%'],
    decay:['Distance exponent',0,3,.25,1.5,'']
  };
  const defaults=spec=>Object.fromEntries(Object.entries(spec).map(([key,row])=>[key,row[4]]));
  function checked(spec,changes){
    const inputs={...defaults(spec),...changes};
    for(const [key,v] of Object.entries(inputs)){
      if(!Object.hasOwn(spec,key)||!numeric(v)||v<spec[key][1]||v>spec[key][2])throw RangeError('Invalid scenario input.');
    }
    if(spec===fSpec&&inputs.medicaidWeight+inputs.medicareWeight+inputs.commercialWeight>100+1e-9)
      throw RangeError('Medicaid, Medicare and commercial revenue shares must total 100% or less. Adjust the assumed shares.');
    return inputs;
  }

  // Changes in the same amount are booked once, with interaction effects assigned
  // to rate and labor lines at the changed level of activity.
  function ledger(f,a){
    const price=(a.medicaid*a.medicaidWeight+a.medicare*a.medicareWeight+a.commercial*a.commercialWeight)/10000;
    const scaledNet=Math.round(f.net*(1+a.volume/100));
    const scaledExpense=Math.round(f.expense*(1+a.volume*a.variable/10000));
    const net=Math.round(scaledNet*(1+price));
    const expense=Math.round(scaledExpense*(1+a.wages*a.labor/10000));
    const supplemental=Math.round(a.funding*1e6);
    const service=net-expense;
    const balance=service+supplemental;
    return {net,expense,service,margin:service/net,balance,
      gap:Math.max(0,-balance),delta:balance-f.result,
      bridge:[scaledNet-f.net,net-scaledNet,f.expense-scaledExpense,scaledExpense-expense,supplemental]};
  }

  function finance(f,changes={}){
    if(!f||![f.net,f.expense,f.result].every(Number.isSafeInteger)||f.net<=0||f.expense<0||f.net-f.expense!==f.result)
      throw RangeError('A complete 2024 ICR filing with positive net revenue and a reconciled service result is required.');
    const a=checked(fSpec,changes),base=ledger(f,a);
    let seed=3199241;
    const draw=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
    const drivers=['volume','medicaid','medicare','commercial','wages'];
    const results=[];
    for(let i=0;i<2000;i++){
      const sample={...a};
      for(const key of drivers)sample[key]+=a.spread*(draw()-draw());
      results.push(ledger(f,sample).balance);
    }
    results.sort((v,w)=>v-w);
    const sensitivity=drivers.map(key=>[fSpec[key][0],ledger(f,{...a,[key]:a[key]+1}).balance-base.balance]);
    const commercialImpact=base.balance-ledger(f,{...a,commercial:0}).balance;
    const otherShare=Math.round((100-a.medicaidWeight-a.medicareWeight-a.commercialWeight)*100)/100;
    return {...base,commercialImpact,otherShare,source:f.result,inputs:a,sensitivity,quantiles:[results[99],results[999],results[1899]],
      negativeFraction:results.filter(v=>v<0).length/results.length};
  }

  function validPoint(p){
    return Array.isArray(p)&&p.length===2&&p.every(numeric)&&Math.abs(p[0])<=90&&Math.abs(p[1])<=180;
  }
  function miles(p,q){
    const rad=Math.PI/180;
    const h=Math.sin((q[0]-p[0])*rad/2)**2+Math.cos(p[0]*rad)*Math.cos(q[0]*rad)*Math.sin((q[1]-p[1])*rad/2)**2;
    return 3958.8*2*Math.asin(Math.min(1,Math.sqrt(h)));
  }

  // Cap any sites whose allocation would exceed headroom, then redistribute
  // among remaining sites. Round once via largest remainders with stable ties.
  function allocate(demand,sites){
    if(!Number.isSafeInteger(demand)||demand<0||new Set(sites.map(s=>s.id)).size!==sites.length||
      sites.some(s=>!Number.isSafeInteger(s.cap)||s.cap<0||!numeric(s.weight)||s.weight<=0))
      throw RangeError('Invalid diversion parameters.');
    const destinations=sites.map(s=>({...s,added:0}));
    let active=destinations.filter(s=>s.cap>0),left=demand;
    while(active.length&&left>0){
      const weight=total(active.map(s=>s.weight));
      const excess=active.filter(s=>left*s.weight/weight>=s.cap);
      if(excess.length){
        for(const s of excess){s.added=s.cap;left-=s.cap}
        active=active.filter(s=>!s.added);
        continue;
      }
      const residues=active.map(s=>{
        const raw=left*s.weight/weight;
        s.added=Math.floor(raw);
        return {s,remainder:raw-s.added};
      }).sort((a,b)=>b.remainder-a.remainder||String(a.s.id).localeCompare(String(b.s.id)));
      left-=total(active.map(s=>s.added));
      for(const {s} of residues){
        if(!left)break;
        if(s.added<s.cap){s.added++;left--}
      }
      break;
    }
    if(left<0||left+total(destinations.map(s=>s.added))!==demand||destinations.some(s=>s.added>s.cap))
      throw Error('Displaced stays failed reconciliation.');
    return {destinations:destinations.sort((a,b)=>b.added-a.added||a.distance-b.distance||String(a.id).localeCompare(String(b.id))),
      unallocated:left,assigned:demand-left,demand};
  }
  function closure(data,id,changes={}){
    const a=checked(cSpec,changes),source=data.sites[id];
    const count=i=>data.mix?.[YEAR]?.[i]?.[0];
    const hasStays=i=>Number.isSafeInteger(count(i))&&count(i)>=11;
    if(!validPoint(source?.point)||!hasStays(id))
      throw RangeError('This hospital needs mapped coordinates and reportable 2024 inpatient discharges to simulate diversion.');
    const demand=Math.round(count(id)*a.diversion/100);
    const sites=[],excluded={coordinates:0,outside:0,missing:0,category:0};
    for(const [key,r] of Object.entries(data.sites)){
      if(key===String(id))continue;
      if(!validPoint(r.point)){excluded.coordinates++;continue}
      const distance=miles(source.point,r.point);
      if(distance>a.radius){excluded.outside++;continue}
      if(r.type==='Rural Emergency Hospital'){excluded.category++;continue}
      if(!hasStays(key)||!Number.isSafeInteger(r.beds)||r.beds<=0){excluded.missing++;continue}
      const stays=count(key);
      const bedCap=Math.floor(r.beds*365*a.spare/(100*a.days));
      const volumeCap=Math.floor(stays*a.growth/100);
      const cap=Math.min(bedCap,volumeCap);
      sites.push({id:key,name:r.name,point:r.point,stays,distance,beds:r.beds,bedCap,volumeCap,cap,
        weight:stays/Math.max(distance,1)**a.decay});
    }
    const allocation=allocate(demand,sites);
    return {...allocation,source:count(id),inputs:a,excluded,capacity:total(sites.map(s=>s.cap)),
      weightedMiles:allocation.assigned?total(allocation.destinations.map(s=>s.added*s.distance))/allocation.assigned:null};
  }

  const controls=(spec,keys,values)=>keys.map(k=>{
    const [text,min,max,step]=spec[k];
    return `<label class="scKnob"><span>${text}</span><output data-value="${k}">${display(spec,k,values[k])}</output>
      <input type="range" min="${min}" max="${max}" step="${step}" value="${values[k]}" data-scenario="${k}" aria-label="${text}" aria-valuetext="${display(spec,k,values[k])}"></label>`;
  }).join('');
  function display(spec,k,v){
    const unit=spec[k][5];
    if(unit==='M')return money(v*1e6);
    return String(v)+unit;
  }
  const stat=(label,v,sub)=>`<div class="stat"><small>${label}</small><strong>${v}</strong><small>${sub}</small></div>`;
  const note=text=>`<p class="muted scNote">${text}</p>`;
  const notice=text=>`<div role="status" class="scAlert">${esc(text)}</div>`;
  const signed=value=>(value>0?'+':'')+dollars(value);
  function financeOutput(f,v){
    const [lo,center,hi]=v.quantiles;
    const labels=['Volume effect on revenue','Rate effect at new volume','Variable expense effect','Labor cost effect','Funding outside service result'];
    const row=(label,amount,accent=false)=>`<tr class="${accent?'scTotal':''}"><th scope="row">${label}</th><td>${accent?dollars(amount):signed(amount)}</td></tr>`;
    const max=Math.max(1,...v.sensitivity.map(([,delta])=>Math.abs(delta)));
    return `<div class="stats">
      ${stat('Adjusted balance',money(v.balance),money(v.delta)+' change')}
      ${stat('Break-even gap',money(v.gap),'After funding change')}
      ${stat('Service margin',percent(v.margin),'Before funding change')}
    </div>
    <p><strong>Commercial rate impact &nbsp; ${signed(v.commercialImpact)}</strong> · ${v.inputs.commercial}% change on ${v.inputs.commercialWeight}% of revenue. Already included in the rate effect below. Other payers account for ${v.otherShare}% at unchanged rates.</p>
    <div class="scCompare">
      <div><h3>Where the balance changes</h3>
        <div class="scroll"><table class="scLedger"><tbody>
          ${row('2024 service result',v.source,true)}
          ${v.bridge.map((delta,i)=>row(labels[i],delta)).join('')}
          ${row('Adjusted balance',v.balance,true)}
        </tbody></table></div>
        ${note('Modeled service revenue '+money(v.net)+' less '+money(v.expense)+' expenses gives '+money(v.service)+' before the funding change.')}
      </div>
      <div><h3>Which inputs matter?</h3>
        ${note('Change in balance for an extra percentage point on one driver, all else held fixed.')}
        ${v.sensitivity.map(([label,amount])=>`<div class="scDriver"><div><span>${label}</span><b>${amount>0?'+':''}${money(amount)}</b></div><div class="scRail"><i class="${amount<0?'scLoss':''}" style="width:${100*Math.abs(amount)/max}%"></i></div></div>`).join('')}
      </div>
    </div>
    <div class="scRange"><div class="eyebrow">2,000 conditional simulations</div>
      <h3>${percent(v.negativeFraction)} of draws ended below zero</h3>
      <div class="scQuantiles">${[['5th percentile',lo],['Median',center],['95th percentile',hi]].map(([label,amount])=>`<div><small>${label}</small><b>${money(amount)}</b></div>`).join('')}</div>
      ${note('Volume, Medicaid, Medicare and commercial rates, and labor costs move independently around the settings using triangular shocks of up to ±'+v.inputs.spread+' percentage points. This tests your assumptions. It cannot estimate an actual failure probability.')}
    </div>`;
  }

  // Fixed projection at the focus site for orientation. Show the largest flows
  // without drawing routes between individual residences and hospitals.
  const geometries=new WeakMap();
  function mapMarkup(data,id,v,focus){
    const [lat,lon]=data.sites[id].point,stretch=Math.cos(lat*Math.PI/180);
    const radius=v.inputs.radius,zoom=135/radius;
    const x=lng=>(lng-lon)*69.093*stretch;
    const y=lt=>(lat-lt)*69.093;
    if(!geometries.has(data))geometries.set(data,new Map());
    const cache=geometries.get(data);
    if(!cache.has(id)){
      const shapes=Object.values(data.counties||{}).flatMap(c=>{
        const g=c.shape;
        if(!g)return [];
        const rings=g.type==='Polygon'?g.coordinates:g.coordinates.flat();
        const pts=rings.flat();
        const xs=pts.map(p=>x(p[0])),ys=pts.map(p=>y(p[1]));
        const near=(lo,hi)=>lo>0?lo:hi<0?-hi:0;
        return [{
          mx:near(Math.min(...xs),Math.max(...xs)),
          my:near(Math.min(...ys),Math.max(...ys)),
          path:rings.map(ring=>'M'+ring.map(([lng,lt])=>x(lng).toFixed(3)+','+y(lt).toFixed(3)).join('L')+'Z').join('')
        }];
      });
      if(cache.size>3)cache.clear();
      cache.set(id,shapes);
    }
    const shapes=cache.get(id).filter(s=>s.mx*zoom<250&&s.my*zoom<155).map(s=>`<path vector-effect="non-scaling-stroke" d="${s.path}"/>`).join('');
    const points=v.destinations.filter(s=>s.added);
    const selected=points.find(s=>s.id===focus)||points[0];
    const nodes=points.slice().reverse().sort((a,b)=>Number(a===selected)-Number(b===selected));
    const draw=s=>{
      const cx=x(s.point[1])*zoom,cy=y(s.point[0])*zoom,chosen=s===selected;
      const weight=Math.sqrt(s.added/points[0].added);
      return `<g fill="${chosen?'#a13f18':'#05776e'}"><title>${esc(s.name)} · ${fmt(s.added)} modeled stays</title>
        <path d="M0 0 Q${cx*.5-cy*.11} ${cy*.5+cx*.11} ${cx} ${cy}" stroke="${chosen?'#a13f18':'#05776e'}" stroke-width="${1+3*weight}" opacity="${chosen?1:.55}" fill="none"/>
        <circle cx="${cx}" cy="${cy}" r="${3+5*weight}" stroke="#fff" stroke-width="1.4"/></g>`;
    };
    return `<svg class="scMap" role="img" aria-label="Hospital diversion simulation, ${points.length} receiving sites" viewBox="-250 -155 500 310">
      <g stroke="#b5ced3" stroke-width="1" fill="#fffdf6" fill-rule="evenodd" transform="scale(${zoom})">${shapes}</g>
      <circle cx="0" cy="0" r="135" fill="#3fa792" fill-opacity=".06" stroke="#436777" stroke-dasharray="4 4"/>
      ${nodes.map(draw).join('')}
      <path d="M0 -8L8 0L0 8L-8 0Z" fill="#0e3043" stroke="#fff" stroke-width="1.4"/>
      <text x="-238" y="142" font-size="13" fill="#15364a">${radius} mi radius</text>
      </svg>
      ${selected?`<div class="scSelected"><b>${esc(selected.name)}</b> · ${fmt(selected.added)} modeled stays · ${fmt(selected.distance,1)} mi</div>`:''}
      ${note('◆ Focus site · Rust highlights the selected recipient. Larger circles mean more modeled stays. Lines connect site coordinates.')}`;
  }
  function diversionOutput(data,id,v){
    const sites=v.destinations.filter(s=>s.added);
    const e=v.excluded;
    return `<div class="stats">
      ${stat('Displaced stays',fmt(v.demand),'Of '+fmt(v.source)+' in 2024')}
      ${stat('Assigned',fmt(v.assigned),sites.length+' receiving sites')}
      ${stat('Unallocated',fmt(v.unallocated),'Outside modeled capacity')}
    </div>
    <div class="scCompare scCapacity">
      <div data-sc-map>${mapMarkup(data,id,v)}</div>
      <div><h3>Modeled recipients</h3>
       ${sites.length?`<div class="scroll"><table class="scTable"><thead><tr><th scope="col">Hospital</th><th scope="col">Miles</th><th scope="col">Added</th><th scope="col">Cap</th></tr></thead>
          <tbody>${sites.map((r,i)=>`<tr><td><button type="button" data-scpick="${esc(r.id)}" aria-pressed="${i===0}">${esc(r.name)}</button></td><td>${fmt(r.distance,1)}</td><td>${fmt(r.added)}</td><td>${fmt(r.cap)}</td></tr>`).join('')}</tbody></table></div>`:note('No stays assigned under these settings.')}
       ${note(fmt(v.capacity)+' modeled spaces across '+v.destinations.length+' eligible sites.'+(v.assigned?' Weighted mean site separation is '+fmt(v.weightedMiles,1)+' miles.':''))}
      </div>
    </div>
    <details><summary>Allocation method and coverage</summary>
      <p>Each site receives a weight equal to its 2024 stays divided by straight-line miles raised to the chosen exponent, with a one-mile floor. Zero exponent removes the distance penalty.</p>
      <p>Additional stays are capped at the smaller of the growth ceiling on existing stays and staffed beds × assumed spare fraction × 365 ÷ assumed length of stay. Excess is redistributed until the modeled spaces or the displaced stays run out.</p>
      <p>Excluded ${e.outside} outside the radius, ${e.coordinates} without coordinates, ${e.category} classified as rural emergency hospitals and ${e.missing} with missing or ineligible volume or staffing. Exclusions are sequential.</p>
      <p>Only NY sites with at least 11 published stays and positive staffed acute beds are eligible. Historical volume and a single adult acute bed snapshot use different dates and populations. Availability, service compatibility, patient origins, cross-border flows and travel times are unknown. This is a hypothetical stress test.</p>
    </details>`;
  }

  const history=new Map();
  function applyMix(s,data,id){
    const payer=scope.AtlasPayers,which=payer?.mode(data)||'expanded';
    const w=payer?.weights(payer.lookup(data,id),which);
    for(const key of ['commercialWeight','medicareWeight','medicaidWeight']){
      s.financeInputs[key]=w?w[key]:fSpec[key][4];
    }
    s.manual=false;
    s.basis=w?'NY ICR 2024 proxy · '+payer.label(which)+(which==='expanded'?' including mixed HMO/PHSP Other':''):
      'Illustrative payer shares · '+(payer?.label(which)||'Selected breakdown')+' unavailable';
  }
  // A switch on another tab can precede a direct export from the briefing.
  function refresh(data,id){
    const s=history.get(String(id));
    if(!s)return;
    if(s.release!==data.release||s.certificate!==data.sites[id]?.certificate){
      history.delete(String(id));return;
    }
    if(s.manual)return;
    applyMix(s,data,id);
    const f=data.icr?.[YEAR]?.[s.certificate];
    try{s.finance=f?finance(f,s.financeInputs):null}
    catch(e){if(!(e instanceof RangeError))throw e;s.finance=null}
  }
  function snapshot(id){
    const s=history.get(String(id));
    return s?JSON.parse(JSON.stringify(s)):null;
  }
  function summary(id){
    const s=history.get(String(id));
    if(!s)return '';
    return [s.finance?'2024 certificate '+s.certificate+' · adjusted balance '+money(s.finance.balance)+' · break-even gap '+money(s.finance.gap)+'. '+s.basis+'.':'',
      s.closure?'Site diversion · '+fmt(s.closure.demand)+' displaced, '+fmt(s.closure.assigned)+' assigned, '+fmt(s.closure.unallocated)+' unallocated.':''].filter(Boolean).join(' ');
  }
  function assumptions(id){
    const s=history.get(String(id));
    if(!s)return '';
    return (s.finance&&s.basis?s.basis+'. ':'')+[[s.finance?.inputs,fSpec],[s.closure?.inputs,cSpec]].filter(([v])=>v).map(([v,spec])=>
      Object.keys(spec).map(k=>spec[k][0]+' '+display(spec,k,v[k])).join(' · ')).join('. ');
  }

  function mount(root,data,id){
    id=String(id);
    const site=data.sites[id];
    if(!site)throw Error('Unknown facility.');
    const f=site.certificate?data.icr?.[YEAR]?.[site.certificate]:null;
    const count=Object.values(data.sites).filter(r=>r.certificate===site.certificate).length;
    const mix2024=scope.AtlasPayers?.lookup(data,id);
    const selected=scope.AtlasPayers?.weights(mix2024,scope.AtlasPayers.mode(data));
    const prev=history.get(id);
    const s=prev&&prev.release===data.release?prev:{id,release:data.release,certificate:site.certificate,
      financeInputs:defaults(fSpec),closureInputs:defaults(cSpec)};
    if(!s.manual)applyMix(s,data,id);
    history.set(id,s);
    root.innerHTML=`<div class="scenarioLab">
      <div class="scHeader"><div><div class="eyebrow">Scenario lab · separate exercises</div><h2>Stress-test finances and capacity</h2></div>
        <button type="button" data-sc-jump>Jump to diversion ↓</button>
      </div>
      ${note('Each exercise uses its own assumptions. Settings stay in this tab for the selected hospital. Shared links omit manual assumptions.')}
      <div class="scLayout" data-sc-finance></div>
      <div class="scHeader" tabindex="-1" data-sc-anchor><div><div class="eyebrow">Capacity stress test</div><h2>Where could displaced stays fit?</h2></div></div>
      ${note('Use 100% for a hypothetical full closure. Results show modeled slots among NY hospitals within the selected radius. They do not establish service compatibility, travel time or actual availability.')}
      <div class="scLayout" data-sc-closure></div>
    </div>`;
    const container=root.querySelector('.scenarioLab');
    const fin=container.querySelector('[data-sc-finance]'),div=container.querySelector('[data-sc-closure]');
    function renderFinance(){
      const inputs=s.financeInputs;
      if(!f){
        s.finance=null;
        fin.innerHTML=notice('No unique, verified 2024 filing for this certificate. Explore diversion below if site activity is available.');
        return;
      }
      const mix=data.mix?.[YEAR]?.[id],k=data.groups?.indexOf('Commercial')??-1;
      const observed=mix?.[3]?.[k]&&numeric(mix[1][k])&&mix[0]>=11?percent(mix[1][k]/mix[0]):'unavailable or withheld';
      fin.innerHTML=`<div class="card scControls">
          <div class="cardtop"><h3>Financial inputs</h3><button type="button" data-sc-reset="finance">Reset finances</button></div>
          ${controls(fSpec,['volume','medicaid','medicare','commercial','wages','funding','spread'],inputs)}
          <details open><summary>Assumed shares</summary>
            ${note('2024 private insurance and Blue Cross/Blue Shield inpatient stays at this site · '+observed+'. Revenue shares below cover all patient services in the filing.')}
            <p data-sc-basis class="muted">${esc(s.basis)}</p>
            <button type="button" data-sc-mix="selected">${selected?'Use selected shares':'Use illustrative shares'}</button>
            ${mix2024?note('2024 charges less payer allowances, scaled to net revenue. The broad proxy applies the rate change to all HMO/PHSP Other, which can include Child Health Plus.'):''}
            ${controls(fSpec,['medicaidWeight','medicareWeight','commercialWeight','variable','labor'],inputs)}
          </details>
          <button type="button" data-sc-stress>Try a cost squeeze</button>
        </div>
        <section class="card scOutput">
          <div class="eyebrow">2024 NY ICR · certificate ${esc(site.certificate)} · ${count} linked ${count===1?'site':'sites'}</div>
          <h3>${esc(f.name)}</h3>
          ${note('The entire filing is modeled once. Funding is a change outside service revenue. Exclude any amount already reflected in the rate assumptions.')}
          <div data-sc-results></div>
          <details><summary>Definitions and assumptions</summary>
            <p>Service volume scales baseline net revenue and the variable share of expenses. Payer rate changes affect their assumed shares of scaled revenue. Labor inflation applies to the assumed labor share of scaled expenses. Other rates and unit costs stay fixed.</p>
            <p>The adjusted balance adds the funding change to modeled patient service income. The break-even gap is the additional amount that would bring this balance to zero. It excludes other income, cash timing, debt service and funding eligibility.</p>
          </details>
        </section>`;
      recalc(true);
    }
    function renderClosure(){
      try{closure(data,id,s.closureInputs)}
      catch(e){s.closure=null;div.innerHTML=notice(e.message);return}
      div.innerHTML=`<div class="card scControls">
          <div class="cardtop"><h3>Diversion inputs</h3><button type="button" data-sc-reset="closure">Reset diversion</button></div>
          ${controls(cSpec,Object.keys(cSpec),s.closureInputs)}
          ${note('Spare beds are a hypothetical percentage of staffed adult acute beds. Each added stay uses the assumed number of bed-days.')}
        </div>
        <section class="card scOutput">
          <div class="eyebrow">2024 SPARCS · PFI ${esc(id)}</div><h3>${esc(site.name)}</h3>
          ${note('All-payer inpatient activity · staffed adult acute beds as of '+esc(data.capacity?.date||'the linked snapshot')+'.')}
          <div data-sc-results></div>
        </section>`;
      recalc(false);
    }
    function recalc(isFin){
      const results=(isFin?fin:div).querySelector('[data-sc-results]');
      try{
        if(isFin){
          s.finance=finance(f,s.financeInputs);
          results.innerHTML=financeOutput(f,s.finance);
        }else{
          s.closure=closure(data,id,s.closureInputs);
          results.innerHTML=diversionOutput(data,id,s.closure);
        }
      }catch(e){
        if(isFin)s.finance=null;else s.closure=null;
        results.innerHTML=notice(e.message);
      }
    }
    container.addEventListener('input',event=>{
      const el=event.target,k=el.dataset.scenario;
      if(!k)return;
      const isFin=Object.hasOwn(fSpec,k);
      const value=display(isFin?fSpec:cSpec,k,+el.value);
      el.setAttribute('aria-valuetext',value);
      el.closest('label').querySelector('output').textContent=value;
      if(k.endsWith('Weight')){
        s.manual=true;
        s.basis='User-adjusted payer shares · independent of the global definition';
        fin.querySelector('[data-sc-basis]').textContent=s.basis;
      }
      (isFin?s.financeInputs:s.closureInputs)[k]=+el.value;
      recalc(isFin);
    });
    container.addEventListener('click',event=>{
      const el=event.target.closest('button');
      if(!el)return;
      const d=el.dataset;
      if(d.scMix){
        applyMix(s,data,id);renderFinance();
        fin.querySelector('[data-sc-mix="'+d.scMix+'"]')?.focus({preventScroll:true});
      }else if(d.scReset==='finance'||d.scStress!==undefined){
        s.financeInputs=defaults(fSpec);applyMix(s,data,id);
        if(d.scStress!==undefined)Object.assign(s.financeInputs,{volume:-4,medicaid:5,medicare:-2,wages:6,funding:-10});
        renderFinance();
        fin.querySelector(d.scStress!==undefined?'[data-sc-stress]':'[data-sc-reset]')?.focus({preventScroll:true});
      }else if(d.scReset==='closure'){
        s.closureInputs=defaults(cSpec);renderClosure();
        div.querySelector('[data-sc-reset]')?.focus({preventScroll:true});
      }else if(d.scpick){
        for(const b of div.querySelectorAll('[data-scpick]'))b.setAttribute('aria-pressed',String(b===el));
        div.querySelector('[data-sc-map]').innerHTML=mapMarkup(data,id,s.closure,d.scpick);
      }else if(d.scJump!==undefined){
        const anchor=container.querySelector('[data-sc-anchor]');
        anchor.focus({preventScroll:true});anchor.scrollIntoView();
      }
    });
    renderFinance();renderClosure();
  }
  const api={mount,refresh,summary,assumptions,snapshot,finance,closure,allocate,miles};
  scope.AtlasScenarios=api;
  if(typeof module!=='undefined')module.exports=api;
})(globalThis);
