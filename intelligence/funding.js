'use strict';
(function(scope){
  const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const cash=v=>Number.isFinite(v)?v.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}):'—';
  const pct=v=>Number.isFinite(v)?(100*v).toFixed(2)+'%':'—';
  const source=(url,label)=>`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`;
  const pools=[[230,'Indigent care pool'],[357,'Professional education pool']];
  const adjustments=[...pools,[231,'Indigent care assessment'],[358,'Professional education contribution'],
    [356,'OMH / OASAS disproportionate share'],[361,'Intergovernmental transfer revenue'],
    [362,'Public indigent care adjustment'],[370,'Medicaid state-directed payment',2023]];
  const grants=[[90,'Government grants subtotal'],[187,'Delivery System Reform Incentive Payment',2014],
    [190,'Interim Access Assurance Fund (2014–15)',2014],[193,'Vital Access Provider (VAP)',2014],
    [196,'Vital Access Provider Assurance (VAPAP)',2016],[199,'Value Based Payment Quality Improvement',2016],
    [208,'Critical access hospital outside VAP',2017],[211,'Quality / sole community lump sum',2017],
    [214,'Health care worker bonus',2022]];
  const series=[...adjustments,...grants,[51,'Indigent care reported receipt']];
  const value=(row,line)=>line===230?row?.[1]:line===357?row?.[2]:line===51?row?.[3]:row?.[4]?.[line];
  const verified=(row,base)=>row&&!row[4].scope&&Number.isFinite(base?.net)&&base.net>0
    &&Number.isFinite(base.result)&&Number.isFinite(base.expense)&&base.net-base.expense===base.result;

  // Count only directly reported positive pool distributions present in three
  // consecutive filings. Test a loss once against fixed expenses.
  function stress(history,base,year,cut){
    const row=history.find(r=>r[0]===year);
    if(!verified(row,base)||!Number.isFinite(cut)||cut<0||cut>100)return null;
    const active=pools.filter(([n])=>[0,1,2].every(lag=>{
      const r=history.find(t=>t[0]===year-lag);
      return r&&!r[4].scope&&value(r,n)>0;
    }));
    if(!active.length)return null;
    const exposed=active.reduce((s,[n])=>s+value(row,n),0);
    const loss=exposed*cut/100, net=base.net-loss;
    if(net<=0)return null;
    return {active:active.map(p=>p[1]),exposed,loss,net,result:base.result-loss,margin:(base.result-loss)/net};
  }

  // Reviewed against four issuer announcements. Each record links one named
  // site to a project. Partnership ceilings are indivisible, preliminary amounts.
  const issuers=[
    ['2023-02-28','governor-hochul-announces-200-million-expand-emergency-departments-queens-and-rochester','Capital award'],
    ['2025-01-17','governor-hochul-unveils-transformative-investments-seven-hospitals-and-health-care','Preliminary capital ceiling'],
    ['2025-01-30','making-investments-bronx-governor-hochul-announces-support-new-safety-net-hospital-partnership','Preliminary partnership ceiling'],
    ['2026-04-30','governor-hochul-announces-137-million-awarded-expand-and-improve-inpatient-psychiatric-units','Psychiatric capital award']
  ];
  const projects=[
    ['1629',150000000,0,'Emergency department expansion'],['413',50000000,0,'Emergency department expansion'],
    ['1629',188000000,1,'Jamaica and Memorial Sloan Kettering cancer center'],
    ['1176',142000000,2,'SBH, Cityblock and Union Community Health Center'],
    ['676',616200,3,'Facility upgrades'],['411',547183,3,'Outdoor treatment space'],
    ['895',204660,3,'Accessible outdoor area'],['1630',4900000,3,'24-bed adolescent unit'],
    ['1169',762731,3,'Moses outdoor space'],['1168',649113,3,'Wakefield comfort room and renovations'],
    ['1626',750000,3,'Rooftop recreation'],['1454',750000,3,'Outdoor recreation'],
    ['210',750000,3,'Recreation space and solarium']
  ];
  function separate(data,id){
    const {ccn}=data.sites[id], rows=ccn?data.reports?.[ccn]||[]:[];
    const awards=projects.filter(p=>p[0]===String(id)).map(([,amount,k,name])=>{
      const [date,slug,status]=issuers[k];
      return `<p><b>${cash(amount)}</b> · ${status}<br>${name}<br>${source('https://www.governor.ny.gov/news/'+slug,'NY Governor · '+date)}</p>`;
    });
    return `<div class="grid2"><section class="card"><div class="eyebrow">CMS FY 2024 · CCN ${esc(ccn||'unlinked')}</div>
      <h2>Medicare provider report</h2>
      ${rows.length===1?`<p>${esc(rows[0].name)} · ${esc(rows[0].start)} – ${esc(rows[0].end)}</p>
        <p>Disproportionate share adjustment (DSH) <b>${cash(rows[0].dsh)}</b></p>
        <p>Indirect medical education <b>${cash(rows[0].ime)}</b></p>
        <p>Net revenue from Medicaid <b>${cash(rows[0].medicaid)}</b></p>
        <small>${source('https://data.cms.gov/data-api/v1/dataset/44060663-47d8-4ced-a115-b53b4c270acb/data-viewer','CMS report '+rows[0].id)} · Multiple sites may share a provider. These amounts can overlap patient revenue. A dash means unavailable.</small>`:
        '<p>Amounts withheld because the site has no unique FY 2024 provider report.</p>'}
      </section><section class="card"><div class="eyebrow">Selected projects · PFI ${esc(id)}</div><h2>State announcements</h2>
      ${awards.join('')||'<p>No direct match in the 13 selected announcements across four state releases. Other awards may exist.</p>'}
      <small>Project amounts cover the entire named project or partnership. They do not establish cash receipt, timing or a site allocation. Excluded from all simulations.</small>
      </section></div>`;
  }
  function detail(title,exhibit,definitions,row){
    const g=exhibit===46?36:37;
    return `<section class="card"><div class="eyebrow">Exhibit ${exhibit} · ${row[0]}</div><h2>${title}</h2>
      <p class="muted">${exhibit===46?'Signed effects within Exhibit 46 net patient revenue. Assessments and reversals can reduce it.':'Separate disclosures may overlap the grants subtotal. Never add these figures to estimate total support.'}</p>
      <table><thead><tr><th>Program · source cell</th><th>Reported USD</th></tr></thead>
      <tbody>${definitions.map(([line,label,first=2010])=>`<tr><td>${label}<small>${g}/${line}</small></td>
        <td>${row[0]<first||line===190&&row[0]>=2016?'N/A':cash(value(row,line))}</td></tr>`).join('')}</tbody></table></section>`;
  }
  function receipt(row){
    const [,icp,,aid]=row;
    const comparison=icp==null||aid==null?'One or both values unavailable.':icp===aid?'Both figures agree.':
      `<b>Difference of ${cash(icp-aid)}</b> (Exhibit 46 less Exhibit 50). Review the reporting basis and timing before interpreting this gap.`;
    return `<p class="fund-check"><b>Indigent care cross-check</b> · Exhibit 46 distribution ${cash(icp)} · Exhibit 50 reported receipt ${cash(aid)} (4930/51). ${comparison} Only the first enters the service revenue analysis.</p>`;
  }
  function trend(history,line,year){
    const years=Array.from({length:15},(_,i)=>2010+i);
    const values=years.map(y=>value(history.find(r=>r[0]===y),line));
    const max=Math.max(1,...values.filter(Number.isFinite).map(Math.abs));
    return years.map((y,i)=>{
      const v=values[i], known=Number.isFinite(v), label=cash(v);
      const bar=known?`<i style="height:${Math.abs(v)/max*100}%" class="${v<0?'fund-negative':''}"></i>`:'<span>—</span>';
      return `<button type="button" data-year="${y}" aria-pressed="${y===year}" aria-label="${y}, ${known?label:'unavailable'}" title="${y} · ${label}" ${history.some(r=>r[0]===y)?'':'disabled'}>
        <span class="fund-track">${bar}</span><span>${String(y).slice(-2)}</span></button>`;
    }).join('');
  }
  function mount(root,data,id){
    const cert=data.sites[id].certificate, pack=data.funding;
    if(pack?.version!==1||pack.release!==data.release)throw Error('Incompatible funding release');
    const history=pack.history[cert]||[];
    const count=Object.values(data.sites).filter(s=>s.certificate===cert).length;
    if(!history.length){
      root.innerHTML='<section class="card"><h2>No matching NY funding filing</h2><p>Missing disclosures do not imply zero funding. The provider and project checks below use separate identifiers.</p></section>'+separate(data,id);
      return;
    }
    let year=history[history.length-1][0];
    root.innerHTML=`<section class="card"><div class="eyebrow">Public funding · NY certificate ${esc(cert)} · ${count} current site${count===1?'':'s'}</div>
      <div class="cardtop"><h2>Funding history</h2><label>Program <select id="fund-line">${series.map(([n,label])=>`<option value="${n}">${label}</option>`).join('')}</select></label></div>
      <div class="fund-readout" aria-live="polite"></div>
      <div class="fund-trend" role="group" aria-label="Select filing year, 2010 to 2024"></div>
      <small>Choose a year to inspect the filing. Bar height shows absolute dollars. Rust indicates a negative value. A dash means unavailable, N/A means outside the field’s reporting period. Current site links may span earlier reporting changes.</small>
      <div class="fund-match"></div></section>
      <section class="card"><div class="eyebrow">Fixed expenses · conditional illustration</div><h2>What if repeated pool payments fell?</h2>
      <label class="fund-cut">Reduction <input type="range" min="0" max="100" step="1" value="10"><output>10%</output></label>
      <div class="fund-result" aria-live="polite"></div>
      <small>Only positive distributions present in each of three consecutive reconciled filings qualify. Past repetition offers no guarantee of renewal. Other funding, expenses and volumes stay fixed.</small></section>
      <div class="grid2 fund-ledger"></div>
      <p class="muted">The state-directed Medicaid line first appears in the 2023 dictionary. No separate amount is available for linked 2023 or 2024 filings. Total Medicaid revenue cannot identify these payments. ${source('https://www.health.ny.gov/facilities/hospital/vapap/','NY program context')}</p>
      ${separate(data,id)}`;
    const $=q=>root.querySelector(q), slider=$('.fund-cut input'), line=$('#fund-line'), chart=$('.fund-trend');
    function scenario(){
      const base=data.icr[year]?.[cert], cut=Number(slider.value);
      const s=stress(history,base,year,cut);
      $('.fund-cut output').textContent=cut+'%';
      $('.fund-result').innerHTML=s?`<div class="fund-kpis">
        <div>${year} eligible pools<b>${cash(s.exposed)}</b>${pct(s.exposed/base.net)} of net revenue</div>
        <div>Revenue lost<b>${cash(s.loss)}</b>${cash(s.net)} remaining</div>
        <div>Service result<b>${cash(s.result)}</b>from ${cash(base.result)}</div>
        <div>Service margin<b>${pct(s.margin)}</b>from ${pct(base.result/base.net)}</div></div>
        <p>Included pools · ${s.active.join(' and ')}</p>`:
        '<p>Scenario unavailable. It requires repeated payments, matching service totals and positive remaining revenue.</p>';
    }
    function draw(){
      const row=history.find(t=>t[0]===year), n=Number(line.value);
      const amount=value(row,n), link=data.icrSources?.[year];
      $('.fund-readout').innerHTML=`<strong>${cash(amount)}</strong> · ${link?source(link,'NY ICR '+year):year} · ${line.selectedOptions[0].textContent}`;
      chart.innerHTML=trend(history,n,year);
      $('.fund-match').innerHTML=(row[4].scope?'<p class="fund-alert">Exhibit 46 gross or net revenue differs from the service statement. The simulation is withheld.</p>':'')+receipt(row);
      $('.fund-ledger').innerHTML=detail('Patient revenue adjustments',46,adjustments,row)+detail('Grants and appropriations',27,grants,row);
      scenario();
    }
    chart.addEventListener('click',e=>{
      const button=e.target.closest('button[data-year]');
      if(!button||button.disabled)return;
      year=Number(button.dataset.year);
      draw();
      chart.querySelector('[aria-pressed="true"]').focus({preventScroll:true});
    });
    slider.addEventListener('input',scenario);
    line.addEventListener('change',draw);
    draw();
  }
  scope.AtlasFunding={mount,stress};
})(typeof window==='undefined'?globalThis:window);
