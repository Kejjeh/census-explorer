"""An invented Census release and hospital directory, served by the real code.

    python -B .claude/skills/verify/world.py        (verify.mjs starts this)

Everything is written to a temporary folder and nothing is downloaded. The
builders and the fake download come from the repository's own tests:

* ``tests/test_end_to_end.py`` stages five invented county rows and runs the
  real Census build and service on them;
* ``tests/test_hospitals.py`` serves invented CMS and HFIS files to the real
  ``hospitals fetch`` checks. The rows below replace its own, and the real
  ``cli hospitals build`` turns them into the directory.

No row describes a real hospital. verify.mjs holds the expected answers,
worked out by hand from these rows.
"""
import contextlib
import io
import json
import sys
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[3]))

from census_explorer import cli, server  # noqa: E402
from census_explorer.retrieve import hospitals as R  # noqa: E402
from tests import test_end_to_end as census, test_hospitals as hfis  # noqa: E402
from tests.helpers import offline, square, temp_root, write_shapefile_zip_fields  # noqa: E402

PLANTED = '<i class="planted">x</i>'
NOT_FOR_PROFIT = "Not for Profit Corporation"


def site(fac_id, kind, name, address, county, lat, lon, main="", owner=NOT_FOR_PROFIT, cooperator=""):
    row = hfis.gen_row(fac_id, kind, address, "10451", county, lat, lon, main, owner, cooperator, name)
    return {**row, "Main Site Name": "Alder General" if main else ""}


BRONX, KINGS, ST_LAWRENCE = ("7000", "Bronx"), ("7001", "Kings"), ("4401", "Saint Lawrence")
CLINIC = "Hospital Extension Clinic"
GENERAL = [
    # One hospital on two rows, once per cooperator. Its number starts with a zero.
    site("0101", "Hospital", "Alder General", "100 Main St", BRONX, "40.84", "-73.90", cooperator="Coop A"),
    site("0101", "Hospital", "Alder General", "100 Main St", BRONX, "40.84", "-73.90", cooperator="Coop B"),
    # A clinic of the same hospital, at the same address, with no published point.
    site("202", CLINIC, "=Alder Clinic", "100 Main St", BRONX, "", "", main="0101"),
    # Listed in the Bronx, but its published point is in Kings.
    site("303", "Hospital", f"Birch {PLANTED} Hospital", "3 Birch Rd", BRONX, "40.65", "-73.95"),
    site("404", "Hospital", "Cedar Hospital", "4 Cedar Rd", KINGS, "40.65", "-73.95", owner="County"),
    # Drawn only when the map covers its county, which this one does not.
    site("505", "Hospital", "Dogwood Hospital", "5 Dogwood Rd", ST_LAWRENCE, "44.60", "-75.00"),
    # A hospital that names another hospital as its main site: a division of it.
    site("707", "Hospital", "Gorse Pavilion", "7 Gorse St", KINGS, "40.65", "-73.95", main="0101"),
    # A second clinic of the first hospital, with a good point.
    site("808", CLINIC, "Holly Clinic", "8 Holly St", BRONX, "40.84", "-73.90", main="0101"),
    site("606", "Adult Home", "Elm Home", "6 Elm Rd", BRONX, "40.84", "-73.90"),
]
CERTIFICATION = [
    hfis.cert_row("0101", "Hospital", "Bed", "Intensive Care", "10", "Permanent", "03/21/1988"),
    hfis.cert_row("0101", "Hospital", "Bed", "Maternity", "0", "Permanent", "01/02/2003"),
    hfis.cert_row("0101", "Hospital", "Bed", "Pediatric", "", "Permanent", "12/30/2008"),
    hfis.cert_row("0101", "Hospital", "Service", "Emergency Department", "0", "", "01/01/1991"),
]
CMS = [
    hfis.cms_row("330001", "ALDER GENERAL HOSPITAL", "100 MAIN STREET", "10451", rating="4"),
    hfis.cms_row("33009F", "FIR VETERANS HOSPITAL", "9 FIR PLAZA", "10451", rating="Not Available", footnote="19"),
]


def main() -> None:
    rows = {**hfis.default_rows(), "cms_general": CMS, "nys_general": GENERAL,
            "nys_certification": CERTIFICATION}
    with temp_root() as root, offline():
        cfg = census.stage_project(root)
        census.build(root, cfg)
        R.fetch_all(root, fetcher=hfis.FakeFetcher(rows), stamp="20310310T000000+0000", log=lambda *_: None)
        counties = [("Bronx", "36005", -73.90, 40.84), ("Kings", "36047", -73.95, 40.65),
                    ("St. Lawrence", "36089", -75.00, 44.60), ("Seneca", "36099", -76.80, 42.80)]
        shapes = write_shapefile_zip_fields(root / "shapes.zip", [
            ({"NAME": name, "GEOID": geoid, "STATEFP": "36"}, square(lon, lat)) for name, geoid, lon, lat in counties])
        said = io.StringIO()
        with contextlib.redirect_stdout(said):
            code = cli.main(["--repo-root", str(root), "hospitals", "build", "--shapes", str(shapes)])
        state = server.ServiceState(root)
        state.config = cfg
        handler = type("Handler", (server.Handler,), {"state": state, "log_message": lambda *_: None})
        service = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        threading.Thread(target=service.serve_forever, daemon=True).start()
        print(json.dumps({"port": service.server_address[1], "root": str(root),
                          "build": {"exit": code, "said": said.getvalue()}}), flush=True)
        sys.stdin.read()        # until verify.mjs closes the pipe
        service.shutdown()
        service.server_close()


if __name__ == "__main__":
    main()
