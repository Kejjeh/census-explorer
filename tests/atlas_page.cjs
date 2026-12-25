/* Run the staged Atlas page without a browser, for checks that read every hospital profile. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');

// Only what the page touches while drawing a view.
function browser(site){
  const html=fs.readFileSync(path.join(site,'atlas.html'),'utf8');
  const elements={},listeners={},storage={};
  const element=()=>({innerHTML:'',textContent:'',value:'',hidden:false,dataset:{},addEventListener(){},focus(){},querySelector:()=>null,querySelectorAll:()=>[]});
  const get=id=>elements[id]??=element();
  for(const id of ['records','hfis'])get(id).textContent=html.match(new RegExp('id="'+id+'">(.+?)</script>','s'))[1];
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

async function open(site){
  const page=browser(site);
  const until=async test=>{for(let i=0;i<600;i++){if(test())return;await new Promise(r=>setTimeout(r,50))}throw Error('Atlas did not load: '+page.main.innerHTML.slice(0,200))};
  await until(page.ready);
  await until(()=>page.main.innerHTML.includes('Patient service finances'));
  return page;
}
// A reviewed evidence table as one object per row.
function csv(name){
  const lines=fs.readFileSync(path.join(__dirname,'../docs/platform/evidence',name),'utf8').trim().split(/\r?\n/);
  const cells=line=>[...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map(m=>m[1]===undefined?m[2]:m[1].replaceAll('""','"'));
  const names=cells(lines[0]);
  return lines.slice(1).map(line=>{
    const values=cells(line);
    if(values.length!==names.length)throw Error('Unreadable row '+line);
    return Object.fromEntries(names.map((k,i)=>[k,values[i]]));
  });
}
module.exports={csv,open,plain};
