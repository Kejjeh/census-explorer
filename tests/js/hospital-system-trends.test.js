const test=require('node:test'),assert=require('node:assert/strict');
const {joinable}=require('../../web/hospital-systems.js');
const {payerLines}=require('../../web/hospital-compare.js');

test('a line requires consecutive observations with identical reporting coverage',()=>{
  const a=[5,[],1,2,[],'membersA'];
  assert.equal(joinable(a,a,2020,2021),true);
  assert.equal(joinable(a,a,2018,2020),false);
  assert.equal(joinable(a,[...a.slice(0,5),'membersB'],2020,2021),false);
  assert.equal(joinable(a,[5,[],1,3,[],'membersA'],2020,2021),false);
});
test('drill-down preserves genuine zero, omitted, and newly introduced labels',()=>{
  const left={labels:['A','B','C'],rows:{x:[0,null,9]}},right={labels:['A','B','D'],rows:{x:[4,2,4]}};
  const lines=payerLines(left,right,'x','Other',{a:'Other',b:'Other',c:'Other',d:'Other'});
  assert.deepEqual(lines.map(x=>[x.label,x.counts,x.delta]),[['A',[0,4],4],['B',[null,2],null],['C',[9,-1],null],['D',[-1,4],null]]);
});
