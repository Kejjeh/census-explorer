"""Collect every file a release would change on the live site. Publishes nothing.

The staged preview holds the pages and data. This adds the three files that vouch for them on the published site:
the digest list, the manifest and the digests embedded in index.html. Output holds only new or changed files, to be
copied over a checkout of the live commit for review.
"""
import argparse
import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from .hospital_preview import ROOT, git, stage

# What gh-pages serves now. Move it after each release. The preview keeps its own older pin, PAGES, because the
# reviewed filing and Medicare links were checked against that one.
LIVE = "7fdce1cc243d48231e8c58ce91b26439519e6839"

DIRECTORY = ("registry.json", "certification.json")
SOURCE_FIELDS = ("rows_updated_at", "rows", "sha256")


def sha256(raw):
    return hashlib.sha256(raw).hexdigest()


def compact(doc):
    return json.dumps(doc, separators=(",", ":")).encode()


def changed_files(folder, published):
    """Staged files that are new or differ from the live commit, by Git blob ID."""
    out = {}
    for path in sorted(p for p in folder.rglob("*") if p.is_file()):
        raw = path.read_bytes()
        name = path.relative_to(folder).as_posix()
        if hashlib.sha1(b"blob %d\0" % len(raw) + raw).hexdigest() != published.get(name):
            out[name] = raw
    return out


def update_manifest(manifest, registry, files):
    """Describe the new directory files in the site manifest's hospital section."""
    section = manifest["hospitals"]
    for key in ("retrieval_manifest_id", "built_at", "code_revision"):
        section[key] = registry[key]
    section["sites"] = len(registry["sites"])
    for key in ("nys_general", "nys_certification"):
        section["sources"][key].update({k: registry["sources"][key][k] for k in SOURCE_FIELDS})
    section["built_files_sha256"] = {name: sha256(files["data/hospitals/" + name]) for name in DIRECTORY}
    section["note"] = ("Hospital registry files are digested with the rest of the site but are not part of the census "
                       "snapshot. built_files_sha256 are the published files, rebuilt from the state files named here.")


def vouch(files, staged, digests, manifest, home):
    """Update the digest list, manifest and embedded digests so the site accepts the changed files."""
    files = dict(files)
    if "data/hospitals/registry.json" in files:
        update_manifest(manifest, json.loads(files["data/hospitals/registry.json"]), files)
        files["data/manifest.json"] = compact(manifest)
        for name in ("data/manifest.json", *("data/hospitals/" + n for n in DIRECTORY)):
            old = f'"{name}":"{digests["files"][name]}"'
            if home.count(old) != 1:
                raise ValueError("Unexpected embedded digest for " + name)
            home = home.replace(old, f'"{name}":"{sha256(files[name])}"')
        files["index.html"] = home.encode()
    listed = {name: raw for name, raw in staged.items() if name.startswith(("intelligence/", "models/"))} | files
    digests["files"].update({name: sha256(raw) for name, raw in listed.items()})
    digests["inventory"] = sorted(set(digests["inventory"]) | set(listed))
    files["data/digests.json"] = compact(digests)
    return files


def prepare(repo, out, state=None):
    if out.exists():
        raise FileExistsError(f"Choose a new destination, {out} already exists")
    published = {}
    for line in git(repo, "ls-tree", "-r", "-z", LIVE).decode().split("\0"):
        if line:
            meta, name = line.split("\t", 1)
            published[name] = meta.split()[2]

    def show(name):
        return git(repo, "show", f"{LIVE}:{name}")

    out.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=out.parent) as tmp:
        folder = Path(tmp) / "site"
        stage(repo, folder, state=state, pages=LIVE)
        staged = {p.relative_to(folder).as_posix(): p.read_bytes() for p in folder.rglob("*") if p.is_file()}
        files = vouch(changed_files(folder, published), staged, json.loads(show("data/digests.json")),
                      json.loads(show("data/manifest.json")), show("index.html").decode())
    for name, raw in files.items():
        path = out / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(raw)
    print(f"{len(files)} files differ from {LIVE}, {sum(n not in published for n in files)} of them new.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pages-repo", type=Path, default=ROOT)
    parser.add_argument("--state", type=Path, help="State download pinned in config/state_retrieval.json")
    parser.add_argument("--out", type=Path, required=True)
    opts = parser.parse_args()
    prepare(opts.pages_repo.resolve(), opts.out.resolve(), opts.state)
