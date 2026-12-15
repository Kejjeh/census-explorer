const test=require('node:test'),assert=require('node:assert/strict');
const {archiveWindows,payerChange}=require('../../web/hospital-compare.js');
const {systemReporters}=require('../../web/hospital-scorecard.js');

test('rising payer share can coincide with falling count, and omissions block the delta',()=>{
  const a=[100,[30],[],[true]],b=[50,[20],[],[true]];
  assert.deepEqual(payerChange(a,b,0,'Commercial',{}),{counts:[30,20],shares:[30,40],count:-10,points:10});
  b[2]=['Self Insured'];
  assert.equal(payerChange(a,b,0,'Commercial',{'self insured':'Commercial'}).points,null);
  assert.equal(payerChange(a,[90,[0],[],[true]],0,'Commercial',{}).count,-30);
});
test('reissues share a window; overlap is inclusive and missing dates never merge',()=>{
  const rows=[['2020','2015','2018',10],['2021','2015','2018',11],['2022','2018','2021',12],['2024',null,null,'N/A'],['2025',null,null,'N/A']];
  const w=archiveWindows(rows);assert.equal(w.length,4);
  assert.deepEqual(w.filter(x=>x.overlap).map(x=>x.latest[3]),[11,12]);
  assert.equal(w.find(x=>x.latest[3]===11).releases.length,2);
});
test('shared reporters are counted once and other systems and unlinked sites stay visible',()=>{
  const sites={a:{system:'X',ccn:'01'},b:{system:'X',ccn:'01'},c:{system:'Y',ccn:'01'},d:{system:'X'}};
  assert.deepEqual(systemReporters(sites,'X','ccn'),{groups:[{key:'01',ids:['a','b'],outside:['c']}],missing:['d']});
});
