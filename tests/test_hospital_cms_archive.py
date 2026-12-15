import unittest

from census_explorer.hospital_cms_archive import metric_rows


class ArchiveReaderTests(unittest.TestCase):
    def test_original_headers_and_alphanumeric_reporters(self):
        csv = ("State,Provider ID,Hospital Name,Measure ID,Measure Name,Measure Start Date,Measure End Date,"
               "Score,Denominator,Lower Estimate,Higher Estimate,Footnote\n"
               "NY,33009F,Historical facility,READM_30_HF,Historical label,07/01/2014,06/30/2017,"
               "Not Available,12,Not Available,Not Available,5\n"
               "NY,330013,Other,EDAC_30_AMI,Return days,07/01/2014,06/30/2017,-3,40,-5,-1,\n")
        self.assertEqual(list(metric_rows(csv.encode())), [
            ("READM_30_HF","33009F",["2014-07-01","2017-06-30","Not Available","12",
            "Not Available","Not Available","5","Historical label","Historical facility"])])
