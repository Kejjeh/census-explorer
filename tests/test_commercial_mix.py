"""Test the reporting unit and the eligibility boundaries without downloads."""
import unittest
from importlib.util import find_spec
from census_explorer.commercial_mix import SQL


@unittest.skipUnless(find_spec('duckdb'), 'Optional DuckDB environment')
class ShareTests(unittest.TestCase):
    def test_full_coverage_uses_totals_and_keeps_certificates_separate(self):
        import duckdb
        with duckdb.connect() as db:
            db.execute("""CREATE TABLE sites(pfi varchar, certificate varchar);
                INSERT INTO sites VALUES ('1','A'),('2','A'),('3','B'),('4','C');
                CREATE TABLE icr(certificate varchar, year int, margin double, net double);
                INSERT INTO icr VALUES ('A',2024,.05,1),('B',2024,-.05,1),('C',2024,.1,1);
                CREATE TABLE sparcs(pfi varchar, year int, payer varchar, discharges int);
                INSERT INTO sparcs VALUES ('1',2024,'All',100),('2',2024,'All',900),
                  ('1',2024,'Commercial',50),('2',2024,'Commercial',90),
                  ('3',2024,'All',499),('3',2024,'Commercial',100),
                  ('4',2024,'All',600),('4',2024,'Commercial',null);""")
            self.assertEqual(db.execute(SQL).fetchall(),[('A',2024,.14,.05,1000,2)])
            db.execute("DELETE FROM sparcs WHERE pfi='1'")
            self.assertEqual(db.execute(SQL).fetchall(),[])
