"""Prepare an additive Pages change set against a specific, verified Atlas release."""
import argparse
import hashlib
import json
import re
from pathlib import Path

from .atlas import encode, page, read, standalone, state_record
from .config import CONFIG_DIR

STATE_PINS = CONFIG_DIR / "state_retrieval.json"
# What every page calls the site. File names, addresses and saved browser settings keep "atlas".
NAME = "Inside New York Hospitals"
# Atlas record field -> registry field, for what the state can change without a link review.
IDENTITY = dict(address="address1", city="city", zip="zip5", opened="open_date", ownership="ownership")


def renamed(html):
    """A page kept from the published site, with the site's earlier name replaced by NAME.

    Several pages have no source here, so a build from any published commit takes the name from this function.
    """
    for old in ("New York <br>Hospital Atlas", "New York Hospital Atlas", "Hospital Atlas"):
        html = html.replace(old, "Inside New York <br>Hospitals" if "<br>" in old else NAME)
    return html


def records_block(html):
    """The verified records of an Atlas page, exactly as embedded."""
    return re.search(r'id="records">(.+?)</script>', html, re.S)[1]


def records(html):
    return json.loads(records_block(html))


def hfis(hospitals, seed):
    """State identity for each hospital, plus the pinned file with its dated beds and services.

    The state files can be newer than the records, but only as the pinned update of that release
    (config/state_retrieval.json). The records stay byte-identical, so each address or other
    identity field that has changed since is listed under the hospital for the page to use.
    """
    registry = read(hospitals / "registry.json")
    raw = (hospitals / "certification.json").read_bytes()
    certification = json.loads(raw)
    retrieval, pins = registry["retrieval_manifest_id"], read(STATE_PINS)
    if certification["retrieval_manifest_id"] != retrieval or (
            retrieval != seed["release"] and (pins["retrieval"], pins["base"]) != (retrieval, seed["release"])):
        raise ValueError("HFIS files and Atlas records come from different retrievals")
    for s in registry["sites"]:
        if len(certification["sites"].get(s["fac_id"], [])) != s["certification_rows"]:
            raise ValueError("Missing HFIS certification rows for " + s["fac_id"])
    state = dict(state_record(registry), certification=dict(
        file="data/hospitals/certification.json", sha256=hashlib.sha256(raw).hexdigest()))
    for s in registry["sites"]:
        if s["type_group"] == "hospital" and retrieval != seed["release"]:
            changed = {ours: s[theirs] for ours, theirs in IDENTITY.items()
                       if seed["sites"][s["fac_id"]][ours] != s[theirs]}
            if changed:
                state["sites"][s["fac_id"]]["changed"] = changed
    return state


def dashboard(web, seed, state):
    """Build atlas.html from the current source around one set of verified records."""
    html = page(web, encode(seed), state)
    html = html.replace("<script>", "<script>" + (web / "atlas-pages.js").read_text("utf-8") + "\n", 1)
    if html.count("<title>" + NAME) != 1:
        raise ValueError("Unexpected title in atlas.html")
    html = html.replace("<noscript>", '<p class="lead" role="status">Loading verified hospital records…</p><noscript>')
    return html.replace("<title>" + NAME, '<meta name="description" content="Compare New York hospitals by discharge volume, payer mix, finances and quality. Explore county maps and download hospital briefs."><title>' + NAME)


def linked_pages(web, site):
    """The comparison, scorecard and systems pages, with the reviewed links loaded before their scripts.

    The site may already hold pages made here, so earlier insertions are taken out first.
    """
    tag, links = ('<script defer src="' + name + '"></script>' for name in ("hospital-data.js", "intelligence/links.js"))
    changes = {}
    digest = re.search(r'<meta name="comparison-digest" content="[0-9a-f]{64}">',
                       (site / "hospital-compare.html").read_text("utf-8"))[0]
    for name in ("hospital-compare", "hospital-scorecard", "hospital-systems"):
        html = renamed((site / (name + ".html")).read_text("utf-8")).replace(links, "")
        if name == "hospital-systems":
            # The systems page adds up filings from the comparison catalog, so it checks that file too.
            if html.count("<title>") != 1:
                raise ValueError("Unexpected layout in " + name)
            html = html.replace(digest, "").replace("<title>", digest + "<title>")
        if html.count(tag) != 1:
            raise ValueError("Unexpected scripts in " + name)
        changes[name + ".html"] = html.replace(tag, links + tag)
        changes[name + ".js"] = (web / (name + ".js")).read_text("utf-8")
    return changes


def prepare(site, hcris, out):
    if out.resolve().is_relative_to(site.resolve()):
        raise ValueError("Use a separate staging directory")
    web = CONFIG_DIR.parent / "web"
    seed = records(standalone(site, hcris))
    digests = read(site / "data/digests.json")
    p = site / "data/hospitals"
    index = read(p / "compare/index.json")
    sources = read(p / "peers/index.json")["datasets"]

    def part(key):
        return {"file": key, "sha256": digests["files"][key]}

    # Reuse existing public tables. No new SPARCS extracts belong in the release.
    del seed["mix"], seed["icr"]
    for county in seed["counties"].values():
        del county["shape"]
    for item in seed["sites"].values():
        for k in ("history", "stay", "diagnoses", "infections"):
            del item[k]
    parts = seed["parts"] = {
        "mix": part("data/hospitals/compare/" + index["mixes"]["sparcs"]["services"][0]["file"]),
        "map": part("data/geography/county.json"),
        "history": part("data/hospitals/compare/systems-site-history.json")
    }
    for label, key in (("stays", "sparcs_los"), ("diagnoses", "sparcs_diagnosis"), ("infections", "infection")):
        parts[label] = part("data/hospitals/peers/" + sources[key]["periods"]["2024"]["file"])
    for year, source in sources["finance"]["periods"].items():
        parts[year] = part("data/hospitals/peers/" + source["file"])

    changes = {"atlas.html": dashboard(web, seed, hfis(p, seed)), **linked_pages(web, site),
               "intelligence/links.js": (web.parent / "intelligence/links.js").read_text("utf-8")}
    for filename in ("index.html", "app.js", "engine.js", "style.css"):
        key = "models/" + filename
        changes[key] = (web.parent / key).read_text("utf-8")
    if parts["mix"]["sha256"] not in changes["models/app.js"]:
        raise ValueError("Review model coverage and pin the new SPARCS checksum")
    for name in ("hospital-systems", "hospital-peers", "hospital-scorecard", "hospital-compare"):
        key = name + ".html"
        old = changes.get(key) or renamed((site / key).read_text("utf-8"))
        changes[key] = old.replace("</div></header>", '<a href="atlas.html">Dashboard</a></div></header>', 1)
        if old == changes[key]:
            raise ValueError(f"Missing navigation in {key}")
    home = renamed((site / "hospitals/index.html").read_text("utf-8"))
    marker = '<a class="primary" href="../hospital-peers.html#mapCard">'
    if marker not in home:
        raise ValueError("Unexpected directory layout")
    home = home.replace(marker, '<a class="primary" href="../atlas.html">Explore hospital trends →</a> '
                       '<a class="text-link" href="../hospital-peers.html#mapCard">')
    home = home.replace('href="../#hospitals/site/', 'href="../atlas.html#profile/')
    if home.count("../atlas.html#profile/") != len(seed["sites"]):
        raise ValueError("Incomplete profile links")
    changes["hospitals/index.html"] = home
    out.mkdir(parents=True, exist_ok=False)
    for key, value in changes.items():
        path = out / key
        path.parent.mkdir(parents=True, exist_ok=True)
        raw = value.encode("utf-8")
        path.write_bytes(raw)
        digests["files"][key] = hashlib.sha256(raw).hexdigest()
    digests["inventory"] = sorted(set(digests["inventory"]) | set(changes))
    (out / "data").mkdir()
    (out / "data/digests.json").write_bytes(encode(digests).encode("utf-8"))


if __name__ == "__main__":
    cmd = argparse.ArgumentParser(description=__doc__)
    cmd.add_argument("--site", type=Path, required=True)
    cmd.add_argument("--hcris", type=Path, required=True)
    cmd.add_argument("--out", type=Path, required=True)
    args = cmd.parse_args()
    prepare(args.site, args.hcris, args.out)
