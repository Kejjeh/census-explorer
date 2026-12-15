"""Compact, source-scoped history for the hospital comparison page."""
import hashlib
import json
import math
import re
from pathlib import Path
from collections import defaultdict


def as_number(value):
    if value is None or isinstance(value, bool) or value == "":
        return None
    try:
        number = float(value)
    except (ValueError, TypeError):
        return None
    return number if math.isfinite(number) else None


def unpack(payload):
    if isinstance(payload, list):
        return payload
    for col, labels in payload["dicts"].items():
        for row in payload["rows"]:
            row[int(col)] = labels[row[int(col)]]
    return payload["rows"]


def capacity_snapshot():
    config = Path(__file__).resolve().parents[1] / "config"
    pin = json.loads((config / "hospital_capacity_pin.json").read_bytes())
    raw = (config / pin["file"]).read_bytes()
    if hashlib.sha256(raw).hexdigest() != pin["sha256"]:
        raise ValueError("Hospital bed snapshot checksum mismatch")
    rows = json.loads(raw)
    if len(rows) != pin["rows"]:
        raise ValueError("Incomplete hospital bed snapshot")
    beds = {}
    for row in rows:
        code = row["facility_pfi"]
        if not re.fullmatch(r"[0-9]+", code) or row["as_of_date"][:10] != pin["date"]:
            raise ValueError("Invalid PFI or bed snapshot date")
        key = str(int(code))
        if key in beds:
            raise ValueError(f"Duplicate bed snapshot PFI {key}")
        n = as_number(row.get("total_staffed_acute_care"))
        if n is not None and (not n.is_integer() or n < 0):
            raise ValueError(f"Invalid bed count for {key}")
        beds[key] = None if n is None else int(n)
    return beds, {k: pin[k] for k in ("date", "landing", "url", "sha256", "rows")}


def reporters(registry, beds):
    conflicts = {item["fac_id"] for item in registry["reports"]["duplicates"]["field_conflicts"]
                 if item["field"] == "Operating Certificate Number"}
    return {s["fac_id"]: {"name": s["name"], "county": s["county_name"], "fips": s["county_fips"],
                          "city": s["city"], "type": s.get("type", ""),
                          "point": [s["lat"], s["lon"]] if s.get("map_status") == "mapped" else None,
                          "beds": beds.get(str(int(s["fac_id"]))) if s["fac_id"].isascii() and s["fac_id"].isdigit() else None,
                          "system": s.get("parent_system", {}).get("system", ""),
                          "certificate": "" if s["fac_id"] in conflicts else s["operating_certificate"]}
            for s in registry["sites"] if s["type_group"] == "hospital"}


def observation(row, category):
    value = as_number(row[3])
    note = str(row[8] or "")
    if category == "payer" and (row[13] != "Verified filing" or note != "Published payer cell"):
        return [None, " · ".join(filter(None, [str(row[13]), note]))]
    if value is None:
        return [None, note or "No numeric result published"]
    return [value, str(row[10] or ""), row[4], row[5], row[6], row[7], note]


def encode(obj):
    return json.dumps(obj, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode()


def build(registry, peer_manifest, peer_dir, emit):
    """Emit one small verified file per measure. Read only previously verified peer slices."""
    beds, capacity = capacity_snapshot()
    sites = reporters(registry, beds)
    certificates = {s["certificate"] for s in sites.values() if s["certificate"]}
    history = registry["hospital_evidence"]["history"]
    from .hospital_payer_compare import mapping, mixes
    group_names, payer_lookup = mapping()
    categories, mix_catalog = {}, {}
    source_parts, system_services = {}, {}
    cms_ids = {e["ccn"] for e in registry["cms_entities"]}
    kinds = ["safety", "infection", "payer"] + [k for k in ("sparcs", "cms_outcomes", "readmissions") if k in peer_manifest["datasets"]]
    for category in kinds:
        dataset = peer_manifest["datasets"][category]
        sources, measures, compositions = {}, defaultdict(dict), defaultdict(dict)
        for year, part in sorted(dataset["periods"].items()):
            source = "https://data.cms.gov/provider-data/dataset/632h-zaca" if category=="cms_outcomes" else part.get("url", dataset["url"])
            if category == "payer":
                source = history["sources"][year]["landing_page"]
            sources[year] = source
            payload = (peer_dir / part["file"]).read_bytes()
            if hashlib.sha256(payload).hexdigest() != part["sha256"]:
                raise ValueError(f"Changed comparison input: {part['file']}")
            rows = unpack(json.loads(payload))
            if category in ("payer", "sparcs"):
                # A legacy fixture may describe an individual metric without a service breakdown.
                applicable = [r for r in rows if category=="sparcs" or " · " in r[2]]
                lines = defaultdict(lambda: defaultdict(dict))
                for r in applicable:
                    service,label = r[2].rsplit(" · ",1) if category=="payer" else ("All inpatient discharges",r[2])
                    lines[service][r[0]][label] = r[5] if category=="payer" else r[3]
                for service, records in mixes(applicable, category=="payer", payer_lookup).items():
                    scope_ids = certificates if category=="payer" else sites
                    compositions[service][year]={i:v for i,v in records.items() if i in scope_ids}
                    system_services.setdefault((category,service),{})[year]=records
                    labels=sorted({l for item in lines[service].values() for l in item})
                    # A missing label (-1) is distinct from an explicitly omitted cell (null).
                    detail={"labels":labels,"rows":{i:[lines[service][i].get(l,-1) for l in labels]
                            for i,v in records.items() if i in scope_ids and v[0]}}
                    raw=encode(detail);sha=hashlib.sha256(raw).hexdigest()
                    name="lines-"+sha[:20]+".json"
                    emit(name,raw)
                    source_parts.setdefault((category,service),{})[year]=dict(file=name,sha256=sha)
            for row in rows:
                if category == "sparcs":
                    continue
                if category == "cms_outcomes" and not row[2].startswith(("READM_", "Hybrid_HWR ")):
                    continue
                entity, label, unit = row[0], row[2], row[9]
                if entity not in (certificates if category == "payer" else cms_ids if category == "cms_outcomes" else sites):
                    continue
                by_entity = measures[label, unit].setdefault(year, {})
                if entity in by_entity:
                    by_entity[entity] = [None, "Multiple source rows for this reporter and measure"]
                else:
                    by_entity[entity] = observation(row, category)
        if compositions:
            service_options = []
            for service, periods in sorted(compositions.items()):
                raw = encode(periods)
                digest = hashlib.sha256(raw).hexdigest()
                file = f"mix-{category}-{digest[:16]}.json"
                emit(file, raw)
                detail_raw=encode(source_parts[category,service]); detail_sha=hashlib.sha256(detail_raw).hexdigest()
                detail_name="line-index-"+detail_sha[:16]+".json"
                emit(detail_name,detail_raw)
                service_options.append(dict(label=service,file=file,sha256=digest,lines=dict(file=detail_name,sha256=detail_sha)))
            mix_catalog[category] = dict(services=service_options,sources=sources)
        if category == "payer":
            for service, periods in compositions.items():
                for year, records in periods.items():
                    for idx, name in enumerate(group_names):
                        key=(service+" · Group: "+name,"%")
                        measures[key][year]={i:([100*v[1][idx]/v[0],"",v[0],v[1][idx],None,None,
                            "Grouped reported counts"+(" · source lines omitted" if v[2] else "")] if v[0] and v[3][idx] else [None,"No reported payer line in this group"] if v[0] else v)
                            for i,v in records.items()}
        if category == "sparcs":
            for year,records in compositions["All inpatient discharges"].items():
                measures["Total inpatient discharges","discharges"][year]={i:[v[0],"","","",None,None,"All published primary payers"] for i,v in records.items() if v[0]}
            for group_index, name in enumerate(group_names):
                for year,records in compositions["All inpatient discharges"].items():
                    measures[name,"%"][year] = {i:([100*v[1][group_index]/v[0],"",v[0],v[1][group_index],None,None,"Primary payer"] if v[0] else v)
                                                for i,v in records.items()}
        options = []
        for (label, unit), periods in sorted(measures.items()):
            token = hashlib.sha256(encode([category, label, unit])).hexdigest()[:16]
            data = encode(periods)
            digest = hashlib.sha256(data).hexdigest()
            file = f"{category}-{token}-{digest[:12]}.json"
            emit(file, data)
            item=dict(id=token, label=label, unit=unit, file=file, sha256=digest)
            if category == "cms_outcomes":
                item["periods"] = sorted(periods)
            options.append(item)
        if len({m["id"] for m in options}) != len(options):
            raise ValueError("Duplicate comparison measure key")
        categories[category] = dict(measures=options, sources=sources)
    # The audited 2023 link can identify several campuses for one Medicare entity.
    evidence = registry["hospital_evidence"]
    linked = {e["ccn"]: [] for e in registry["cms_entities"]}
    for certificate, ids in evidence["sites_by_certificate"].items():
        ccn = evidence["reports"].get(certificate, {}).get("ccn")
        if ccn in linked:
            linked[ccn].extend(i for i in ids if i in sites and sites[i]["certificate"] == certificate)
    for ccn,ids in linked.items():
        for ident in set(ids):
            if sites[ident].get("ccn") and sites[ident]["ccn"]!=ccn:
                raise ValueError("Ambiguous Medicare crosswalk")
            sites[ident]["ccn"]=ccn
    from .hospital_cms_archive import publish
    archive = publish(emit) if "cms_outcomes" in kinds else None
    system_index=None
    if "sparcs" in kinds and "records" in history and registry.get("data_mode")=="live":
        from .hospital_system_history import build_system_data
        system_index=build_system_data(sites,registry,system_services,emit,encode)
    capacity["matched_sites"] = sum(s["beds"] is not None for s in sites.values())
    return encode(dict(sites=sites, capacity=capacity, cms_sites={k: sorted(set(v)) for k, v in linked.items()},
                       categories=categories, systems=system_index, archive=archive, mixes=mix_catalog, payer_groups=group_names, payer_labels={label:group_names[i] for label,i in payer_lookup.items()}, hfis=registry["dates"]["nys"]))
