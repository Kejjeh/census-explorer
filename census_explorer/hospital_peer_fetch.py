"""Explicit retrieval of pinned hospital comparison sources; never runs on import."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
CONFIG = ROOT / "config/hospital_peer_sources.json"
PINS = ROOT / "config/hospital_peer_pins.json"


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def fetch_one(cache, key, source, pin):
    title, url = source
    dest = cache / key
    if dest.exists() and pin and digest(dest) == pin["sha256"]:
        return key, pin
    tmp = None
    try:
        h = hashlib.sha256()
        with urlopen(url, timeout=300) as response:
            with NamedTemporaryFile(dir=cache, delete=False) as f:
                tmp = Path(f.name)
                for block in iter(lambda: response.read(1024 * 1024), b""):
                    f.write(block)
                    h.update(block)
                size = f.tell()
            expected = response.headers.get("Content-Length")
            if expected and size != int(expected):
                raise ValueError(f"Incomplete response for {key}")
        if pin and h.hexdigest() != pin["sha256"]:
            raise ValueError(f"Public release changed for {key}; review before updating its pin")
        tmp.replace(dest)
        print(f"{key}: {size:,} bytes", flush=True)
        return key, pin or {"sha256": h.hexdigest(), "bytes": size,
                            "retrieved_utc": datetime.now(timezone.utc).isoformat(), "url": url}
    finally:
        if tmp is not None:
            tmp.unlink(missing_ok=True)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("cache", type=Path)
    p.add_argument("--record", action="store_true", help="Record pins for newly reviewed source URLs")
    args = p.parse_args()
    sources = json.loads(CONFIG.read_text("utf-8"))
    pins = json.loads(PINS.read_text("utf-8")) if PINS.exists() else {}
    if not args.record and set(sources) != set(pins):
        raise ValueError("Missing source pins")
    args.cache.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(max_workers=6) as pool:
        jobs = [pool.submit(fetch_one, args.cache, k, src, pins.get(k)) for k, src in sources.items()]
        errors = []
        for job in jobs:
            try:
                key, pin = job.result()
                pins[key] = pin
            except Exception as exc:
                errors.append(str(exc))
    if args.record:
        PINS.write_text(json.dumps(pins, indent=2, sort_keys=True) + "\n", "utf-8")
    if errors:
        raise RuntimeError("; ".join(errors))


if __name__ == "__main__":
    main()
