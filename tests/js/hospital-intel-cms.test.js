'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const cms=require('../../intelligence/cms');
test('all CMS files match the warehouse sources and independent coverage checks',async()=>{
  const catalog=require('../../config/cms_history_sources.json').sources,counts=require('../../config/cms_review.json');
  assert.equal(Object.keys(cms.sources).length,14);
  for(const [year,[url,digest,bytes,n,rows,ccns]] of Object.entries(cms.sources)){
    assert.equal(url,catalog[year].url);
    assert.deepEqual({sha256:digest,bytes,national_rows:n,rows,ccn_count:ccns},counts[year]);
  }
  await assert.rejects(cms.verify('2024',new Uint8Array(5)),/size/);
  await assert.rejects(cms.verify('2024',new Uint8Array(counts['2024'].bytes)),/changed/);
});
test('quoted CSV, irregular periods, missing values, valid zero and provider identity',()=>{
  const header='Name,State Code,Provider CCN,rpt_rec_num,Fiscal Year Begin Date,Fiscal Year End Date,Net Patient Revenue,Net Income,Cash on Hand and in Banks,Total Current Assets,Total Current Liabilities';
  const row='"A, ""name""\nwith line",NY,001234,7716,10/17/2011,12/31/2011,120,-4,,0,11';
  const data=cms.parse([header,row.replace(',NY,',',NJ,'),row].join('\r\n'));
  assert.deepEqual(data,[{ccn:'001234',id:'7716',start:'2011-10-17',end:'2011-12-31',days:76,net:120,income:-4,cash:null,assets:0,due:11}]);
  assert.throws(()=>cms.parse(header+'\n'+row.slice(0,-5)),/Incomplete/);
});
if(process.env.CMS_REVIEW_INPUT)test('verify every original CSV using browser checks',async()=>{
  const ids=new Set();let irregular=0;
  for(const [y,[url]] of Object.entries(cms.sources)){
    const b=fs.readFileSync(path.join(process.env.CMS_REVIEW_INPUT,path.basename(url)));
    for(const row of await cms.verify(y,b)){
      assert.ok(!ids.has(row.id));ids.add(row.id);
      if(![365,366].includes(row.days))irregular++;
    }
  }
  assert.equal(ids.size,2853);assert.equal(irregular,85);
});
