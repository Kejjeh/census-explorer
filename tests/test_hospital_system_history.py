import unittest
from census_explorer.hospital_system_history import system_rosters, aggregate


class SystemTests(unittest.TestCase):
    def test_same_year_keys_and_coverage(self):
        hospital=dict(hospital_state="NY",compendium_hospital_id="A",health_sys_id="HSI01",
                      health_sys_name="Example",hospital_name="Campus",ccn="330001")
        filing=dict(year="2021",certificate="0000001H",ccn="330001",issues=[])
        links=[dict(pfi="00012",certificate="0000001",n="5")]
        def run(records):
            return system_rosters("2021",[hospital],links,records,{"12":5})["HSI01"]["members"][0]
        self.assertEqual(run([filing])[3:], [["12"],"0000001H"])
        for filings in ([dict(filing,year="2020")],[filing,filing],[dict(filing,issues=["disputed"])]):
            self.assertEqual(run(filings)[3:],[[],""])
        links[0]["n"]="1"
        with self.assertRaisesRegex(ValueError,"disagrees"):
            run([filing])

    def test_weighted_totals_and_partial_coverage(self):
        units=[("A",["1","2"]),("B",[])]
        rows={"1":[10,[1,0,2,7,0],[],[True]*5],"2":[90,[90,0,0,0,0],["Commercial"],[True]*5]}
        total,counts,n,possible,partial,_=aggregate(units,rows,{"commercial":0})
        self.assertEqual((total,counts,n,possible),(100,[91,0,2,7,0],1,2))
        self.assertEqual(partial,[True,False,False,False,False])
