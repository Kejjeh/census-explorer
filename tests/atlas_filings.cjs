/* Run the staged Atlas page for every site and compare the filings it shows with the link review. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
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

// Only what the page touches while drawing a view.
function browser(html){
  const elements={},listeners={},storage={};
  const element=()=>({innerHTML:'',textContent:'',value:'',hidden:false,dataset:{},addEventListener(){},focus(){},querySelector:()=>null,querySelectorAll:()=>[]});
  const get=id=>elements[id]??=element();
  get('records').textContent=html.match(/id="records">(.+?)<\/script>/s)[1];
  const location={hash:'#profile/1176',protocol:'http:',pathname:'/atlas.html'};
  const window={addEventListener:(k,f)=>{listeners[k]=f},scrollTo(){},print(){}};
  const context=vm.createContext({window,location,crypto:globalThis.crypto,TextDecoder,TextEncoder,URLSearchParams,URL,Blob,structuredClone,
    setTimeout,clearTimeout,history:{replaceState(){}},navigator:{},
    localStorage:{getItem:k=>storage[k]??null,setItem:(k,v)=>{storage[k]=v}},
    document:{getElementById:get,querySelector:()=>null,querySelectorAll:()=>[],addEventListener(){},createElement:element,title:''},
    fetch:async url=>new Response(fs.readFileSync(path.join(site,url)))});
  for(const [,code] of html.matchAll(/<script>(.+?)<\/script>/gs))vm.runInContext(code,context);
  return {main:get('main'),open(hash){location.hash=hash;listeners.hashchange()},ready:()=>Boolean(listeners.hashchange)};
}
const plain=s=>s.replaceAll('&amp;','&').replaceAll('&#39;',"'").replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&gt;','>');

(async()=>{
  const expected=reviewed(),page=browser(fs.readFileSync(path.join(site,'atlas.html'),'utf8'));
  const until=async test=>{for(let i=0;i<600;i++){if(test())return;await new Promise(r=>setTimeout(r,50))}throw Error('Atlas did not load: '+page.main.innerHTML.slice(0,200))};
  await until(page.ready);
  await until(()=>page.main.innerHTML.includes('Patient service finances'));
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
