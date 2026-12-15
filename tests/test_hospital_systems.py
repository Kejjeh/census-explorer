import copy
import unittest

from census_explorer.hospital_systems import attach_parent_systems


class HospitalSystemsTests(unittest.TestCase):
    def setUp(self):
        self.site = dict(fac_id="01", type_group="hospital", name="Example",
                         operating_certificate="012H", address1="10 Main St",
                         cooperators=["Holding Co."])
        self.registry = {"data_mode": "live", "sites": [self.site],
                         "reports": {"duplicates": {"field_conflicts": []}}}
        self.group = dict(system="Health Network", title="Member roster", year=2024,
                          basis="Fiscal year", url="https://example.org/roster",
                          sites={"01": dict(name="Example", certificate="012H", address="10 Main St")})
        self.catalog = dict(review_date="2026-12-12", sources=[self.group])

    def test_reviewed_identity_carries_source_and_year(self):
        attach_parent_systems(self.registry, self.catalog)
        self.assertEqual(self.site["parent_system"]["year"], 2024)
        self.assertEqual(self.site["parent_system"]["url"], self.group["url"])
        self.assertNotIn("sites", self.site["parent_system"])

    def test_stale_and_unreviewed_sites_do_not_inherit_a_parent(self):
        for field in ("name", "operating_certificate", "address1", "fac_id", "type_group"):
            with self.subTest(field=field):
                reg = copy.deepcopy(self.registry)
                attach_parent_systems(reg, self.catalog)
                reg["sites"][0][field] = "changed"
                attach_parent_systems(reg, self.catalog)
                self.assertNotIn("parent_system", reg["sites"][0])
        for field in ("Facility Name", "Operating Certificate Number", "Facility Address 1"):
            self.registry["reports"]["duplicates"]["field_conflicts"] = [{"fac_id":"01", "field":field}]
            attach_parent_systems(self.registry, self.catalog)
            self.assertNotIn("parent_system", self.site)

    def test_fixture_cannot_receive_a_live_parent(self):
        self.registry["data_mode"] = "fixture"
        attach_parent_systems(self.registry, self.catalog)
        self.assertNotIn("parent_system", self.site)

    def test_conflicting_or_invalid_evidence_fails_validation(self):
        self.catalog["sources"].append(self.group)
        with self.assertRaises(ValueError):
            attach_parent_systems(self.registry, self.catalog)
        self.catalog["sources"].pop()
        for key, value in (("url", "file:///source"), ("year", 2030)):
            group = dict(self.group, **{key:value})
            with self.subTest(key=key), self.assertRaises(ValueError):
                attach_parent_systems(self.registry, dict(self.catalog, sources=[group]))
