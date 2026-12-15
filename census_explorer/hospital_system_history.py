"""Year-specific NY system reporting units from AHRQ, audited ICRs and SPARCS."""
import csv
import hashlib
import io
import json
import re
from collections import defaultdict
from .config import CONFIG_DIR
from .hospital_sparcs_history import annual_rows, ROOT as SPARCS

ROOT = CONFIG_DIR / "hospital_system_history"
# Reviewed display aliases for the same organization. Each vintage retains its AHRQ label.
ALIASES = {
    "19":"Albany Med Health System","87":"Bassett Healthcare Network","186":"Catholic Health (Long Island)",
    "1430":"Catholic Health (Western New York)","423":"Garnet Health","430":"The Guthrie Clinic",
    "537":"Kaleida Health","642":"MediSys Health Network","700":"Montefiore Health System",
    "711":"Mount Sinai Health System","717":"NYU Langone Health","730":"NYC Health + Hospitals",
    "731":"NewYork-Presbyterian","767":"Northwell Health","889":"Rochester Regional Health",
    "1038":"Stony Brook Medicine","1106":"Trinity Health","1126":"UPMC","1138":"United Health Services",
    "1179":"University of Rochester Medicine","1185":"University of Vermont Health Network","1252":"WMCHealth",
}


def pinned(file, digest):
    raw = file.read_bytes()
    if hashlib.sha256(raw).hexdigest() != digest:
        raise ValueError(f"Changed affiliation input: {file.name}")
    return raw


def system_rosters(year, hospitals, links, filings, sparcs_counts):
    by_cert = defaultdict(list)
    by_ccn = defaultdict(list)
    for r in filings:
        if r["year"] != year: continue
        cert = r["certificate"] or ""
        by_cert[cert[:7]].append(r)
        if r["ccn"]: by_ccn[r["ccn"]].append(r)
    totals, certs_by_pfi = defaultdict(int), defaultdict(set)
    for row in links:
        key = str(int(row["pfi"])) if str(row.get("pfi","")).isdigit() else ""
        if key and key != "0":
            totals[key] += int(row["n"])
            certs_by_pfi[key].add(row.get("certificate","").strip())
    if totals != sparcs_counts: raise ValueError(f"Annual certificate query disagrees with SPARCS totals in {year}")
    pfis = defaultdict(list)
    for pfi, codes in certs_by_pfi.items():
        if len(codes)!=1: continue
        stem = next(iter(codes))
        if not re.fullmatch(r"[0-9]{7}",stem): continue
        matches = by_cert[stem]
        if len(matches)==1 and matches[0]["certificate"]==stem+"H" and not matches[0]["issues"] and matches[0]["ccn"]:
            pfis[matches[0]["ccn"]].append(pfi)
    rosters, seen = {}, set()
    for r in hospitals:
        if r["hospital_state"]!="NY": continue
        hid=r["compendium_hospital_id"]
        if not hid or hid in seen: raise ValueError("Missing or duplicated AHRQ hospital ID")
        seen.add(hid)
        sysid,ccn=r["health_sys_id"],r["ccn"].strip()
        if not sysid: continue
        if not re.fullmatch(r"HSI[0-9]+",sysid): raise ValueError("Invalid AHRQ system ID")
        entry=rosters.setdefault(sysid,{"label":r["health_sys_name"],"members":[]})
        if entry["label"]!=r["health_sys_name"]: raise ValueError("Conflicting AHRQ system labels")
        filers=by_ccn[ccn]
        cert=filers[0]["certificate"] if len(filers)==1 and not filers[0]["issues"] and len(by_cert[filers[0]["certificate"][:7]])==1 else ""
        entry["members"].append([hid,r["hospital_name"],ccn,sorted(pfis[ccn]) if ccn else [],cert])
    return rosters


def load_history(history):
    pins=json.loads((ROOT/"pins.json").read_bytes())
    spars=json.loads((SPARCS/"pins.json").read_bytes())
    years,sources,annual={}, {}, {}
    for year,pin in pins.items():
        raw=pinned(ROOT/(year+".csv"),pin["sha256"])
        rows=list(csv.DictReader(io.StringIO(raw.decode("cp1252"))))
        ny=[r for r in rows if r["hospital_state"]=="NY"]
        ccns=[r["ccn"] for r in ny if r["ccn"]]
        if len(set(ccns))!=len(ccns): raise ValueError("Duplicate New York CCN in AHRQ release")
        links=json.loads(pinned(ROOT/(year+"-links.json"),pin["links_sha256"]))
        peer_rows,_=annual_rows(year,spars[year])
        counts=defaultdict(int)
        for pfi,_,_,n in peer_rows: counts[pfi]+=n
        years[year]=system_rosters(year,ny,links,history["records"],counts)
        sources[year]={**pin,"icr":history["sources"][year]["landing_page"],"sparcs":spars[year]["source"],
                       "ny_rows":len(ny),"no_system":sum(not r["health_sys_id"] for r in ny)}
        annual[year]=peer_rows
    return years,sources,annual


def aggregate(units, records, lookup=None):
    lookup=lookup or {}
    total,counts,partial,observed = 0,[0]*5,[False]*5,[]
    for unit,keys in units:
        usable=[(key,records.get(key)) for key in keys if records.get(key) and records[key][0]]
        if not usable: continue
        observed.append([unit,[key for key,_ in usable]])
        for _,row in usable:
            total+=row[0]
            for i,n in enumerate(row[1]):
                counts[i]+=n
                if not row[3][i] or any(lookup.get(l.strip().casefold())==i for l in row[2]): partial[i]=True
    return [total,counts,len(observed),len(units),partial,
            hashlib.sha256(json.dumps(sorted(observed),sort_keys=True).encode()).hexdigest()[:16]]


def build_system_data(sites, registry, service_records, emit, encode):
    from .hospital_payer_compare import mapping,mixes
    history=registry["hospital_evidence"]["history"]
    years,sources,annual=load_history(history)
    names={}; dates={}; certificates=defaultdict(set)
    for ident,s in sites.items():
        if s["certificate"]:certificates[s["certificate"]].add(s["system"])
        if s["system"]:
            evidence=next((g for g in registry["sites"] if g["fac_id"]==ident),{}).get("parent_system",{})
            dates[ident]=[evidence.get("year"),evidence.get("url"),evidence.get("basis")]
    alias={"HSI"+k.zfill(8):v for k,v in ALIASES.items()}
    for vintage in years.values():
        for key,r in vintage.items():names[key]=r["label"]
    # ID keys preserve distinct namesakes. Fixed and historical definitions stay selectable.
    fixed={}
    for ident,s in sites.items():
        if not s["system"]: continue
        key=next((k for k,v in alias.items() if v==s["system"]),"directory:"+s["system"])
        fixed.setdefault(key,[]).append(ident)
        names[key]=s["system"]
    names.update({k:v for k,v in alias.items() if k in names})
    def part(name,obj):
        raw=encode(obj);emit(name,raw)
        return {"file":name,"sha256":hashlib.sha256(raw).hexdigest()}
    groups,lookup=mapping()
    for y,rows in annual.items():
        service_records["sparcs","All inpatient discharges"][y]=mixes(rows,False,lookup)["All inpatient discharges"]
    units={}
    by_site=defaultdict(dict)
    for year,systems in years.items():
        for system_id,r in systems.items():
            for _,_,ccn,pfis,cert in r["members"]:
                for pfi in pfis:
                    if year in by_site[pfi]: raise ValueError("Multiple systems assigned to one historical site")
                    by_site[pfi][year]=[system_id,r["label"],ccn]
    for source in ("sparcs","payer"):
        fixed_units={}
        for key,ids in fixed.items():
            if source=="sparcs":fixed_units[key]=[(i,[i]) for i in ids]
            else:
                keys=sorted({sites[i]["certificate"] or "unlinked:"+i for i in ids})
                fixed_units[key]=[(c,[c] if len(certificates.get(c,()))==1 else []) for c in keys]
        units[source]=fixed_units
    def year_units(r,cat):
        return [(m[0],m[3] if cat=="sparcs" else ([m[4]] if m[4] else [])) for m in r["members"]]
    services=[]
    for (cat,label),periods in service_records.items():
        data={}
        for y,rows in periods.items():
            data[y]={"fixed":{k:aggregate(us,rows,lookup) for k,us in units[cat].items()},
                     "dated":{k:aggregate(year_units(r,cat),rows,lookup) for k,r in years.get(y,{}).items()}}
        token=hashlib.sha256(encode([cat,label])).hexdigest()[:16]
        services.append({"category":cat,"label":label,**part("systems-service-"+token+".json",data)})
    roster_parts={y:part("systems-roster-"+y+".json",v) for y,v in years.items()}
    site_labels={i:[s["name"],s["certificate"],dates.get(i)] for i,s in sites.items() if s["system"]}
    return part("systems-index.json",dict(names=names,fixed=fixed,sites=site_labels,site_history=part("systems-site-history.json",by_site),rosters=roster_parts,
          sources=sources,services=services,groups=groups,annual_sources=
          {y:r["landing_page"] for y,r in history["sources"].items()},sparcs_sources={y:p["source"] for y,p in json.loads((SPARCS/"pins.json").read_bytes()).items()}))
