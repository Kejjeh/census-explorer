import hashlib
import json
import tempfile
import unittest
from pathlib import Path

from census_explorer.hospital_compare import build, capacity_snapshot, encode, observation, reporters, unpack


class ComparisonTests(unittest.TestCase):
    def row(self, key, value, status="Current HFIS match"):
        return [key, "Reporter", "Measure", value, 12, 0, 0, 5, "Published payer cell",
                "%", "v1", "", "", status, "", ""]

    def test_pinned_bed_snapshot_and_positional_eligibility(self):
        beds, pin = capacity_snapshot()
        self.assertEqual(pin["date"], "2026-12-11")
        self.assertEqual(len(beds), pin["rows"])
        self.assertEqual(beds["818"], 176)
        base = dict(fac_id="00818", type_group="hospital", name="Example", county_name="County",
                    county_fips="00001", city="City", operating_certificate="cert",
                    type="Hospital", lat=43, lon=-74, map_status="not_mapped_no_location")
        registry = dict(sites=[base], reports={"duplicates":{"field_conflicts":[]}})
        site = reporters(registry, beds)["00818"]
        self.assertIsNone(site["point"])
        self.assertEqual(site["beds"], 176)
        base.update(fac_id="00000", map_status="mapped")
        site = reporters(registry, beds)["00000"]
        self.assertIsNone(site["beds"])
        self.assertEqual(site["point"], [43, -74])

    def test_payer_group_reconciliation_and_omissions(self):
        from census_explorer.hospital_payer_compare import mapping, mixes
        names, lookup = mapping()
        self.assertEqual(names, ["Commercial","Other government","Medicaid","Medicare","Other"])
        source=[]
        for label,n in [("HMO/Medicare",3),("Medicare",2),("Essential Plan 1, 2",1),("Medicaid FFS",0),("Self Insured",None)]:
            row=self.row("C",None,"Verified filing")
            row[2]="Acute · Discharges · "+label
            row[4:6]=[6,n]
            if n is None:row[8]="Source omitted payer cell"
            source.append(row)
        result=mixes(source,True,lookup)["Acute · Discharges"]["C"]
        self.assertEqual(result,[6,[0,1,0,5,0],["Self Insured"],[False,True,True,True,False]])
        self.assertIsNone(mixes(source+source[:1],True,lookup)["Acute · Discharges"]["C"][0])
        with self.assertRaisesRegex(ValueError,"Unreviewed payer"):
            mixes([["1","X","New unknown coverage",2]],False,lookup)
        d=mixes([["1","X","",2],["1","X","CHAMPUS",3]],False,lookup)
        self.assertEqual(d["All inpatient discharges"]["1"][:2],[5,[0,3,0,0,2]])

    def test_sparcs_annual_totals_match_independent_by_facility_queries(self):
        from census_explorer.hospital_sparcs_history import ROOT, annual_rows
        pins=json.loads((ROOT/"pins.json").read_bytes())
        self.assertEqual(set(pins),set(map(str,range(2009,2025))))
        for year,pin in pins.items():
            rows,audit=annual_rows(year,pin)
            self.assertEqual(sum(r[3] for r in rows)+audit["unassigned_discharges"],audit["source_discharges"])
            self.assertEqual(len({(r[0],r[2]) for r in rows}),len(rows))

    def test_suppression_dispute_and_zero(self):
        self.assertEqual(observation(self.row("1", "0"), "safety")[0], 0)
        self.assertIsNone(observation(self.row("1", "Suppressed"), "infection")[0])
        self.assertIsNone(observation(self.row("A", 10, "Disputed filing"), "payer")[0])
        self.assertEqual(observation(self.row("A", 0, "Verified filing"), "payer")[0], 0)
        self.assertEqual(unpack({"dicts": {"0": ["01"]}, "rows": [[0]]}), [["01"]])

    def test_built_data_uses_exact_sites_distinct_certificates_and_verified_inputs(self):
        def site(i):
            return dict(fac_id=i, type_group="hospital", name=i, county_name="A",
                        county_fips="001", city="City", operating_certificate="CERT")
        registry = dict(sites=[site("01"), site("02")], cms_entities=[dict(ccn="330000")],
                        reports={"duplicates":{"field_conflicts":[{"fac_id":"02","field":"Operating Certificate Number"}]}},
                        hospital_evidence={"history":{"sources":{"2022":{"landing_page":"https://example.org/audit"}}},
                            "sites_by_certificate":{"CERT":["01","02"]}, "reports":{"CERT":{"ccn":"330000"}}},
                        dates={"nys":"snapshot"})
        with tempfile.TemporaryDirectory() as d:
            folder=Path(d)
            datasets={}
            for cat, key in (("safety","01"),("infection","01"),("payer","CERT")):
                rows=[self.row(key,0,"Verified filing")]
                if cat=="safety":
                    rows.extend([self.row(key,1), self.row("not-a-site",9)])
                data=encode(rows)
                (folder/cat).write_bytes(data)
                part=dict(file=cat,sha256=hashlib.sha256(data).hexdigest())
                datasets[cat]=dict(periods={"2022":part},url="https://example.org/health")
            emitted={}
            idx=json.loads(build(registry,dict(datasets=datasets),folder,emitted.__setitem__))
            self.assertEqual(idx["sites"]["02"]["certificate"],"")
            self.assertEqual(idx["cms_sites"],{"330000":["01"]})
            for cat,expected in (("payer",0),("infection",0),("safety",None)):
                ds=idx["categories"][cat]
                m=ds["measures"][0]
                self.assertEqual(hashlib.sha256(emitted[m["file"]]).hexdigest(),m["sha256"])
                rows=json.loads(emitted[m["file"]])["2022"]
                self.assertEqual(rows["CERT" if cat=="payer" else "01"][0],expected)
                self.assertNotIn("not-a-site",rows)
            self.assertEqual(idx["categories"]["payer"]["sources"]["2022"],"https://example.org/audit")
            (folder/"safety").write_bytes(b"changed")
            with self.assertRaisesRegex(ValueError,"Changed comparison input"):
                build(registry,dict(datasets=datasets),folder,emitted.__setitem__)
