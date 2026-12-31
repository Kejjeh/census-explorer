"""Explicit, bounded, read-only check of public GitHub PR metadata. No tokens or model calls."""
import argparse
import json
import time
from urllib.error import URLError
from urllib.request import urlopen

REPO = "Kejjeh/census-explorer"


def open_pulls():
    for page in range(1, 6):
        url = f"https://api.github.com/repos/{REPO}/pulls?state=open&per_page=100&page={page}"
        with urlopen(url, timeout=20) as response:
            batch = json.load(response)
        yield from batch
        if len(batch) < 100:
            return
    raise RuntimeError("Too many open PRs to verify this handoff")


def snapshot(pulls, numbers):
    status = {}
    for pr in pulls:
        number = pr["number"]
        head, base = pr["head"], pr["base"]
        if numbers and number not in numbers:
            continue
        if not head["repo"] or head["repo"]["full_name"].lower() != REPO.lower():
            continue
        if not numbers and not head["ref"].startswith("claude/"):
            continue
        state = "draft" if pr["draft"] else "ready for review"
        status[number] = (state, head["sha"], base["ref"], base["sha"])
    return status


def watch(numbers, minutes):
    deadline = time.monotonic() + 60 * minutes
    previous = None
    while True:
        current = snapshot(open_pulls(), numbers)
        if current != previous:
            print(time.strftime("%Y-%m-%d %H:%M:%S %Z"), "Open PRs. CI and approval are separate.")
            for number, (state, head, base, parent) in sorted(current.items()):
                print(f"https://github.com/{REPO}/pull/{number} {state} head={head} base={base}@{parent}")
            missing = set(numbers or previous or ()) - current.keys()
            if missing:
                print("No longer open or unavailable. Check GitHub:", sorted(missing))
            if not current:
                print("No matching open PRs")
            previous = current
            print(flush=True)
        if numbers and set(numbers) == current.keys() and all(s[0] == "ready for review" for s in current.values()):
            return
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            return
        time.sleep(min(300, remaining))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("numbers", type=int, nargs="*", help="PR numbers. Default: open same-repo claude/ branches")
    parser.add_argument("--minutes", type=int, default=0, help="Poll every five minutes for 0 to 120 minutes")
    args = parser.parse_args()
    if not 0 <= args.minutes <= 120 or any(i <= 0 for i in args.numbers):
        parser.error("Use positive PR numbers and at most 120 minutes")
    try:
        watch(args.numbers, args.minutes)
    except (URLError, TimeoutError, ValueError, RuntimeError) as exc:
        raise SystemExit(f"Unable to confirm handoff: {exc}") from exc
