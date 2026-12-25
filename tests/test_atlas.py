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
        registry = dict(retrieval_manifest_id="r1", sources={k: {"landing_page": k} for k in ("nys_certification", "nys_general")},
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
            self.assertEqual(len(atlas_pages.hfis(root, "r1")["certification"]["sha256"]), 64)
            with self.assertRaisesRegex(ValueError, "different retrievals"):
                atlas_pages.hfis(root, "r2")
            save(certified=dict(rows, **{"4": []}))
            with self.assertRaisesRegex(ValueError, "Missing HFIS certification rows for 4"):
                atlas_pages.hfis(root, "r1")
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
        for bad in ([], [row, dict(row, facility_pfi="1")], [dict(row, total_staffed_acute_care="-1")],
                    [dict(row, as_of_date="2025-12-31")]):
            with self.assertRaises(ValueError):
                check(bad)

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
