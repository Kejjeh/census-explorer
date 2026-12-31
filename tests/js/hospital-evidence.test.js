'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {mount,history,diagnostics}=require('../../intelligence/evidence.js');
const evidence=require('../../intelligence/evidence.json');

test('All historical models display supported denominators, missing bands and no invalids',()=>{
  for(const key of Object.keys(evidence.review.scores)){
    const html=diagnostics(evidence.review,key);
    assert.match(html,/159 \/ 164/);
    assert.match(html,/175 \/ 180/);
    assert.doesNotMatch(html,/NaN|undefined|Infinity|\bnull\b/);
    assert.match(html,/Calibration bands/);
  }
});
test('Filing history distinguishes missing, unchanged and selected shifts',()=>{
  const shifts={a:null,b:{start:2010,year:2019,pp:-5}};
  assert.match(history(shifts,'a'),/No split/);
  assert.match(history(shifts,'b'),/−5.00 pp/);
  assert.match(history(shifts,null),/required/);
  assert.match(history(shifts,'constructor'),/required/);
});
test('Research tab ignores an incompatible release and switches models offline',()=>{
  const picker={value:'logit'}, box={};
  const root={querySelector:s=>s==='[data-model-review]'?picker:box};
  const data={evidence,sites:{1:{}},release:'older'};
  mount(root,data,1);
  assert.match(root.textContent,/unavailable/);
  data.release=evidence.source.release;
  mount(root,data,1);
  assert.match(root.innerHTML,/1,711/);
  assert.match(root.innerHTML,/1,001 of 1,024/);
  assert.match(box.innerHTML,/Logistic regression/);
  picker.value='blend';
  picker.onchange();
  assert.match(box.innerHTML,/Five-model average/);
});
