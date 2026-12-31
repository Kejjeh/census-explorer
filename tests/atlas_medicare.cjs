/* Compare the Medicare provider, ratings and cost report on every staged Atlas profile with the link review. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {csv,open,plain}=require('./atlas_page.cjs');
const site=path.resolve(process.argv[2]);

(async()=>{
  const reviewed=csv('medicare_links.csv'),page=await open(site),wrong=[];
  // Ratings come from the CMS directory in the registry, not from the page's own tables.
  const registry=JSON.parse(fs.readFileSync(path.join(site,'data/hospitals/registry.json'),'utf8'));
  const rating=Object.fromEntries(registry.cms_entities.map(e=>[e.ccn,e.overall_rating_status==='rated'?String(e.overall_rating):'—']));
  assert.equal(reviewed.length,218);
  let rated=0;
  for(const r of reviewed){
    page.open('#profile/'+r.pfi);
    const html=page.main.innerHTML,quality=html.slice(html.indexOf('<h2>Quality &'));
    const provider=quality.match(/Medicare CCN (\w+) · (\d+) linked sites\. (.*?)<\/p>/);
    const stars=quality.match(/Overall stars<\/div><strong>(.*?)<\/strong>/)[1];
    const report=(provider[3].match(/ · report (\w+)/)||[])[1]||'',reports=r.fy2024_report.split(' | ').filter(Boolean);
    const expected={ccn:r.ccn||'unlinked',sites:r.linked_sites,stars:rating[r.ccn]??'—',report:reports.length===1?reports[0].split(' ').at(-1):'',note:true};
    const shown={ccn:provider[1],sites:provider[2],stars,report,note:plain(provider[3]).includes(r.note)};
    if(JSON.stringify(shown)!==JSON.stringify(expected))wrong.push(`${r.pfi} ${r.name} | shown ${JSON.stringify(shown)} | reviewed ${JSON.stringify(expected)}`);
    rated+=stars!=='—';
  }
  assert.deepEqual(wrong.slice(0,8),[],wrong.length+' profiles show the wrong Medicare provider');
  console.log(`218 profiles show only the reviewed Medicare provider: ${reviewed.filter(r=>r.ccn).length} linked, ${rated} with a star rating.`);
})().catch(err=>{console.error(err.message);process.exitCode=1});
