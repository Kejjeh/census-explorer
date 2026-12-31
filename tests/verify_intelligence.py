"""Independently reproduce browser calculations from the private DuckDB release.

Run against the JSON created with tests/atlas_intelligence.cjs. No network or writes.
"""
import argparse
import hashlib
import json
import math
from collections import defaultdict
from pathlib import Path
from statistics import median

import duckdb
import numpy as np
from scipy.optimize import minimize
from scipy.special import expit


def check(actual, expected, where, tol=1e-7):
    if not math.isclose(actual, expected, abs_tol=tol, rel_tol=1e-12):
        raise ValueError(f"{where}: {actual} vs {expected}")


def verify_risk(series, reference):
    examples = []
    for (cert, year), (margin, rev) in series.items():
        if (cert, year-1) not in series:
            continue
        last, prev = series[cert, year-1]
        nxt = series.get((cert, year+1))
        examples.append((year+1, cert, [np.clip(margin, -1, 1), np.clip(last, -1, 1),
                                      math.log(rev), np.clip(math.log(rev/prev), -1, 1)],
                         int(nxt[0] < 0) if nxt else -1))
    x = np.array([r[2] for r in examples])
    year = np.array([r[0] for r in examples])
    y = np.array([r[3] for r in examples])
    checked = 0
    for t in range(2019, 2026):
        train = (year < t) & (y >= 0)
        test = (year == t) & ((y >= 0) | (t == 2025))
        X = np.column_stack((np.ones(len(x)), (x-x[train].mean(axis=0))/x[train].std(axis=0)))
        a, labels = X[train], y[train]

        def loss(beta):
            logits = a @ beta
            value = np.mean(np.logaddexp(0, logits)-logits*labels) + .01*np.dot(beta[1:], beta[1:])
            grad = a.T @ (expit(logits)-labels)/len(a) + np.r_[0, .02*beta[1:]]
            return value, grad

        fit = minimize(loss, np.zeros(5), method='BFGS', jac=True, options={'gtol': 1e-10})
        if np.max(abs(fit.jac)) > 1e-7:
            raise ValueError('Independent logistic fit did not converge')
        p = expit(X[test] @ fit.x)
        old = []
        for is_loss in [False, True]:
            z = y[train & ((x[:, 0] < 0) == is_loss)]
            old.append((1+z.sum())/(2+len(z)))
        base = np.where(x[test, 0] < 0, old[1], old[0])
        if t == 2025:
            check(len(p), len(reference['sites']), 'risk cohort')
            for j, i in enumerate(np.flatnonzero(test)):
                r = reference['sites'][examples[i][1]]
                check(p[j], r['p'], 'probability')
                check(base[j], r['baseline'], 'transition')
        else:
            r = reference['folds'][t-2019]
            check(len(p), r['n'], 'risk fold n')
            check(np.mean((p-y[test])**2), r['brier'], 'Brier')
            check(np.mean((base-y[test])**2), r['baselineBrier'], 'baseline Brier')
            checked += len(p)
    print(f"Risk verified across {checked} past filing-years and {len(p)} projections")


def verify_flags(kind, series):
    changes = {}
    by_year = defaultdict(list)
    for (key, t), (val, size) in series.items():
        before = series.get((key, t-1))
        if not before or (kind == 'volume' and before[0] < 500):
            continue
        v = val / before[0]-1 if kind == 'volume' else val-before[0]
        changes[key, t] = v
        thresholds = [5000, 15000] if kind == 'volume' else [2e8, 1e9]
        by_year[t, sum(before[1] >= x for x in thresholds)].append((key, v))
    for (t, _), sample in by_year.items():
        for key, v in sample:
            history = []
            for y in range(t-1, t-6, -1):
                if (key, y) not in changes:
                    break
                history.append(changes[key, y])
            if abs(v) + 1e-12 < (.1 if kind == 'volume' else .05):
                continue
            for values, minimum in [(history, 4), ([n for k, n in sample if k != key], 10)]:
                if len(values) < minimum:
                    continue
                center = median(values)
                mad = median(abs(z-center) for z in values)
                if mad > 1e-12 and abs(v-center)*.67448975 >= 3.5*mad:
                    yield (key, kind, t)
                    break


def verify_volume(series, results):
    levels = [.5, .8, .95]
    for h in [1, 2, 3]:
        predictions, scored = [], []
        for origin in range(2012, 2025):
            previous = [r for r in predictions if r[0] <= origin]
            best = int(len(previous) >= 60 and sum(abs(r[2][1]-r[1])-abs(r[2][0]-r[1]) for r in previous) < 0)
            bands = {}
            for group in range(3):
                peers = [r for r in previous if r[3] == group]
                if len(peers) < 60:
                    peers = previous
                if len(peers) >= 60:
                    scores = sorted(abs(math.log(a/est[best])) for _, a, est, _ in peers)
                    bands[group] = [scores[math.ceil((len(scores)+1)*v)-1] for v in levels]
            for key, t in series:
                if t != origin:
                    continue
                counts = [series.get((key, y), (0,))[0] for y in range(t-3, t+1)]
                if min(counts) < 500:
                    continue
                growth = median(math.log(b/a) for a, b in zip(counts, counts[1:]))
                base = counts[-1]
                group = int(base >= 5000)+int(base >= 15000)
                pred = [base, math.floor(.5+base*math.exp(.5*h*max(-.1, min(.1, growth))))]
                goal = t+h
                actual = series.get((key, goal), (None,))[0]
                if actual is not None:
                    predictions.append((goal, actual, pred, group))
                if group not in bands:
                    continue
                intervals = [(math.floor(pred[best]*math.exp(-q)), math.ceil(pred[best]*math.exp(q)))
                             for q in bands[group]]
                if t == 2024:
                    shown = results['forecasts'][key][h-1]
                    check(shown['estimate'], pred[best], 'forecast')
                    for pair, row in zip(intervals, shown['intervals'], strict=True):
                        check(row['lo'], pair[0], 'lower')
                        check(row['hi'], pair[1], 'upper')
                elif goal >= 2019 and actual is not None:
                    scored.append([abs(pred[best]-actual), abs(base-actual)] +
                                  [int(lo <= actual <= hi) for lo, hi in intervals])
        ref = results['performance'][h-1]
        check(len(scored), ref['n'], 'forecast cohort')
        for value, expected in zip(np.mean(scored, axis=0), [ref['mae'], ref['baselineMae'], *ref['coverage']], strict=True):
            check(value, expected, 'forecast score')
        print(f"Horizon {h}: {len(scored)} site-years verified, mean absolute error {ref['mae']:.2f}")


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("warehouse", type=Path)
    cli.add_argument("browser_results", type=Path)
    args = cli.parse_args()
    ref = json.loads(args.browser_results.read_bytes())
    folder = args.warehouse
    manifest = json.loads((folder/'manifest.json').read_bytes())
    with (folder/'atlas.duckdb').open('rb') as f:
        if hashlib.file_digest(f, 'sha256').hexdigest() != manifest['database_sha256']:
            raise ValueError('Database checksum mismatch')
    with duckdb.connect(str(folder/'atlas.duckdb'), read_only=True) as db:
        icr = {(c, y): (float(a)/float(b), float(b)) for c, y, a, b in db.execute(
            "SELECT certificate, year, result, net FROM icr WHERE result IS NOT NULL AND net>0").fetchall()}
        activity = {(p, y): (n, n) for p, y, n in db.execute(
            "SELECT pfi, year, discharges FROM sparcs WHERE payer='All' AND discharges>=11").fetchall()}
    verify_risk(icr, ref['risk'])
    flags = set(verify_flags('margin', icr)) | set(verify_flags('volume', activity))
    if flags != set(map(tuple, ref['flags'])):
        raise ValueError('Flag sets differ')
    print(f'All {len(flags)} site and filing flags verified')
    verify_volume(activity, ref)


if __name__ == "__main__":
    main()
