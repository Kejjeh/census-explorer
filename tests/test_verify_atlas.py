"""Small offline release fixtures. No downloads or live registry required."""
import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from census_explorer import verify_atlas as audit
from census_explorer.hospital_landing import finder_list


class AtlasChecks(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.old = self.root / "published"
        self.new = self.root / "rebuilt"
        for root in (self.old, self.new):
            (root / "data").mkdir(parents=True)
            (root / "hospitals").mkdir()
            (root / ".nojekyll").touch()
            (root / audit.PREVIEW).write_bytes(b"<svg/>")
            (root / "hospitals.js").write_bytes(b"const count=1")
            (root / "data/values.json").write_bytes(b"[0,null]")
            self.render(root)
        pins = patch.multiple(audit, DIGESTS_SHA=audit.digest(self.old / audit.DIGESTS),
                              MAP_SHA=audit.digest(self.old / audit.PREVIEW))
        pins.start()
        self.addCleanup(pins.stop)

    def render(self, root, **changes):
        old = root == self.old
        values = dict(generated_at="2026-12-13T04:00:00+00:00" if old else "2026-12-14T04:00:00+00:00",
                      site_code_revision="a"*40 + "+dirty" if old else "b"*40,
                      code_revision="c"*40, data_mode="live")
        values.update(changes)
        (root / audit.MANIFEST).write_bytes(audit.compact(values))
        html = audit.compact({audit.MANIFEST: audit.digest(root / audit.MANIFEST)})
        (root / "index.html").write_bytes(html)
        names = audit.inventory(root) | {audit.DIGESTS}
        exclude = {audit.DIGESTS, ".nojekyll"}
        if old:
            exclude.add(audit.PREVIEW)
        hashes = {name: audit.digest(root / name) for name in sorted(names - exclude, key=Path)}
        (root / audit.DIGESTS).write_bytes(audit.compact(dict(inventory=sorted(names), files=hashes)))

    def test_accepts_only_provenance_and_digest_updates(self):
        self.assertEqual(audit.compare(self.old, self.new), (7, "b"*40))
        for alteration in ({"data_mode": "fixture"}, {"code_revision": "d"*40},
                           {"site_code_revision": "b"*40 + "+dirty"}):
            with self.subTest(alteration=alteration), self.assertRaises(ValueError):
                self.render(self.new, **alteration)
                audit.compare(self.old, self.new)

    def test_rejects_changed_files_even_if_rehashed(self):
        for name in ("data/values.json", audit.PREVIEW, "hospitals.js"):
            with self.subTest(name=name):
                path = self.new / name
                path.write_bytes(b"changed")
                self.render(self.new)
                with self.assertRaisesRegex(ValueError, "SHA-256 mismatch"):
                    audit.compare(self.old, self.new)
                path.write_bytes((self.old / name).read_bytes())

    def test_rejects_extra_and_missing_files(self):
        extra = self.new / "leftover"
        extra.touch()
        with self.assertRaisesRegex(ValueError, "leftover"):
            audit.compare(self.old, self.new)
        extra.unlink()
        (self.new / audit.PREVIEW).unlink()
        with self.assertRaisesRegex(ValueError, "map.svg"):
            audit.compare(self.old, self.new)

    def test_rejects_changed_index_and_catalog(self):
        for name in ("index.html", audit.DIGESTS):
            with self.subTest(name=name):
                self.render(self.new)
                path = self.new / name
                path.write_bytes(path.read_bytes() + b" ")
                with self.assertRaises(ValueError):
                    audit.compare(self.old, self.new)

    def test_verifies_both_catalogs_and_only_indexed_inputs(self):
        census = self.root / "census.sha256"
        census.write_text(audit.digest(self.old / "index.html") + "  ./index.html\n", "utf-8")
        index = self.new / "index.json"
        index.write_text(json.dumps({"files": {"index.html": audit.digest(self.new / "index.html")}}))
        peers = self.new / "peers"
        peers.mkdir()
        unused = peers / "stale.json"
        unused.write_bytes(b"unused")
        part = peers / "slice.json"
        part.write_bytes(b"[1]")
        desc = {"file": part.name, "sha256": hashlib.sha256(b"[1]").hexdigest()}
        peer_index = peers / "index.json"
        peer_index.write_bytes(audit.compact({"datasets": {"a": {"periods": {"2024": desc}}}}))
        with patch.multiple(audit, CENSUS_PINS=census, REGISTRY_SHA=audit.digest(index),
                            PEERS_SHA=audit.digest(peer_index)):
            self.assertEqual(audit.verify_inputs(self.old, self.new), (1, 1))
            for path in (index, peer_index, part, self.old / "index.html"):
                raw = path.read_bytes()
                path.write_bytes(b"{}")
                with self.subTest(name=path), self.assertRaisesRegex(ValueError, "SHA-256 mismatch"):
                    audit.verify_inputs(self.old, self.new)
                path.write_bytes(raw)
            peer_index.unlink()
            with self.assertRaises(FileNotFoundError):
                audit.verify_inputs(self.old, self.new)

    def test_finder_excludes_extensions_and_preserves_site_ids(self):
        site = dict(name="A & B <General>", city="Town", county_name="County", fac_id="0007",
                    type_group="hospital")
        html, count = finder_list([site, dict(site, type_group="extension", fac_id="0008")])
        self.assertEqual(count, 1)
        self.assertIn('href="../#hospitals/site/0007"', html)
        self.assertIn("A &amp; B &lt;General&gt;", html)
        self.assertNotIn("0008", html)
