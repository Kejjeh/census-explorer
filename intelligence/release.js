'use strict';
globalThis.AtlasRelease=(()=>{
 const pins={"accounts":"99484925e4a34699ec970f9d7edd31e9a16aeae530bcf9591e4293a17c435480","funding":"b608a0b4501437931fa583136bb746f98bfd48c5543d78a23c6994ec790c5f8f","benchmarks":"01cecfdf52bb46d8e4bfd6fdd3eb0890affaf90f19a5183a3d552ee103fffe60","evidence":"4ee982cf5c723681b78687fad75d4909e5059e4cd08b157ebf69842b63ddf856","access":"4eae7a9c9c21612bda05340de3f7452d5540fa184ca9c31522db6f0535cbda97","directed":"9fa4796780911bcc9f7dcb1ea83ee338f423038d5a6daa0949e8cc9b3296f1af","history":"0c0ce85c6072639fce2b48e26b4390e4500661a3c8a632df394cbc9eca4fb09e","quality":"fe1482e242404145aa20f05b6d1a82972fdbbcc475c0befb95c2f98b2dfd5fa6","contracts":"9062f1377bba6839885156339dfdb29485a43b0c3d1a85e53618a91bd29bb471"};
 async function load(data,key){
   if(!Object.hasOwn(pins,key))throw Error('Unknown summary');
   if(data[key])return;
   const want=pins[key],r=await fetch('./'+key+'.json?v='+want.slice(0,10),{mode:'same-origin',credentials:'omit',redirect:'error'});
   if(!r.ok)throw Error('Missing '+key+' summary.');
   const bytes=await r.arrayBuffer();
   const hash=await crypto.subtle.digest('SHA-256',bytes);
   if(Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('')!==want)
     throw Error('Source changed. Refresh to verify the '+key+' summary.');
   const pack=JSON.parse(new TextDecoder().decode(bytes));
   if(data.release!=='hospitals-20261212T234725+0000'||(pack.release||pack.source?.release||data.release)!==data.release)
     throw Error('Mismatched release for '+key);
   if(key==='access'){
     if(pack.product!=='ACS 5-year'||pack.geography!=='2023 US county'||pack.confidence!==90||pack.period!=='2019-2023'||Object.keys(pack.counties).length!==62||Object.keys(data.counties).length!==62||
       Object.keys(data.counties).some(k=>!pack.counties[k]))throw Error('County geography changed.');
     for(const [k,v] of Object.entries(data.counties))Object.assign(v,pack.counties[k]);
     data.vulnerabilitySource=pack.sources;
   }
   data[key]=pack;
 }
 return {load,pins};
})();
