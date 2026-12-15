"""Attach separately reviewed system evidence to verified live HFIS sites."""
import json
from datetime import date
from urllib.parse import urlsplit

from .config import CONFIG_DIR


def attach_parent_systems(registry, catalog=None):
    for site in registry["sites"]:
        site.pop("parent_system", None)
    if registry["data_mode"] != "live":
        return
    if catalog is None:
        catalog = json.loads((CONFIG_DIR / "hospital_parent_systems.json").read_bytes())
    reviewed = date.fromisoformat(catalog["review_date"])
    sites = {s["fac_id"]: s for s in registry["sites"] if s["type_group"] == "hospital"}
    conflicts = {c["fac_id"] for c in registry["reports"]["duplicates"]["field_conflicts"]
                 if c["field"] in {"Facility Name", "Operating Certificate Number", "Facility Address 1"}}
    seen = set()
    for group in catalog["sources"]:
        url = urlsplit(group["url"])
        if (url.scheme != "https" or not url.hostname or url.username or url.password
                or not 1900 <= group["year"] <= reviewed.year
                or not all(group[k].strip() for k in ("system", "title", "basis"))):
            raise ValueError("Invalid hospital parent evidence")
        source = {k: v for k, v in group.items() if k != "sites"}
        source["review_date"] = reviewed.isoformat()
        for pfi, identity in group["sites"].items():
            if pfi in seen:
                raise ValueError(f"Duplicate reviewed parent for PFI {pfi}")
            seen.add(pfi)
            site = sites.get(pfi)
            if not site or pfi in conflicts:
                continue
            actual = {"name": site["name"], "certificate": site["operating_certificate"],
                      "address": site["address1"]}
            if identity == actual and all(actual.values()):
                site["parent_system"] = source
