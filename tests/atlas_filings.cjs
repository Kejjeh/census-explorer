/* Run the staged Atlas page for every site and compare the filings it shows with the link review. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {open,plain}=require('./atlas_page.cjs');
const site=path.resolve(process.argv[2]);

// The expected filings come from the reviewed table, not from the browser's copy of it.
function reviewed(){
  const lines=fs.readFileSync(path.join(__dirname,'../docs/platform/evidence/financial_links.csv'),'utf8').trim().split('\n');
  const cells=line=>[...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map(m=>m[1]===undefined?m[2]:m[1].replaceAll('""','"'));
  const names=cells(lines[0]),out={};
  for(const line of lines.slice(1)){
    const values=cells(line);
    assert.equal(values.length,names.length,line);
    const r=Object.fromEntries(names.map((k,i)=>[k,values[i]]));
    const own=out[r.pfi]??={name:r.name,years:{}};
    if(r.status==='covered')own.years[r.year]=r.filer;
  }
  return out;
}

(async()=>{
  const expected=reviewed(),page=await open(site);
  assert.equal(Object.keys(expected).length,218);
  const wrong=[];let shown=0;
  for(const [id,{name,years}] of Object.entries(expected)){
    page.open('#profile/'+id);
    const text=page.main.innerHTML;
    assert.ok(text.includes('Hospital profile · PFI '+id+'<'),'Profile did not open for '+id);
    const panel=text.slice(text.indexOf('Patient service finances'));
    const rows=Object.fromEntries([...panel.matchAll(/<td><a href="[^"]*">(\d{4})<\/a><small>([^<]*)<\/small><\/td>/g)].map(m=>[m[1],plain(m[2])]));
    shown+=Object.keys(rows).length;
    for(const y of new Set([...Object.keys(rows),...Object.keys(years)]))
      if(rows[y]!==years[y])wrong.push([id,name,y,'shown: '+(rows[y]??'none'),'reviewed: '+(years[y]??'none')].join(' | '));
  }
  assert.deepEqual(wrong.slice(0,8),[],wrong.length+' site-years at '+new Set(wrong.map(r=>r.split(' | ')[0])).size+' sites show the wrong filing');
  console.log(shown+' site-years at 218 sites show only the reviewed filing.');
})().catch(err=>{console.error(err.message);process.exitCode=1});
