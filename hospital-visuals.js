'use strict';
const HospitalVisuals = (() => {
  const groups = {
    'Quality & safety':['safety','infection','readmissions','cms_outcomes','safety_composite','safety_volume','cms_hai','cardiac','maternity','hcahps','timely','cms_stars'],
    'Patients & capacity':['sparcs','payer','sparcs_los','sparcs_diagnosis','beds'],
    'Finance & prices':['finance','costs','hcris','medicare_ip','medicare_op','spending','prices','prices_southampton','prices_eastern','medicaid_rates','inpatient_rates','exempt_rates'],
    'Organizations':['projects','owners','changes','affiliations']
  };
  // Each metric is a source column. Identifiers, dates and procedure codes are never observations.
  const stats = {
    finance:[3,4,5,6,7,8],costs:[6,7,8,9,10],hcris:[5,6,7,8,9],medicare_ip:[4,5,6,7],medicare_op:[4,5,6,7],
    sparcs:[3],sparcs_los:[3],sparcs_diagnosis:[4],beds:[4],projects:[4],owners:[6],changes:[],affiliations:[],
    hcahps:[5,7,9,10,11],timely:[5,6],cms_hai:[4],cms_stars:[2],spending:[3,4],prices:[9,10,12,13],
    medicaid_rates:[4,5,6],inpatient_rates:Array.from({length:11},(_,i)=>i+2),exempt_rates:Array.from({length:16},(_,i)=>i+2)
  };
  // Fields that define comparable observations; CMS score units depend on the measure.
  const facets = {hcahps:[2,4,12,13],timely:[3,7,8],cms_hai:[2,7,8],costs:[3,5],sparcs:[2],
    sparcs_los:[2],sparcs_diagnosis:[3],beds:[2,3],projects:[3],owners:[4],changes:[4],affiliations:[2],
    medicare_ip:[3],medicare_op:[3],spending:[2],prices:[3,6,8],cms_stars:[3]};
  const base=k=>k.startsWith('prices')?'prices':k;
  const siteScopes=new Set(['safety','safety_composite','safety_volume','infection','maternity','cardiac','readmissions','beds','projects','costs','sparcs','sparcs_los','sparcs_diagnosis']);
  const colors=['#d1e7e0','#93c7b3','#46a18e','#167a73','#0a484c'];
  const decimal=new Intl.NumberFormat('en-US',{maximumFractionDigits:5});
  const dollars=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:0,maximumFractionDigits:2});
  const percent=new Intl.NumberFormat('en-US',{maximumFractionDigits:2});
  const format=n=>decimal.format(n);
  const moneyCols={finance:[3,4,5,6,7,8],costs:[7,8,9,10],hcris:[7,8,9],medicare_ip:[5,6,7],medicare_op:[5,6,7],
    spending:[4],projects:[4],prices:[9,12,13],medicaid_rates:[4,5,6],inpatient_rates:[2,3,4,8,9,10,11],exempt_rates:Array.from({length:15},(_,i)=>i+2)};
  const percentCols={hcahps:[5,11],owners:[6],prices:[10],inpatient_rates:[7,12],exempt_rates:[17]};
  function formatStat(dataset,idx,n,row){
    const k=base(dataset);
    if(moneyCols[k]?.includes(idx))return dollars.format(n);
    if(percentCols[k]?.includes(idx))return percent.format(n)+'%';
    if(!Object.hasOwn(stats,k) && row){
      const unit=[3,6,7].includes(idx)||(['safety','cardiac','readmissions'].includes(k)&&[14,15].includes(idx))?row[9]:'';
      if(unit==='%')return percent.format(n)+'%';
      if(unit)return format(n)+' '+unit;
    }
    if(k==='inpatient_rates'&&[5,6].includes(idx))return n.toLocaleString('en-US',{maximumFractionDigits:8});
    return format(n);
  }
  function signedScale(values){
    const low=Math.min(0,...values),high=Math.max(0,...values),range=high-low||1;
    const zero=-low/range*100;
    return {zero,bar(value){const point=(value-low)/range*100;return {left:Math.min(zero,point),width:Math.abs(point-zero)};}};
  }
  function signedTrack(value,scale){
    const track=text('span',''),fill=text('i',''),axis=text('span',''),b=scale.bar(value);
    track.className='histtrack signed';axis.className='zeroAxis';axis.style.left=scale.zero+'%';
    fill.style.left=b.left+'%';fill.style.width=b.width+'%';
    if(value<0)fill.className='negative';
    track.append(fill,axis);return track;
  }
  function number(v){
    if(v===null||v===undefined)return null;
    let s=String(v).trim().replace(/^\(([^()]+)\)$/,'-$1').replace(/,/g,'').replace(/%$/,'');
    s=s.replace(/^([+-]?)\$/,'$1');
    return /^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(s)&&Number.isFinite(Number(s))?Number(s):null;
  }
  function payerParts(label){
    const at=label.lastIndexOf(' · ');
    return at<0?null:[label.slice(0,at),label.slice(at+3)];
  }
  const payerLabels=typeof module==='object' && module.exports ? require('../config/hospital_payer_groups.json') : {"Commercial": ["Blue Cross", "Blue Cross/Blue Shield", "Insurance Company", "Private Health Insurance", "Commercial Indemnity Ins", "Commercial indemnity insurance", "Non Profit Indemnity Ins", "profit indemnity insurance", "Self Insured"], "Other government": ["Government", "Essential Plan 1, 2", "Essential Plan 3, 4", "Essential Plan 200-250", "CHAMPUS", "Department of Corrections", "Federal/State/Local/VA", "Other Federal Program", "Title V"], "Medicaid": ["Medicaid", "Medicaid FFS", "HMO/PHSP Medicaid"], "Medicare": ["Medicare", "HMO/Medicare"], "Other": ["", "Unknown", "Miscellaneous/Other", "Other Non-Federal Program", "Managed Care, Unspecified", "HMO/PSHP Other", "Self-Pay", "Uninsured Self Pay", "uninsured/self pay", "Courtesy", "Free (Charity, Hill-Burton)", "Free (charity, hill-buton)", "No Fault", "Workers Comp", "Workers Compensation"]};
  const payerOrder=Object.keys(payerLabels);
  const payerColor=['#166761','#be792d','#58458a','#3064aa','#767c79'];
  const labelIndex=new Map(Object.entries(payerLabels).flatMap(([group,labels])=>labels.map(label=>[label.trim().toLowerCase(),group])));
  function payerGroup(label){return labelIndex.get(label.trim().toLowerCase());}
  function payerMix(rows,dataset){
    const audited=dataset==='payer',groups=new Map(),seen=new Set(),bases=new Set(),ids=new Set();
    let denominator=null,sum=0,blank=0;
    for(const row of rows){
      ids.add(row[0]);
      const parts=audited?payerParts(row[2]):['All inpatient discharges',row[2]];
      if(!parts||!row[0]||ids.size!==1)return {error:'Choose one identified facility or reporting certificate.'};
      bases.add(parts[0]);
      if(bases.size>1||seen.has(parts[1].toLowerCase()))return {error:'The selected records do not form a unique set of payer lines for one service.'};
      seen.add(parts[1].toLowerCase());
      if(audited){
        if(row[13]!=='Verified filing')return {error:'The filing is disputed or unverified. A combined breakdown is unavailable.'};
        const d=number(row[4]);
        if(d===null||d<=0||denominator!==null&&d!==denominator)return {error:'A consistent positive service total is unavailable.'};
        denominator=d;
      }
      const label=parts[1],group=payerGroup(label),value=number(row[audited?5:3]);
      if(!group)return {error:"Payer label requires review: "+label};
      if(!groups.has(group))groups.set(group,{name:group,count:0,known:0,lines:[]});
      const bucket=groups.get(group);
      if(value===null&&audited&&row[8]==='Source omitted payer cell'){
        blank++;bucket.lines.push([label,null]);continue;
      }
      if(value===null||!Number.isSafeInteger(value)||value<0||audited&&row[8]!=='Published payer cell')return {error:'A payer count could not be verified.'};
      bucket.lines.push([label||'Unspecified in source',value]);bucket.count+=value;bucket.known++;sum+=value;
    }
    if(!audited)denominator=sum;
    if(!denominator)return {error:'No positive discharge or service total is available for this selection.'};
    if(sum!==denominator)return {error:'The reported payer counts do not reconcile to the service total.'};
    return {denominator,blank,groups:[...groups.values()].sort((a,b)=>payerOrder.indexOf(a.name)-payerOrder.indexOf(b.name))};
  }
  function summary(rows,index,eligible){
    let min=Infinity,max=-Infinity,count=0,whole=true;
    for(const r of rows){const n=number(r[index]);if(n===null||!eligible(r))continue;
      min=Math.min(min,n);max=Math.max(max,n);whole=whole&&Number.isInteger(n);count++;}
    if(!count)return {count:0,bins:[]};
    const bins=Array(min===max?1:8).fill(0);
    for(const r of rows){const n=number(r[index]);if(n!==null&&eligible(r))
      bins[min===max?0:Math.min(7,Math.floor(8*(n-min)/(max-min)))]++;}
    return {min,max,count,bins,whole};
  }
  const svgNS='http://www.w3.org/2000/svg';
  function svg(tag,attrs){
    const e=document.createElementNS(svgNS,tag);
    for(const [key,value] of Object.entries(attrs))e.setAttribute(key,value);
    return e;
  }
  function text(tag,value){const e=document.createElement(tag);e.textContent=value;return e;}
  function chart(rows,idx,eligible,category,label,display=format){
    const body=document.getElementById('chartBody'),caption=document.getElementById('chartNote');
    body.replaceChildren();
    let bars=[];
    if(idx<0){
      const counts=new Map();
      for(const r of rows){const label=r[category]||'Unspecified';counts.set(label,(counts.get(label)||0)+1);}
      bars=[...counts].sort((a,b)=>b[1]-a[1]).slice(0,8);
      caption.textContent='Record counts by '+label+' · '+format(rows.length)+' filtered records'+(counts.size>8?' · largest eight categories':'');
    }else{
      const s=summary(rows,idx,eligible);
      caption.textContent=s.count?format(s.count)+' numeric records of '+format(rows.length)+' filtered · '+label:'No comparable numeric values for this selection.';
      bars=s.bins.flatMap((n,i)=>{
        if(s.bins.length===1)return [[display(s.min),n]];
        const low=s.min+i*(s.max-s.min)/8,high=s.min+(i+1)*(s.max-s.min)/8;
        if(s.whole){
          const first=Math.ceil(low),last=i===7?s.max:Math.ceil(high)-1;
          if(first>last)return [];
          return [[first===last?display(first):display(first)+' – '+display(last),n]];
        }
        return [[display(low)+(i===7?' – ':' – <')+display(high),n]];
      });
    }
    const max=Math.max(1,...bars.map(x=>x[1]));
    for(const [label,n] of bars){
      const row=text('div',''),track=text('span',''),fill=text('i','');
      row.className='histrow';track.className='histtrack';fill.style.width=(n/max*100)+'%';
      track.append(fill);row.append(text('span',label),track,text('b',format(n)));body.append(row);
    }
    if(!bars.length)body.append(text('p','No records to chart.'));
  }
  function ranked(rows,idx,eligible,ascending,label,nameIndex,context,display=format){
    const values=rows.filter(r=>eligible(r)&&number(r[idx])!==null)
      .map(r=>({label:[r[nameIndex],...context.map(i=>r[i])].filter(Boolean).join(' · '),value:number(r[idx])}));
    values.sort((a,b)=>ascending?a.value-b.value:b.value-a.value);
    const top=values.slice(0,8),scale=signedScale(top.map(r=>r.value));
    const body=document.getElementById('chartBody');body.replaceChildren();
    document.getElementById('chartNote').textContent=top.length?
      top.length+' of '+format(values.length)+' numeric records · '+label+' · bars start at zero; negative values extend left':
      'No comparable numeric values for this selection.';
    for(const r of top){
      const line=text('div','');
      line.className='histrow';line.append(text('span',r.label),signedTrack(r.value,scale),text('b',display(r.value)));body.append(line);
    }
  }
  function makeMap(geo){
    const map=document.getElementById('nyMap'),layers=svg('g',{}),dots=svg('g',{});
    const proj=(lon,lat)=>[(lon+80)*75,(45.3-lat)*102];
    for(const feature of geo.counties.features){
      const g=feature.geometry,polys=g.type==='Polygon'?[g.coordinates]:g.coordinates;
      const d=polys.flatMap(poly=>poly.map(ring=>ring.map((p,i)=>(i?'L':'M')+proj(...p).map(v=>v.toFixed(1)).join(',')).join('')+'Z')).join('');
      layers.append(svg('path',{d,class:'county','fill-rule':'evenodd'}));
    }
    map.replaceChildren(layers,dots);
    return (rows,idx,eligible,metric,period,picked,isPeer,choose,display=format)=>{
      dots.replaceChildren();
      const info=document.getElementById('mapInfo'),legend=document.getElementById('mapLegend');
      const located=new Map();let unmapped=0;
      for(const row of rows){
        const id=String(row[0]).replace(/^0+(?=\d)/,'');
        const point=geo.points[id];
        if(!point){unmapped++;continue;}
        if(!located.has(id))located.set(id,{point,row,n:0});
        located.get(id).n++;
      }
      const values=[...located.values()].map(o=>idx<0?o.n:o.n===1&&eligible(o.row)?number(o.row[idx]):null);
      const nums=values.filter(n=>n!==null),lo=Math.min(...nums),hi=Math.max(...nums);
      const caption=format(located.size)+' mapped sites · '+format(unmapped)+' records without a verified current point';
      info.textContent=caption;
      legend.textContent=nums.length?'Scale  '+display(lo)+'  →  '+display(hi)+'  ·  gray = unavailable or multiple rows':'Gray = unavailable or multiple rows';
      const zoom=document.getElementById('mapZoom').value;
      map.setAttribute('viewBox',zoom==='nyc'?'425 431 75 72':zoom==='long'?'440 407 210 85':'4 9 650 493');
      let i=0;
      for(const [id,{row,n,point}] of located){
        const val=values[i++],[x,y]=proj(point[0],point[1]);
        const color=val===null?'#82919a':colors[hi===lo?2:Math.min(4,Math.floor((val-lo)/(hi-lo)*5))];
        let line=(row[1]||point[2])+' · PFI '+id+' · '+period+' · '+(idx>=0&&n>1?format(n)+' matching records; narrow filters for a site value':metric+' '+(val===null?'unavailable':display(val)));
        if(isPeer&&n===1){
          if(row[4]!==null && row[4]!==undefined && row[4]!=='')line+=' · denominator '+row[4];
          if(number(row[6])!==null && number(row[7])!==null)line+=' · published interval '+row[6]+' to '+row[7];
        }
        const dot=svg('circle',{cx:x,cy:y,r:zoom==='nyc'?0.95:zoom==='long'?2:4.3,fill:color,tabindex:'0',role:'button','aria-label':line+'. Compare or inspect this hospital.'});
        const title=svg('title',{});title.textContent=line;dot.append(title);
        if(picked.has(row[0]))dot.classList.add('selected');
        dot.onfocus=dot.onmouseenter=()=>{info.textContent=line;dot.classList.add('active');};
        dot.onblur=dot.onmouseleave=()=>{info.textContent=caption;dot.classList.remove('active');};
        dot.onclick=()=>choose(row);
        dot.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();choose(row);}};
        dots.append(dot);
      }
    };
  }
  return {groups,stats,facets,base,siteScopes,summary,number,formatStat,signedScale,signedTrack,payerParts,payerGroup,payerMix,payerColor,payerOrder,chart,ranked,makeMap};
})();
if(typeof module!=='undefined')module.exports=HospitalVisuals;
