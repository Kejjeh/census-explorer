'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const ctx={URLSearchParams,TextEncoder,Blob,esc:s=>String(s).replace(/&/g,'&amp;')};
for(const name of ['analysis','markets','exports'])vm.runInNewContext(fs.readFileSync(require.resolve('../../web/atlas-'+name+'.js'),'utf8'),ctx);
test('explains Bronx change and keeps an incomplete pair unavailable',()=>{
  assert.deepEqual(Array.from(ctx.splitChange(82534,81087,160474,165312)),[82534,2488,-3935,81087]);
  assert.equal(ctx.splitChange(1,null,20,30),null);
  assert.equal(ctx.splitChange(1,5,0,100),null);
});
test('occupied days use each consistent site-day once and quarantine conflicts',()=>{
  const row=(day,count)=>({as_of_date:day,total_staffed_acute_care:'100',total_staffed_acute_care_1:count});
  const stats=ctx.acuteStats([row('2026-02-12',90),row('2026-02-11',81),row('2026-02-13',null)]);
  assert.equal(stats.median,85.5);assert.equal(stats.high,1);
  const unique=ctx.acuteStats([row('2026-01-01',50),row('2026-01-01','50.0'),row('2026-01-02',13),
    row('2026-01-02',15),row('2026-01-03',''),row('2026-01-04',0)]);
  assert.equal(unique.median,25);assert.equal(unique.rates.length,2);
  assert.equal(unique.repeated,1);assert.equal(unique.conflicts,1);
});
test('ED subtotals protect small or suppressed components and their complements',()=>{
  const check=(a,b,c,d)=>Array.from(ctx.encounterCells({total_ed_encounters:a,treat_and_release_ed:b,ed_encounters_requiring:c,ed_encounters_admitted_as:d}));
  assert.deepEqual(check('17735','14644','10','3081'),[17735,14644,null,null]);
  assert.deepEqual(check('40','12','S','25'),[40,null,null,25]);
  assert.deepEqual(check(10,0,10,0),[null,null,null,null]);
  assert.deepEqual(check(42,27,0,15),[42,27,0,15]);
});
test('market callouts stay inside the SVG and clear other labels and markers',()=>{
 const blocks=[{x:330,y:210,width:30,height:30}];
 for(let i=0;i<4;i++){
   const box=ctx.marketBox(330+i,210,176,49,blocks);
   assert.ok(box&&box.x>=88&&box.y>=25&&box.x<=582&&box.y<=524);
   for(const b of blocks)assert.ok(Math.abs(b.x-box.x)>(b.width+box.width)/2||Math.abs(b.y-box.y)>(b.height+box.height)/2);
   blocks.push(box);
 }
});
test('same diagnosis and severity, leave one out with at least three comparators',()=>{
 const row=(id,n,c,v='1')=>[id,'name','720','label',v,'severity',n,null,null,c];
 const peers=[row('a',20,500),row('b',20,700),row('c',20,900)];
 const focus=row('f',20,840);
 const a=ctx.observedExpected([focus,...peers,row('f',12,420,'3'),row('q',4,820)],'f');
 assert.equal(a.total,20);assert.equal(a.eligible,32);assert.equal(a.index,120);
 assert.equal(ctx.observedExpected([focus,...peers.slice(1)],'f').index,null);
 assert.throws(()=>ctx.observedExpected([focus,focus,...peers],'f'));
});
test('SPARCS uses year-specific ZIP field names and statewide requests',()=>{
 for(const y of ['2019','2020','2021','2022','2023','2024']){
  const q=new URL(ctx.marketQuery(y,'https://health.data.ny.gov/d/example')).searchParams;
  const fields=(y==='2024'?'zip_code':'zip_code_3_digits')+',permanent_facility_id';
  assert.equal(q.get('$group'),fields);
  assert.equal(q.get('$select'),fields+',count(*) as n');
  assert.equal(q.has('$where'),false);
 }
 assert.throws(()=>ctx.marketQuery('2018','example'));
});
test('Excel workbook has a real ZIP directory, not a renamed CSV',async()=>{
 const b=Buffer.from(await ctx.atlasWorkbook({Example:[['ID','Text'],['0002','A & B']]}).arrayBuffer());
 assert.equal(b.readUInt32LE(0),0x04034b50);
 assert.equal(b.readUInt32LE(b.length-22),0x06054b50);
 assert.ok(b.includes('0002')&&b.includes('A &amp; B')&&b.includes('autoFilter'));
});
