"""Rebuild the published hospital directory from a newer, pinned state download. Offline.

Only the two HFIS files change. The registry rules run unmodified on the new state rows and on the CMS,
county and locality facts the published registry already holds, so every site follows the same rules as before.
Reviewed evidence (systems, enrollments, Medicare reports) is carried over by ID. A change to a hospital's name,
type, certificate, main site, county or location stops the update, because the reviewed links rest on those.
The state blanks a site's coordinates for a while after it edits the record. Such a site keeps the point the state
published before, marked as such, as long as its ZIP code is unchanged.
"""
import hashlib
import json
import re
from pathlib import Path
from types import SimpleNamespace

from .config import CONFIG_DIR
from .hospitals import build_registry
from .retrieve import hospitals as retrieve

PINS = CONFIG_DIR / "state_retrieval.json"
STATE = ("nys_general", "nys_certification")
# Fields the reviewed links and the Atlas records rest on.
REVIEWED = ("name", "type", "operating_certificate", "main_site_fac_id", "county_fips", "lat", "lon")
CMS_COLUMNS = {"Facility ID": "ccn", "Facility Name": "name", "Address": "address", "City/Town": "city",
               "ZIP Code": "zip", "County/Parish": "county_parish", "Telephone Number": "phone",
               "Hospital Type": "hospital_type", "Hospital Ownership": "ownership",
               "Emergency Services": "emergency_services", "Hospital overall rating": "overall_rating_raw"}


def read_download(folder, pins, cfg):
    """Parsed state rows, metadata and source notes, after checking every file against its pinned hash."""
    out = {}
    for key in STATE:
        files = pins["sources"][key]
        raw = {}
        for kind, pin in files.items():
            raw[kind] = (Path(folder) / pin["file"]).read_bytes()
            if hashlib.sha256(raw[kind]).hexdigest() != pin["sha256"]:
                raise ValueError(pin["file"] + " differs from its pinned hash")
        src = cfg["sources"][key]
        header, rows, had_bom = retrieve.decode_csv(raw["data"])
        retrieve.check_header(key, header, src["expected_header"])
        meta, count = json.loads(raw["metadata"]), int(json.loads(raw["count"])[0]["count"])
        if meta["id"] != src["dataset_id"] or len(rows) != count:
            raise ValueError(f"{key}: {len(rows)} rows, but the state counts {count}")
        out[key] = [dict(zip(header, row)) for row in rows]
        out[key + ":metadata"] = meta
        out[key + ":source"] = dict(
            dataset_id=meta["id"], title=meta["name"], publisher=src["publisher"], attribution=meta.get("attribution"),
            license=(meta.get("license") or {}).get("name"), landing_page=src["landing_page"],
            rows_updated_at=meta["rowsUpdatedAt"], view_last_modified=meta.get("viewLastModified"),
            rows=len(rows), api_count=count, had_bom=had_bom)
    return out


def published_inputs(registry, rules):
    """The CMS and locality rows the registry rules read, restored from the registry they produced."""
    cms = [{**{column: e[field] for column, field in CMS_COLUMNS.items()}, "State": "NY",
            "Hospital overall rating footnote": ", ".join(n["code"] for n in e["overall_rating_footnotes"]),
            "Meets criteria for birthing friendly designation":
                "Y" if e["birthing_friendly"] == "Meets the criteria" else ""} for e in registry["cms_entities"]]
    codes = {name: fips for fips, names in registry["reports"]["counties"]["locality_duplicate_fips"].items()
             for name in names}
    for s in registry["sites"]:
        alias = rules["county_name_aliases"].get(s["county_name_hfis"], {})
        if s["locality_fips"]:
            codes[alias.get("locality", s["county_name_hfis"])] = s["locality_fips"]
    return {"cms_general": cms,
            "cms_footnotes": [{"Footnote": k, "Footnote Text": v} for k, v in registry["footnotes"].items()],
            "locality": [{"Type Code": "1", "County Name": k, "County FIPS": v} for k, v in codes.items()]}


def county_shapes(geography):
    """The published county file, in the form the registry rules read.

    It names three New York City counties by borough first, as in "Brooklyn (Kings County)".
    """
    def name(text):
        borough = re.fullmatch(r".+ \((.+) County\)", text)
        return borough[1] if borough else text.removesuffix(" County")
    return [dict(properties=dict(NAME=name(f["properties"]["name"]), GEOID=f["properties"]["GEOID"]),
                 geometry=f["geometry"]) for f in geography["features"]]


def update(registry, geography, folder, revision, built_at, pins=None):
    """Return the new (registry, certification). The published registry is not modified."""
    pins = pins or json.loads(PINS.read_text("utf-8"))
    if registry["retrieval_manifest_id"] != pins["base"]:
        raise ValueError("The published registry is not the one this update was reviewed against")
    cfg, rules = retrieve.load_config(), retrieve.load_rules()
    if (registry["retrieval_config_sha256"], registry["rules_sha256"]) != (
            retrieve.canonical_sha256(cfg), retrieve.canonical_sha256(rules)):
        raise ValueError("The registry rules changed since the published build")
    inputs = {**published_inputs(registry, rules), **read_download(folder, pins, cfg)}
    known = {s["county_name_hfis"] for s in registry["sites"]}
    family = retrieve.family_types(cfg)
    state_family = [r for r in inputs["nys_general"] if r["Description"] in family]
    if not {r["Facility County"] for r in state_family} <= known:
        raise ValueError("A site is in a county the published registry does not cover")

    before = {s["fac_id"]: s for s in registry["sites"]}
    kept = set()
    for row in state_family:
        old = before.get(row["Facility ID"])
        if (old and old["location_status"] == "valid" and old["zip5"] == row["Facility Zip Code"][:5]
                and not row["Facility Latitude"] and not row["Facility Longitude"]):
            row.update({"Facility Latitude": str(old["lat"]), "Facility Longitude": str(old["lon"])})
            kept.add(old["fac_id"])

    counts = registry["reports"]["counts"]
    sources, records = {}, {}
    for key, src in registry["sources"].items():
        if key in STATE:
            data = pins["sources"][key]["data"]
            sources[key] = inputs[key + ":source"]
            records[key + ":data"] = dict(retrieved_at=data["retrieved_at"], sha256=data["sha256"],
                                          content_bytes=data["bytes"], source_url=data["url"])
        else:
            sources[key] = {"reused_from_manifest": pins["base"], **src}
            records[key + ":data"] = dict(retrieved_at=src["retrieved_at"], sha256=src["sha256"],
                                          content_bytes=src["bytes"], source_url=src["source_url"])
    sources["nys_general"]["family_rows"] = len(state_family)
    inputs["records"] = records
    inputs["manifest"] = SimpleNamespace(
        manifest_id=pins["retrieval"], data_mode=registry["data_mode"], code_revision=None,
        inputs=dict(sources=sources, retrieval_config_sha256=registry["retrieval_config_sha256"]))
    new, certification = build_registry(inputs, cfg, rules=rules, county_shapes=county_shapes(geography),
                                        shapes_source=registry["county_shapes"])

    # These describe the unchanged CMS file, of which the published registry keeps only the New York rows.
    new["reports"]["counts"]["cms_rows"] = counts["cms_rows"]
    old_checks = {c["check_id"]: c for c in registry["reports"]["checks"]}
    for check in new["reports"]["checks"]:
        if check["check_id"] == "cms_ny_rows_match_api":
            check["detail"] = old_checks["cms_ny_rows_match_api"]["detail"] + ", reused"
        elif check["check_id"] == "general_family_rows_match_api":
            check["detail"] = (f"{len(state_family)} hospital-family rows. The state counted all "
                               f"{len(inputs['nys_general'])} rows, not this group separately")

    after = {s["fac_id"]: s for s in new["sites"]}
    hospitals = [{i: s for i, s in side.items() if s["type_group"] == "hospital"} for side in (before, after)]
    if set(hospitals[0]) != set(hospitals[1]):
        raise ValueError("The list of hospitals changed: " + ", ".join(sorted(set(hospitals[0]) ^ set(hospitals[1]))))
    for ident, s in hospitals[1].items():
        moved = [f for f in REVIEWED if s[f] != before[ident][f]]
        if moved:
            raise ValueError(f"Hospital {ident} needs a link review: {', '.join(moved)} changed")
    for ident, s in after.items():
        if "parent_system" in before.get(ident, {}):
            s["parent_system"] = before[ident]["parent_system"]
    note = (" The current state file leaves the point blank, so this is the one published for this facility ID in "
            + pins["base"] + ".")
    for ident in kept:
        after[ident]["location_reason"] += note
        after[ident]["map_reason"] += note
    new["reports"]["locations"]["kept_from_earlier_copy"] = sorted(kept, key=int)
    entities = {e["ccn"]: e for e in registry["cms_entities"]}
    for e in new["cms_entities"]:
        e.update({k: v for k, v in entities[e["ccn"]].items() if k not in e})
    new.update({k: v for k, v in registry.items() if k not in new})
    new.update(code_revision=revision, built_at=built_at)
    return new, certification


def differences(old, new):
    """Published fields that changed, per site or CMS entity ID."""
    out = {}
    for ident in sorted({*old, *new}, key=lambda i: (len(i), i)):
        if ident not in old or ident not in new:
            out[ident] = ["added" if ident in new else "removed"]
            continue
        fields = [k for k in sorted({*old[ident], *new[ident]}) if old[ident].get(k) != new[ident].get(k)]
        if fields:
            out[ident] = fields
    return out
