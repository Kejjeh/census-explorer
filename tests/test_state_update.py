"""The state update changes what the state changed and nothing else, or it stops."""
import copy
import hashlib
import json
import tempfile
import unittest
from pathlib import Path

from census_explorer import hospitals as H
from census_explorer import release_candidate, state_update
from tests.test_hospitals import CFG, COUNTIES, FakeFetcher, cert_row, fetch, gen_row, offline, temp_root

GEOGRAPHY = {"features": [dict(properties=dict(name=n, GEOID=c["properties"]["GEOID"]), geometry=c["geometry"])
                          for n, c in zip(("Test Borough (Albany County)", "St. Lawrence County", "Seneca"), COUNTIES)]}


class StateUpdate(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with offline(), temp_root() as root:
            fetch(root)
            cls.old, cls.cert = H.build_registry(H.load_inputs(root, None, CFG), CFG, county_shapes=COUNTIES,
                                                 shapes_source={"file": "synthetic"})
        cls.old["sites"][0]["parent_system"] = {"system": "S"}
        cls.old["cms_entities"][0]["quality"] = [1]
        cls.old["hospital_evidence"] = {"icr_year": 2023}

    def update(self, change=lambda rows: None, tamper=False):
        fake = FakeFetcher()
        change(fake.rows)
        pins = {"retrieval": "new", "base": self.old["retrieval_manifest_id"], "sources": {}}
        with tempfile.TemporaryDirectory() as tmp:
            for key in state_update.STATE:
                src, files = CFG["sources"][key], {}
                meta = fake(f"https://{src['domain']}/api/views/{src['dataset_id']}.json").body
                count = json.dumps([{"count": str(len(fake.rows[key]))}]).encode()
                for kind, raw in (("data", fake._body(key)), ("metadata", meta), ("count", count)):
                    name = f"{key}.{kind}"
                    (Path(tmp) / name).write_bytes(raw + (b"\n" if tamper else b""))
                    files[kind] = dict(file=name, url="u", retrieved_at="t", bytes=len(raw),
                                       sha256=hashlib.sha256(raw).hexdigest())
                pins["sources"][key] = files
            before = copy.deepcopy(self.old)
            with offline():
                out = state_update.update(self.old, GEOGRAPHY, tmp, "rev", "now", pins)
        self.assertEqual(self.old, before)
        return out

    def sites(self, registry):
        return {s["fac_id"]: s for s in registry["sites"]}

    def test_unchanged_rows_rebuild_the_published_registry(self):
        new, cert = self.update()
        for key in ("sites", "cms_entities", "footnotes", "definitions", "hospital_evidence", "county_shapes"):
            self.assertEqual(new[key], self.old[key], key)
        self.assertEqual(cert["sites"], self.cert["sites"])
        self.assertEqual((new["retrieval_manifest_id"], cert["retrieval_manifest_id"]), ("new", "new"))
        self.assertEqual(new["reports"]["counts"], self.old["reports"]["counts"])
        self.assertEqual(new["sources"]["cms_general"]["reused_from_manifest"], self.old["retrieval_manifest_id"])

    def test_only_the_sites_the_state_changed_differ(self):
        def change(rows):
            rows["nys_certification"].append(cert_row("505", "Hospital", "Bed", "ICU", "1,200", "Permanent", "12/01/2026"))
            rows["nys_general"] = [r for r in rows["nys_general"] if r["Facility ID"] != "707"]
            rows["nys_general"].append(gen_row("808", "Hospital Extension Clinic", main="505"))
        new, cert = self.update(change)
        self.assertEqual(state_update.differences(self.sites(self.old), self.sites(new)), {
            "505": ["certification_rows", "certified_beds", "linked_extensions", "operated_site_count"],
            "707": ["removed"], "808": ["added"], "0101": ["linked_extensions", "operated_site_count"]})
        self.assertEqual(cert["sites"]["505"][0]["certified_beds"], 1200)

    def test_a_blanked_point_keeps_the_earlier_one_and_says_so(self):
        def blank(rows, **more):
            for r in rows["nys_general"]:
                if r["Facility ID"] == "505":
                    r.update({"Facility Latitude": "", "Facility Longitude": ""}, **more)
        new, _ = self.update(blank)
        site = self.sites(new)["505"]
        self.assertEqual((site["lat"], site["lon"], site["map_status"]), (44.6, -75.0, "mapped"))
        self.assertIn("leaves the point blank", site["location_reason"])
        self.assertEqual(new["reports"]["locations"]["kept_from_earlier_copy"], ["505"])
        # A new ZIP code can mean a move, so the old point no longer stands.
        with self.assertRaisesRegex(ValueError, "505 needs a link review: lat, lon"):
            self.update(lambda rows: blank(rows, **{"Facility Zip Code": "99999"}))

    def test_a_change_the_links_rest_on_stops_the_update(self):
        def recertify(rows):
            next(r for r in rows["nys_general"] if r["Facility ID"] == "505")["Operating Certificate Number"] = "9H"

        def add(rows):
            rows["nys_general"].append(gen_row("909", "Hospital"))
        for change, message in ((recertify, "operating_certificate changed"), (add, "list of hospitals changed: 909")):
            with self.assertRaisesRegex(ValueError, message):
                self.update(change)
        with self.assertRaisesRegex(ValueError, "differs from its pinned hash"):
            self.update(tamper=True)


class Vouching(unittest.TestCase):
    def test_every_changed_file_is_digested_and_the_page_accepts_it(self):
        names = ["data/manifest.json", "data/hospitals/registry.json", "data/hospitals/certification.json"]
        digests = {"files": {n: c * 64 for n, c in zip(names, "abc")}, "inventory": list(names)}
        home = "{" + ",".join(f'"{n}":"{digests["files"][n]}"' for n in names) + "}"
        source = dict(rows_updated_at=1, rows=2, sha256="x")
        registry = dict(retrieval_manifest_id="new", built_at="now", code_revision="rev", sites=[1, 2],
                        sources=dict(nys_general=source, nys_certification=source))
        files = {names[1]: json.dumps(registry).encode(), names[2]: b"{}", "atlas.html": b"a"}
        manifest = {"hospitals": {"sources": {"nys_general": {}, "nys_certification": {}}}}
        out = release_candidate.vouch(files, {"models/app.js": b"m", "hospital-data.js": b"same"}, digests, manifest, home)
        listed = json.loads(out.pop("data/digests.json"))
        self.assertEqual(listed["files"], {n: hashlib.sha256(raw).hexdigest()
                                           for n, raw in {**out, "models/app.js": b"m"}.items()})
        embedded = json.loads(out["index.html"])
        self.assertEqual(embedded, {n: listed["files"][n] for n in names})
        self.assertEqual(json.loads(out["data/manifest.json"])["hospitals"]["sites"], 2)
        self.assertNotIn("hospital-data.js", listed["inventory"])
