"""Synthetic ICR and MRF boundary cases without issuer downloads."""
import unittest
from census_explorer.payer_revenue import reconcile, fields
from census_explorer.rate_review import FIELDS, extract


class FilingTests(unittest.TestCase):
    def test_sparse_cells_and_total(self):
        a={200:110,330:110,300:80,301:25,302:40,303:20,304:10,307:15,
           203:5,350:5,352:5,366:15,290:30,249:18,395:7,289:5}
        self.assertEqual(reconcile(a,80,110),[95,20,10,40,25])
        for k in (200,330,300,301,350,366,290,395):
            self.assertIsInstance(reconcile({**a,k:a[k]+1},80,110),str)
        mixed={**a,303:0,304:0,307:45,203:0,350:0,352:15}
        self.assertEqual(reconcile(mixed,80,110),[95,None,30,40,25])
        with self.assertRaises(ValueError):
            fields(b'1000001,2024,36,303,2,null\n'*2,'1000001',2024)

    def test_only_matching_negotiated_dollars(self):
        names=['hospital_name','last_updated_on','as_of_date','version','location_name','hospital_address','license_number|NY']
        header=[names,['a','b','c','3.0.0','d','e','f'],FIELDS]
        r=['']*len(FIELDS)
        r[0:3]=['Example','194-1','APR-DRG']
        r[8:10]=['Facility','Inpatient']
        r[14:17]=['Healthfirst','Small Group','500.12']
        r[23]='Case Rate'
        def edited(i,value):
            return r[:i]+[value]+r[i+1:]
        bad=[edited(i,v) for i,v in [(1,'194-2'),(7,'26'),(8,'Professional'),(9,'Outpatient'),
             (15,'Managed Medicaid'),(16,'0'),(16,'-1'),(17,'formula'),(18,'55'),(23,'Per Diem')]]
        valid=extract(iter(header+bad+[r,r]))
        self.assertEqual(valid[2],[['APR-DRG','194-1','Healthfirst','Small Group','Case Rate',50012]])
        conflict=extract(iter(header+[r,edited(16,'501')]))
        self.assertEqual((conflict[2],conflict[-1]),([],1))
        with self.assertRaises(ValueError):
            extract(iter(header+[r[:-1]]))
