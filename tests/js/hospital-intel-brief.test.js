'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const brief=require('../../intelligence/brief');
const files=require('../../intelligence/brief-files');

// Synthetic fixtures check structure and masking. No live records or network access.
function example(){
  const data={
    release:'fixture',sites:{'012':{name:'=A&B <Center>',county:'East',certificate:'002A'},'034':{certificate:'002A'}},
    groups:['Commercial','Medicaid'],mix:{2023:{'012':[100,[55,45],[],[true,true]]},2024:{'012':[120,[80,40],[],[true,true]]}},
    icr:{2023:{'002A':{name:'Foundation',result:3,net:100}},2024:{'002A':{name:'Foundation',result:-10,net:100,expense:110}}},
    sparcsSources:{2024:'https://health.data.ny.gov/d/test-2024'},icrSources:{2024:'javascript:alert()'}
  };
  const m={
    forecasts:{'012':[{year:2025,horizon:1,estimate:120,intervals:[{level:.8,lo:90,hi:180,coverage:.71}]}]},
    risk:{target:2025,flag:'Use caution.',sites:{'002A':{p:.62,baseline:.42}},folds:[{year:2024,n:30,brier:.22,baselineBrier:.23}]},
    alerts:[{year:2024,id:'002A',kind:'margin',flag:true},{year:2024,id:'034',kind:'volume',flag:true}]
  };
  return {data,m};
}
async function readZip(blob){
  const bytes=Buffer.from(await blob.arrayBuffer()),entries=new Map();
  let pos=0;
  while(bytes.readUInt32LE(pos)===0x04034b50){
    assert.equal(bytes.readUInt16LE(pos+8),0);
    const len=bytes.readUInt32LE(pos+18),name=bytes.readUInt16LE(pos+26);
    const filename=bytes.subarray(pos+30,pos+30+name).toString();
    assert.ok(!entries.has(filename));
    pos+=30+name;
    entries.set(filename,bytes.subarray(pos,pos+len).toString());
    pos+=len;
  }
  assert.equal(bytes.readUInt32LE(pos),0x02014b50);
  assert.equal(bytes.readUInt32LE(bytes.length-22),0x06054b50);
  assert.equal(bytes.readUInt16LE(bytes.length-12),entries.size);
  assert.equal(bytes.readUInt32LE(bytes.length-6),pos);
  for(const [path,entry] of entries){
    assert.doesNotMatch(entry,/<f>|NaN|undefined|Infinity|TargetMode="External"/);
    if(path.endsWith('.rels')){
      const base=require('node:path').posix;
      for(const [,target] of entry.matchAll(/Target="([^"]+)"/g))
        assert.ok(entries.has(base.join(base.dirname(base.dirname(path)),target)),target);
    }
  }
  return entries;
}
test('brief keeps nominal certificate finances and site counts separate and escapes text',()=>{
  const {data,m}=example(),d=brief.snapshot(data,'012',m);
  assert.equal(d.a.share,1/3);assert.equal(d.y.margin,-.1);assert.equal(d.flags.length,1);
  assert.match(d.scope,/2024 filing linked to 2 currently linked sites/);assert.match(d.marginText,/fell by 13.00 percentage points/);
  const html=brief.markup(d);
  assert.match(html,/=A&amp;B &lt;Center&gt;/);assert.doesNotMatch(html,/javascript:|<Center>|undefined|NaN/);
  assert.match(html,/90 – 180/);assert.match(html,/71.0%/);assert.match(html,/62.0%/);
});
test('tiny nonzero changes remain visible in brief narratives and editable PowerPoint text',async()=>{
  const {data}=example();
  data.mix[2023]['012'][0]=10000;
  data.mix[2024]['012'][0]=9999;
  data.icr[2023]['002A']={net:100000000,result:10000};
  data.icr[2024]['002A']={net:100000000,result:7400};
  const d=brief.snapshot(data,'012');
  assert.match(d.countText,/fell by 1 \(0\.010%\)/);
  assert.match(d.marginText,/fell by 0\.0026 percentage points/);
  assert.match(brief.markup(d),/0\.0074%/);
  const slides=await readZip(brief.deck(d));
  assert.match(slides.get('ppt/slides/slide2.xml'),/\$7,400/);
  assert.match(slides.get('ppt/slides/slide2.xml'),/0\.0074%/);
});
test('nulls, suppressed payer flags, small cells, missing finances and forecasts remain unavailable',()=>{
  const {data}=example();
  for(const row of [[83,[80,3],[],[true,true]],[83,[3,80],[],[true,true]],[140,[80,60],[],[true,false]],[8,[2,6],[],[true,true]]]){
    data.mix[2024]['012']=row;
    const d=brief.snapshot(data,'012');
    assert.equal(d.a.mcd,null);assert.equal(d.a.share,null);
  }
  delete data.sites['012'].certificate;
  const d=brief.snapshot(data,'012');
  assert.equal(d.a.stays,null);assert.equal(d.y.margin,null);
  assert.match(brief.markup(d),/Insufficient site history/);
  assert.doesNotMatch(brief.markup(d),/undefined|NaN|Infinity/);
});
test('export package relationships resolve, Excel values stay typed and scenario assumptions remain separate',async()=>{
  const {data,m}=example(),d=brief.snapshot(data,'012',m,{text:'Trial <5>',assumptions:'Volume adjustment 10%'});
  const book=brief.workbook(d),deck=brief.deck(d);
  assert.equal(book.type,files.types.xlsx);assert.equal(deck.type,files.types.pptx);
  const x=await readZip(book),p=await readZip(deck);
  assert.match(x.get('xl/workbook.xml'),/name="Scenario"/);
  assert.match(x.get('xl/worksheets/sheet7.xml'),/Volume adjustment 10%/);
  assert.match(x.get('xl/worksheets/sheet1.xml'),/=A&amp;B &lt;Center&gt;/);
  assert.match(x.get('xl/worksheets/sheet2.xml'),/r="C17" s="2"><v>120<\/v>/);
  assert.match(x.get('xl/worksheets/sheet2.xml'),/r="B17"[^>]*t="inlineStr"[^>]*><is><t[^>]*>012<\/t>/);
  assert.match(x.get('xl/worksheets/sheet3.xml'),/r="H16" s="4"><v>-0.1<\/v>/);
  assert.match(x.get('xl/worksheets/sheet3.xml'),/r="C16" s="2"><v>2<\/v>/);assert.doesNotMatch(x.get('xl/worksheets/sheet3.xml'),/r="C14"/);
  assert.equal([...p.keys()].filter(k=>/^ppt\/slides\/slide\d+\.xml$/.test(k)).length,4);
  assert.match(p.get('ppt/slides/slide2.xml'),/2024 filing linked to 2 currently linked sites/);
  assert.match(p.get('ppt/slides/slide3.xml'),/62.0%/);
  assert.match(p.get('ppt/slides/slide4.xml'),/Trial &lt;5&gt;/);
});

test('brief, workbook and deck show selected filing estimate independently of scenario weights',async()=>{
  require('../../intelligence/payers');
  const {data,m}=example();
  for(const [mode,narrow,pattern] of [[undefined,500,/Broad commercial proxy .* 2024 revenue share 19\.25%/],
    ['core',500,/Narrow commercial .* 2024 revenue share 5\.00%/],
    ['core',null,/Narrow commercial .* 2024 revenue share unavailable/]]){
    const d=brief.snapshot({...data,commercialMode:mode,payerMix:{'002A':[narrow,1925,3000,4000]}},'012',m);
    assert.match(brief.markup(d),pattern);
    const sheets=await readZip(brief.workbook(d));
    assert.match(sheets.get('xl/worksheets/sheet1.xml'),pattern);
    const filings=sheets.get('xl/worksheets/sheet3.xml');
    if(narrow===null)assert.doesNotMatch(filings,/r="M16" s="4"/);
    else assert.ok(filings.includes('r="M16" s="4"><v>'+d.commercialShare+'</v>'));
    assert.doesNotMatch(filings,/r="M15" s="4"/);
    assert.match((await readZip(brief.deck(d))).get('ppt/slides/slide2.xml'),pattern);
  }
});
