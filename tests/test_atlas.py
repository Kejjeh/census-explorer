"""Offline checks for reporting scope, numeric values and candidate snapshots."""
import unittest
from unittest import mock
import tempfile
import json
from pathlib import Path
from census_explorer import atlas, atlas_pages, atlas_refresh


class AtlasTests(unittest.TestCase):
    def test_latest_readmission_release_preserves_suppression(self):
        old = ["2025-01", "2023", "2024", 13.2, "70", "", "", ""]
        newer = ["2025-02", "2023", "2024", "Not Available", "", "", "", "Suppressed"]
        result = atlas.release_windows({"001": [newer, old]})
        self.assertEqual(len(result["001"]), 1)
        self.assertIsNone(result["001"][0][3])

    def test_cost_reports_do_not_replicate_a_campus(self):
        pin = {"sha256": "test"}
        records = {str(i): dict(ccn="001", npr=42) for i in range(2)}
        raw = dict(input=pin, fields=atlas.CMS_FIELDS, reports=records)
        rows = [["001", "Hospital", str(i), "", "", None, None, "42"] for i in range(2)]
        self.assertEqual(len(atlas.cost_reports(raw, pin, rows)["001"]), 2)
        for bad in [rows[:1], rows + rows, [rows[0], ["002"] + rows[1][1:]]]:
            with self.assertRaises(ValueError):
                atlas.cost_reports(raw, pin, bad)

    def test_finance_coverage(self):
        good = ["A", "Filer", "Report", "100", "80", "90", "-10", "", "0", "Verified filing"]
        bad = ["B"] + good[1:-1] + ["Disputed certificate"]
        self.assertEqual(set(atlas.finance([good, bad])), {"A"})
        self.assertEqual(atlas.finance([good, good]), {})
        self.assertIsNone(atlas.finance([good])["A"]["assets"])
        self.assertEqual(atlas.finance([good])["A"]["liabilities"], 0)

    def test_dashboard_ships_the_link_review_and_keeps_records(self):
        seed = {"sites": {"1": {"name": "A </script> & B"}}, "note": "é"}
        state = {"sites": {"1": {"operators": ["</script>"]}}}
        html = atlas_pages.dashboard(atlas.CONFIG_DIR.parent / "web", seed, state)
        self.assertEqual(atlas_pages.records(html), seed)
        self.assertEqual(html.count("</script>"), 3)
        self.assertIn('id="hfis">' + atlas.encode(state) + "</script>", html)
        self.assertEqual(html.count("globalThis.AtlasLinks=("), 1)
        self.assertLess(html.index("globalThis.AtlasLinks=("), html.index("AtlasLinks.apply(D)"))
        self.assertNotIn("__APP__", html)

    def test_state_record_follows_published_main_site_links_only(self):
        def site(fac_id, group, main=""):
            return dict(fac_id=fac_id, type_group=group, main_site_fac_id=main, type="Hospital", phone="",
                        operators=[{"name": "Op"}], cooperators=[], operating_certificate="same", certification_rows=1)
        registry = dict(retrieval_manifest_id="r1", dates=dict(nys="d1", nys_certification="d2"), sources={k: {"landing_page": k} for k in ("nys_certification", "nys_general")},
                        sites=[site("1", "hospital"), site("2", "hospital", "1"), site("3", "hospital"),
                               site("4", "extension", "1")])
        sites = atlas.state_record(registry)["sites"]
        self.assertEqual(set(sites), {"1", "2", "3"})
        self.assertEqual((sites["1"]["hospitals"], sites["1"]["extensions"]), (["2"], 1))
        self.assertEqual((sites["3"]["hospitals"], sites["3"]["extensions"], sites["3"]["main"]), ([], 0, ""))
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            rows = {k: [{}] for k in "1234"}

            def save(release="r1", certified=rows):
                (root / "registry.json").write_text(json.dumps(registry), "utf-8")
                (root / "certification.json").write_text(
                    json.dumps(dict(retrieval_manifest_id=release, sites=certified)), "utf-8")
            save()
            state = atlas_pages.hfis(root, {"release": "r1"})
            self.assertEqual((len(state["certification"]["sha256"]), state["retrieval"]), (64, "r1"))
            with self.assertRaisesRegex(ValueError, "different retrievals"):
                atlas_pages.hfis(root, {"release": "r2"})
            save(certified=dict(rows, **{"4": []}))
            with self.assertRaisesRegex(ValueError, "Missing HFIS certification rows for 4"):
                atlas_pages.hfis(root, {"release": "r1"})
        registry["sites"][3]["main_site_fac_id"] = "9"
        with self.assertRaisesRegex(ValueError, "Unexpected HFIS main site"):
            atlas.state_record(registry)

    def test_missing_survey_values(self):
        self.assertIsNone(atlas.as_number("Not Available"))
        with self.assertRaises(ValueError):
            atlas.as_number("nan")

    def test_capacity_validation(self):
        row = {"facility_pfi": "01", "as_of_date": "2026-01-01", "total_staffed_acute_care": "0"}
        check = lambda rows: atlas_refresh.validate_beds(rows, "2026-01-01")
        self.assertEqual(check([row])["reporting"], 1)
        # The live report has sent whole counts with a decimal since at least December 24, 2026.
        self.assertEqual(check([dict(row, total_staffed_acute_care="652.0")])["reported_beds"], 652)
        for value in ("-1", "1.5", "652.", "", "n/a", "1e3", "-1.0"):
            with self.assertRaises(ValueError, msg=value):
                check([dict(row, total_staffed_acute_care=value)])
        for bad in ([], [row, dict(row, facility_pfi="1")],
                    [dict(row, as_of_date="2025-12-31")]):
            with self.assertRaises(ValueError):
                check(bad)

    def test_state_changes_reports_every_kind_of_drift(self):
        fields = dict(name="A", type="Hospital", address1="1 St", address2="", city="X", state="New York", zip="1",
                      phone="", county_name_hfis="X", main_site_fac_id="", main_site_name="",
                      operating_certificate="1H", open_date="2001-02-03", type_group="hospital",
                      operators=[dict(name="Op")], cooperators=[], ownership_types=["Public"], lat=42.5, lon=-73.75)
        sites = [dict(fields, fac_id=i) for i in ("1", "2", "3")]
        row = {theirs: fields[ours] for ours, theirs in atlas_refresh.FIELDS.items()}
        row.update(fac_opn_dat="2001-02-03T00:00:00.000", operator_name="Op", ownership_type="Public",
                   latitude="42.500", longitude="-73.75")
        # The API leaves empty columns out.
        row = {k: v for k, v in row.items() if v}
        bed = dict(attribute_type="Bed", attribute_value="ICU", sub_type="Permanent")
        ours = {"1": [dict(bed, effective_date="2020-01-01", measure_value_raw="34")],
                "2": [dict(bed, effective_date="", measure_value_raw="0")]}
        old = dict(bed, fac_id="1", effective_date="2020-01-01T00:00:00.000", measure_value="34.0")
        unlocated = {k: v for k, v in row.items() if k != "latitude"}
        general = [dict(row, fac_id="1"), dict(unlocated, fac_id="2", address1="2 St", cooperator_name="Co"),
                   dict(row, fac_id="9", facility_name="New"), dict(row, fac_id="8", description="Nursing home")]
        found = atlas_refresh.state_changes(sites, ours, general, [old, dict(bed, fac_id="2")])
        self.assertNotIn("1", found)
        # Zero beds and no count are different records.
        self.assertEqual(found["2"], [
            ["address1", "1 St", "2 St"], ["coordinates", "42.5, -73.75", ""], ["cooperators", "", "Co"],
            ["certificate record", "Bed · ICU · 0.0 · Permanent · no date", ""],
            ["certificate record", "", "Bed · ICU · no count · Permanent · no date"]])
        self.assertEqual(found["3"], [["listed by the state", "yes", "no"]])
        self.assertEqual(found["9"], [["name", "", "New"], ["type", "", "Hospital"]])
        self.assertEqual(set(found), {"2", "3", "9"})
        report = "\n".join(atlas_refresh.change_report(sites, found))
        self.assertIn("2 of 3 hospitals differ from the published copy. New hospitals: 1. Other new or changed sites: 0.", report)
        self.assertIn("New, new (9)", report)

    def test_refresh_compares_state_rows_and_refuses_a_short_download(self):
        from io import BytesIO
        for general, message in (([dict(fac_id="5", description="Hospital", facility_name="New")], None), ([], "general")):
            items = [dict(id=k, rowsUpdatedAt=1700000000) for k in atlas_refresh.CATALOG.values()]
            items += [[dict(latest="2026-01-01")],
                      [dict(facility_pfi="01", as_of_date="2026-01-01", total_staffed_acute_care="12.0")],
                      [dict(n="1")], general, [dict(n="1")],
                      [dict(fac_id="5", attribute_type="Bed", attribute_value="ICU")]]
            respond = lambda url, timeout: BytesIO(json.dumps(items.pop(0)).encode())
            with tempfile.TemporaryDirectory() as temp, mock.patch.object(atlas_refresh, "urlopen", respond):
                root = Path(temp)
                folder = root / "site/data/hospitals"
                folder.mkdir(parents=True)
                (folder / "registry.json").write_text(json.dumps(dict(sites=[])))
                (folder / "certification.json").write_text(json.dumps(dict(sites={})))
                if message:
                    with self.assertRaisesRegex(ValueError, message):
                        atlas_refresh.refresh(root / "out", root / "site")
                    continue
                atlas_refresh.refresh(root / "out", root / "site")
                self.assertEqual(atlas.read(root / "out/state_changes.json"), {})
                self.assertIn("State records", (root / "out/report.md").read_text("utf-8"))

    def test_refresh_saves_candidate_and_manifest(self):
        items = [dict(id=k, rowsUpdatedAt=1700000000) for k in atlas_refresh.CATALOG.values()]
        items.extend([[dict(latest="2026-01-01")],
                      [dict(facility_pfi="01", as_of_date="2026-01-01", total_staffed_acute_care="12")]])

        def respond(url, timeout):
            from io import BytesIO
            return BytesIO(json.dumps(items.pop(0)).encode())
        with tempfile.TemporaryDirectory() as temp, mock.patch.object(atlas_refresh, "urlopen", respond):
            root = Path(temp) / "candidate"
            atlas_refresh.refresh(root)
            manifest = atlas.read(root / "manifest.json")
            self.assertEqual(len(manifest["files"]), 6)
            self.assertEqual(manifest["capacity"]["reported_beds"], 12)
            with self.assertRaises(FileExistsError):
                atlas_refresh.refresh(root)
