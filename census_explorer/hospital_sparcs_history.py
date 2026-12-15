"""Fetch only NYSDOH aggregates when explicitly invoked; build from pinned local files."""
import hashlib
import json
import re
import time
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1] / "config" / "hospital_sparcs_annual"
IDS = "q6hk-esrj mtfm-rxf4 pyhr-5eas u4ud-w55t npsr-cm47 rmwa-zns4 82xm-y6g8 gnzp-ekau 22g3-z7e7 yjgt-tq93 4ny4-j5zv nxi5-zj9x tg3i-cinn 5dtw-tffi 46xm-urtu sf4k-39ay".split()


def download(url):
    for attempt in range(3):
        try:
            with urlopen(url, timeout=110) as response:
                return response.read()
        except OSError:
            if attempt == 2:
                raise
            time.sleep(2 + 3 * attempt)


def fetch_year(pair):
    year, dataset = pair
    meta = json.loads(download("https://health.data.ny.gov/api/views/" + dataset))
    assert meta["name"].endswith(str(year)) and meta["id"] == dataset
    fields = {c["fieldName"]: c["dataTypeName"] for c in meta["columns"]}
    fac = next(k for k in ("facility_id", "permanent_facility_id") if k in fields)
    payer = next(k for k in ("source_of_payment_1", "payment_typology_1") if k in fields)
    where = "discharge_year=" + (f"'{year}'" if fields["discharge_year"] == "text" else str(year))
    pin = dict(dataset=dataset, source="https://health.data.ny.gov/d/"+dataset)
    for tag, cols, select in [("payer", [fac,"facility_name",payer], [fac+" as pfi","facility_name",payer+" as payer"]),
                              ("total", [fac], [fac+" as pfi"])]:
        query = {"$select": ",".join(select+["count(*) as n"]), "$where":where, "$group":",".join(cols),
                 "$order": ",".join(cols), "$limit":"50000"}
        url = "https://health.data.ny.gov/resource/"+dataset+".json?"+urlencode(query)
        payload=download(url)
        assert 0<len(json.loads(payload))<50000
        file=f"{year}-{tag}.json"
        (ROOT/file).write_bytes(payload)
        pin[tag]=dict(file=file,url=url,sha256=hashlib.sha256(payload).hexdigest())
    print(year, "retrieved",flush=True)
    return str(year),pin


def fetch():
    ROOT.mkdir(exist_ok=True)
    with ThreadPoolExecutor(max_workers=3) as pool:
        pins=dict(pool.map(fetch_year, enumerate(IDS,2009)))
    (ROOT/"pins.json").write_text(json.dumps(pins,indent=2)+"\n",encoding="utf8")


def annual_rows(year, pin):
    def read(tag):
        part=pin[tag]; raw=(ROOT/part["file"]).read_bytes()
        if hashlib.sha256(raw).hexdigest()!=part["sha256"]:
            raise ValueError(f"Changed SPARCS {year} {tag}")
        return json.loads(raw)
    def key(row):
        pfi=str(row.get("pfi","")).strip()
        return str(int(pfi)) if re.fullmatch("[0-9]+",pfi) and int(pfi)>0 else ""
    counts, totals = Counter(),Counter()
    names, components = defaultdict(set),Counter()
    for r in read("payer"):
        i=key(r); n=int(r["n"]); label=r.get("payer","").strip()
        if n<=0:raise ValueError("Invalid SPARCS discharge count")
        counts[i]+=n;components[i,label]+=n
        if r.get("facility_name"):names[i].add(r["facility_name"])
    for r in read("total"):
        totals[key(r)]+=int(r["n"])
    if counts!=totals:raise ValueError(f"SPARCS totals disagree by facility in {year}")
    records=[[i," / ".join(sorted(names[i])),label,n] for (i,label),n in sorted(components.items()) if i]
    return records, dict(source_discharges=sum(counts.values()),unassigned_discharges=counts[""])


if __name__=="__main__":
    fetch()
