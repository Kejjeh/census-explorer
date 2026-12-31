'use strict';
// The caller serves the verified December release on loopback and owns the viewport checks.
const fs=require('node:fs');
module.exports=async function(page,check,assert){
  const basis=page.locator('#commercial-basis');
  const select=async (mode,selector)=>{
    if(await basis.inputValue()!==mode)await basis.selectOption(mode);
    await page.locator(selector).first().waitFor({state:'visible'});
    assert.equal(await basis.inputValue(),mode);
  };
  const range=async (selector,value)=>page.locator(selector).evaluate((el,n)=>{
    el.value=String(n);
    el.dispatchEvent(new Event('input',{bubbles:true}));
  },value);
  const download=async selector=>{
    const [file]=await Promise.all([page.waitForEvent('download'),page.click(selector)]);
    return fs.readFileSync(await file.path(),'utf8');
  };

  await check('finance','#payer-profile .pyFocus');
  await select('expanded','#payer-profile .pyFocus');
  assert.match(await page.innerText('#payer-profile .pyFocus'),/\$905,860/);
  await select('core','#payer-profile .pyFocus');
  assert.match(await page.innerText('#payer-profile .pyFocus'),/\$647,752/);
  await select('expanded','#payer-profile .pyFocus');
  await page.click('#payer-profile [data-tab="mix"]');
  await check('','#mix-share');
  assert.match(page.url(),/#mix\?site=1176/);
  for(const [weight,share] of [[100,'3.65%'],[50,'3.13%'],[0,'2.61%']]){
    if(weight!==100)await range('#mix-weight',weight);
    assert.equal(await page.innerText('#mix-percent'),weight+'%');
    assert.equal(await page.innerText('#mix-share'),share);
  }
  assert.equal(await basis.inputValue(),'expanded');
  assert.match(await download('#mix-csv'),/,2024,2\.61,3\.65,/);

  await check('scenarios','[data-sc-basis]');
  await range('[data-scenario="commercial"]',5);
  assert.match(await page.innerText('[data-sc-finance]'),/\$905,860/);
  await check('brief','.bf-scenario');
  await select('core','.bf-scenario');
  assert.match(await page.innerText('.bf-scenario'),/Commercial revenue share 2\.61%/);
  // The built-in Open XML writer stores XML entries without compression.
  for(const ext of ['xlsx','pptx']){
    const content=await download('[data-brief="'+ext+'"]');
    assert.match(content,/Narrow commercial .* 2024 revenue share 2\.61%/);
    assert.doesNotMatch(content,/Broad commercial proxy/);
  }
  await check('scenarios','[data-sc-basis]');
  await select('core','[data-sc-basis]');
  assert.match(await page.innerText('[data-sc-finance]'),/\$647,752/);
  await range('[data-scenario="commercialWeight"]',3);
  await select('expanded','[data-sc-basis]');
  assert.match(await page.innerText('[data-sc-basis]'),/User-adjusted/);
  assert.equal(await page.inputValue('[data-scenario="commercialWeight"]'),'3');
  await page.click('[data-sc-mix="selected"]');
  assert.match(await page.innerText('[data-sc-finance]'),/\$905,860/);
  await page.click('[data-sc-reset="finance"]');

  await check('projection','[data-summary]');
  await page.fill('[data-param="commercial"]','5');
  await select('core','[data-summary]');
  assert.match(await page.innerText('[data-summary]'),/Narrow commercial/);
  assert.equal(await page.inputValue('[data-param="commercial"]'),'5');
  await page.locator('.prControls summary').filter({hasText:'Payer mix'}).click();
  await page.fill('[data-param="commercialWeight"]','3');
  await select('expanded','[data-summary]');
  assert.match(await page.innerText('[data-summary]'),/Manual mix/);
  assert.equal(await page.inputValue('[data-param="commercialWeight"]'),'3');
  await page.locator('.prControls summary').filter({hasText:'Payer mix'}).click();
  await page.click('[data-run="selected"]');
  const csv=await download('[data-run="export"]');
  assert.match(csv,/Broad commercial proxy/);
  assert.match(csv,/"commercialWeight",3\.65,/);
  assert.match(csv,/"commercial",5,/);
  await page.click('[data-run="flat"]');
};
