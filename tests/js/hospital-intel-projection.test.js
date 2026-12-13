'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
require('../../intelligence/payers');
const {baseline,defaults,mixLabel,project,goal,distribution,csv,mount}=require('../../intelligence/projection');
const M=1e6;
const f={net:100*M,expense:92*M,result:8*M,name:'Fixture'};
const a={...f,other:3*M,operating:11*M,nonOperating:-M,income:10*M,
  cash:20*M,depreciation:8*M,capitalInterest:4*M,capitalPrincipal:6*M,capex:10*M};
const data={commercialMode:'core',sites:{t:{certificate:'A'}},icr:{2024:{A:f}},payerMix:{A:[2500,3000,4000,2000]}};
const b=baseline(data,'t',a),p=defaults(b);
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+' differs from '+y);
test('verified base and every neutral year close exactly, optional outputs stay blank',()=>{
  assert.deepEqual(b.core,{medicaidWeight:40,medicareWeight:20,commercialWeight:25});
  assert.match(mixLabel(b,p),/Narrow commercial/);
  const rows=project(b,p);
  assert.deepEqual(rows.map(r=>r.year),[2025,2026,2027,2028,2029]);
  for(const r of rows){
    assert.equal(r.net,f.net);assert.equal(r.expense,f.expense);
    assert.equal(r.result,f.result);assert.equal(r.balance,a.operating);assert.equal(r.income,a.income);
    near(r.margin,1100/103);
    assert.deepEqual([r.flow,r.cash,r.days,r.cover],[null,null,null,null]);
  }
  const plain=baseline(data,'t'),r=project(plain,defaults(plain))[0];
  assert.equal(r.margin,8);assert.equal(r.income,null);
  const mixed=baseline({...data,payerMix:{A:[null,3000,4000,2000]}},'t');
  assert.equal(mixed.core,null);
  assert.match(mixLabel(mixed,defaults(mixed)),/Illustrative/);
  assert.equal(mixed.expanded.commercialWeight,30);
});
test('broad is the default for both split and mixed filers and CSV records overrides',()=>{
  for(const core of [null,2500]){
    const base=baseline({...data,commercialMode:undefined,payerMix:{A:[core,3000,4000,2000]}},'t');
    const params={...defaults(base),commercial:5};
    assert.equal(params.commercialWeight,30);
    const rows=project(base,params);
    assert.equal(rows[0].net,101500000);
    assert.match(mixLabel(base,params),/Broad commercial proxy/);
    assert.match(csv(base,params,'commercial',rows,[]),/including mixed HMO/);
    assert.match(csv(base,params,'commercial',rows,[],true),/Manual mix/);
  }
});
test('projection updates only calibrated weights and keeps manual edits through switches',()=>{
  function view(choice){
    const elements={'[data-lever]':{value:'commercial'}};
    const fields={};
    const panel={
      querySelector:key=>elements[key]??={},
      querySelectorAll:()=>Object.values(fields)
    };
    const root={querySelector:()=>panel,set innerHTML(html){
      for(const [,v,k] of html.matchAll(/value="([^"]*)" data-param="(\w+)"/g)){
        fields[k]={value:v,get valueAsNumber(){return +this.value},validity:{},dataset:{param:k}};
      }
    }};
    mount(root,{...data,release:'manual-switch-test',commercialMode:choice},'t');
    return {fields,summary:elements['[data-summary]'],
      edit(key,value){fields[key].value=value;panel.oninput({target:fields[key]})},
      restore(){panel.onclick({target:{closest:()=>({dataset:{run:'selected'}})}})}
    };
  }
  const broad=view('expanded');
  broad.edit('commercial','5');
  const narrow=view('core');
  assert.equal(narrow.fields.commercial.value,'5');
  assert.equal(narrow.fields.commercialWeight.value,'25');
  narrow.edit('commercialWeight','28');
  const manual=view('expanded');
  assert.equal(manual.fields.commercialWeight.value,'28');
  assert.match(manual.summary.innerHTML,/Manual mix/);
  manual.restore();
  assert.match(manual.summary.innerHTML,/Broad commercial proxy/);
  assert.equal(manual.fields.commercialWeight.value,30);
  assert.equal(manual.fields.commercial.value,'5');
});
test('compounding, annual mix shifts, signed service deltas and separate grants',()=>{
  const rows=project(b,{...p,commercial:10,shift:1,lineRevenue:2,lineCost:1,aid:-1,grant:4});
  for(const [i,r] of rows.entries()){
    const k=i+1;
    const expected=Math.round((75-k+(25+k)*1.1**k)*M)+2*M;
    assert.equal(r.net,expected);
    assert.equal(r.expense,93*M);
    assert.equal(r.revenue,expected+2*M+(i===0?4*M:0));
    assert.equal(r.balance,r.revenue-r.expense);
    assert.equal(r.income,r.balance-M);
    assert.equal(r.medicaidWeight+r.commercialWeight,65);
  }
  const expanded=project(b,{...p,...b.expanded,commercial:5});
  assert.equal(expanded[0].net,101500000);
});
test('capacity constrains revenue and supplies while wages and staffing compound separately',()=>{
  const r=project(b,{...p,...b.ref,laborWeight:50,supplyWeight:25,staff:5,wages:10,supplies:5,
    occupancy:80,beds:10,stay:10,volume:25})[1];
  near(r.occupancy,100);near(r.demandIndex,156.25);near(r.volumeIndex,125);
  assert.equal(r.net,125*M);
  assert.equal(r.labor,53361000);
  assert.equal(r.supplies,27562500);
  assert.equal(r.expense,r.labor+r.supplies+20*M+12*M);
  near(project(b,{...p,occupancy:100,stay:20,beds:8})[0].volumeIndex,90);
});
test('no double counting of interest, depreciation or principal, cash deficits and undefined coverage',()=>{
  const rows=project(b,{...p,...b.ref});
  for(const [i,r] of rows.entries()){
    assert.equal(r.expense,92*M);
    assert.equal(r.flow,2*M);assert.equal(r.cash,(20+2*(i+1))*M);
    near(r.days,365*r.cash/(84*M));near(r.cover,2.2);
  }
  assert.equal(project(b,{...p,...b.ref,principal:0,interest:0})[0].cover,null);
  const deficit=project(b,{...p,...b.ref,capex:40})[0];
  assert.equal(deficit.cash,-8*M);assert.equal(deficit.days,null);
  const noCash=project(b,{...p,...b.ref,cash:null})[0];
  assert.equal(noCash.cash,null);assert.equal(noCash.flow,2*M);
});
test('minimum feasible rate and supplemental funding independently meet the requested target',()=>{
  const q={...p,target:15,shift:2};
  const g=goal(b,q,'medicaid');
  const required=92/.85-103;
  assert.equal(g.rate,Math.ceil(10000*((1+required/30)**.2-1))/100);
  assert.equal(g.funding,Math.ceil(required*M));
  for(const d of [-1,0]){
    const r=project(b,{...q,medicaid:g.rate+d*.01}).at(-1);
    assert.equal(r.margin>=15,d===0);
    assert.equal((r.net>0),true);
    const alt=project(b,{...q,aid:(g.funding+d)/M}).at(-1);
    assert.equal(alt.margin>=15,d===0);
  }
  assert.match(goal(b,{...q,shift:8},'medicaid').reason,/No exposure/);
  assert.match(goal(b,{...q,target:50},'medicare').reason,/out of reach/);
  assert.equal(goal(b,{...p,target:-50},'commercial').rate,-25);
  assert.throws(()=>goal(b,q,'volume'),RangeError);
});
test('stress distribution is reproducible, ordered and degenerates at zero width',()=>{
  const q={...p,wages:10,volume:-2};
  const v=distribution(b,q);
  assert.deepEqual(v,distribution(b,q));
  for(const r of v)assert.ok(r.p05<r.p50&&r.p50<r.p95&&r.negativePct>=0&&r.negativePct<=100);
  assert.equal(v[4].negativePct,100);
  const flat=distribution(b,{...q,shock:0});
  for(const [i,r] of project(b,q).entries()){
    assert.deepEqual(flat[i],{p05:r.margin,p50:r.margin,p95:r.margin,negativePct:r.margin<0?100:0});
  }
  assert.throws(()=>distribution(b,{...p,lineRevenue:-99.99}),RangeError);
});
test('invalid ledgers, unverified accounts and implausible inputs fail closed',()=>{
  assert.throws(()=>baseline(data,'missing'),RangeError);
  assert.throws(()=>baseline({...data,icr:{2024:{A:{...f,result:0}}}},'t'),RangeError);
  assert.throws(()=>baseline(data,'t',{...a,income:0}),RangeError);
  for(const changes of [{medicaid:null},{volume:Infinity},{shift:-6},{shift:9},
    {laborWeight:99},{medicareWeight:90},{stay:2},{interest:93},{aid:-110},{lineCost:-100}]){
    assert.throws(()=>project(b,{...p,...changes}),RangeError);
  }
  const root={};mount(root,data,'missing');assert.match(root.innerHTML,/verified 2024/);
});
test('export records inputs, sources, every annual ledger and explicit missing values',()=>{
  const text=csv({...b,release:'=BAD()'},p,'medicaid',project(b,p),distribution(b,p));
  assert.match(text,/"'=BAD\(\)"/);
  assert.match(text,/"commercialWeight",25,/);
  assert.match(text,/"cash",,"Starting cash"/);
  assert.match(text,/"negativePct"/);
  assert.equal(text.split('\r\n').filter(s=>/^202[5-9],/.test(s)).length,5);
});
if(process.env.ATLAS_SCENARIO_SITE)test('verified local December release, every mapped 2024 certificate',async()=>{
  const {hydrateAtlas}=require('../../web/atlas-pages');
  const site=process.env.ATLAS_SCENARIO_SITE,overlay=process.env.ATLAS_SCENARIO_OVERLAY||site;
  const raw=fs.readFileSync(path.join(overlay,'atlas.html'),'utf8').match(/id="records">(.+?)<\/script>/s)[1];
  const digest=buf=>crypto.createHash('sha256').update(buf).digest('hex');
  require('../../intelligence/source.js');
  assert.equal(digest(raw),globalThis.AtlasSource.seedHash);
  const d=await hydrateAtlas(JSON.parse(raw),async ref=>{
    const bytes=fs.readFileSync(path.join(site,ref.file));
    assert.equal(digest(bytes),ref.sha256);
    return JSON.parse(bytes);
  },['2024']);
  const pack=fs.readFileSync(path.resolve(__dirname,'../../intelligence/NY-hospital-payers.json'));
  assert.equal(digest(pack),'27717ff2919d9fb72c0470a84c80a3912772e171720c562f2b42d95346dd6f4f');
  const payer=JSON.parse(pack);assert.equal(payer.release,d.release);
  d.payerMix=payer.payerMix;
  if(process.env.ATLAS_PROJECTION_ACCOUNTS){
    d.accounts=JSON.parse(fs.readFileSync(process.env.ATLAS_PROJECTION_ACCOUNTS,'utf8'));
    assert.equal(d.accounts.year,2024);
  }
  const certs=new Set(),core=new Set();let sites=0;
  for(const [id,s] of Object.entries(d.sites)){
    const filing=d.icr[2024][s.certificate];
    if(!filing)continue;
    const acct=d.accounts?.byCert[s.certificate];
    if(d.accounts)assert.ok(acct);
    const base=baseline(d,id,acct),params=defaults(base);
    for(const r of project(base,params)){
      assert.equal(r.result,filing.result);
      if(acct){assert.equal(r.income,acct.income);assert.equal(r.balance,acct.operating)}
    }
    for(const r of project(base,{...params,wages:4,supplies:5,inflation:2,volume:-1})){
      assert.equal(r.balance,r.revenue-r.expense);
      assert.ok(r.balance<=(acct?.operating??filing.result));
    }
    if(id==='1176'){
      assert.equal(project(base,{...params,commercial:5})[0].net-filing.net,905860);
      const narrow=baseline({...d,commercialMode:'core'},id,acct);
      assert.equal(project(narrow,{...defaults(narrow),commercial:5})[0].net-filing.net,647752);
    }
    sites++;certs.add(base.cert);if(base.core)core.add(base.cert);
  }
  assert.deepEqual([sites,certs.size,core.size],[195,127,105]);
});
