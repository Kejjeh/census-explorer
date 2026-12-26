"""Offline, retrospective NY ICR model checks. See docs/platform/EVIDENCE.md."""
import argparse
from collections import Counter
from dataclasses import dataclass
from hashlib import sha256
from itertools import combinations
import json
from math import ceil, comb, exp, isclose, isfinite, log, sqrt
from pathlib import Path

import duckdb
import numpy as np
from scipy.stats import t
from sklearn.ensemble import GradientBoostingClassifier, RandomForestClassifier
from sklearn.linear_model import LinearRegression, LogisticRegression
from sklearn.metrics import roc_auc_score
from sklearn.neighbors import KNeighborsClassifier
from sklearn.preprocessing import StandardScaler
from sklearn.tree import DecisionTreeClassifier
from threadpoolctl import threadpool_limits

from .payer_revenue import PINS

YEARS = range(2010, 2025)
HOLDOUTS = range(2019, 2025)
SEED = 1419
# Exact reviewed inputs. Refresh explicitly after reconciling the next release.
PINS_REVIEWED = {
    'release': 'hospitals-20261212T234725+0000',
    'financeHash': '3294f867fb5fc76419b72c7e1552a1089a703d0659e74265520795dd7e457091',
    'panelHash': '2ab79991c94d6207b38c7247c07020de0634ec6e4defca2a4646a90dd190637a',
    'archivePinsHash': '24361af4c4748163a2b295ff98bc3cb875ac264394cf7698ab2c98033eda590a',
    'payerHash': '72ab381d71effc5ac0314be38a5c4c88692d29806b3146e0ea0ddeaca89f6301',
}


def encode(obj):
    return json.dumps(obj, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()


def digest(obj):
    return sha256(encode(obj)).hexdigest()


def inputs(db, payers):
    """Require the full annual panel and the matching payer extraction audit trail."""
    sources = db.execute("""SELECT source_id, release_id, artifact_sha256 FROM sources
        WHERE source_id LIKE 'finance/%' ORDER BY source_id""").fetchall()
    if ([s[0] for s in sources] != [f'finance/{y}' for y in YEARS]
            or len({s[1] for s in sources}) != 1 or not all(s[1] and s[2] for s in sources)):
        raise ValueError('Incomplete or mixed finance releases')
    filings = db.execute("""SELECT certificate, year, net, expense, result, margin,
        certificate IN (SELECT certificate FROM sites) FROM icr ORDER BY certificate, year""").fetchall()
    if (len({r[:2] for r in filings}) != len(filings)
            or {r[1] for r in filings} != set(YEARS)):
        raise ValueError('Duplicate filing or unexpected reporting years')
    panel = {}
    linked = set()
    for c, y, net, expense, result, m, current in filings:
        if current:
            linked.add((c, y))
        if m is None:
            if net is not None and net > 0 and result is not None:
                raise ValueError('Unexplained missing margin')
            continue
        if (net is None or net <= 0 or result is None or expense is None or result != net-expense
                or not isfinite(m) or not isclose(m, float(result/net), abs_tol=1e-12)):
            raise ValueError('ICR reconciliation failure')
        panel[c, y] = (float(net), m)

    rows = sorted(payers['rows'])
    if len({(r[0], r[1]) for r in rows}) != len(rows):
        raise ValueError('Duplicate payer certificate-year')
    for c, y, net, m, base, core, other, md, mc in rows:
        amounts = [0 if core is None else core, other, md, mc]
        if ((c, y) not in linked or panel.get((c, y)) != (net, m)
                or any(type(x) is not int or x < 0 for x in amounts)
                or type(base) is not int or base <= 0 or sum(amounts) > base
                or sum(amounts[:2]) > net):
            raise ValueError('Payer scope or amount mismatch')
    for year in YEARS:
        counts = payers['counts'][str(year)]
        by_year = [r for r in rows if r[1] == year]
        if (sum(counts.values()) != sum(y == year for c, y in linked)
                or counts.get('included', 0) != sum(r[5] is not None for r in by_year)
                or counts.get('mixed only', 0) != sum(r[5] is None for r in by_year)):
            raise ValueError('Payer audit counts do not match')
    meta = dict(release=sources[0][1], financeHash=digest(sources),
                panelHash=digest(sorted(panel.items())), payerHash=digest(rows),
                archivePinsHash=digest(json.loads(PINS.read_bytes())),
                filings=len(filings), valid=len(panel), linked=len(linked), payers=len(rows))
    return panel, rows, meta


def fixed_effects(rows, expanded=False):
    """Two-way least squares with certificate-clustered CR1 covariance."""
    records = [(c, y, (a + (b if expanded else 0))/base, m)
               for c, y, _, m, base, a, b, *_ in rows if a is not None]
    ids, year, share, margin = map(np.asarray, zip(*records))
    groups, idx = np.unique(ids, return_inverse=True)
    g, n = len(groups), len(ids)
    X = np.column_stack([share, *[ids == c for c in groups],
                         *[year == y for y in np.unique(year)[1:]]])
    beta, _, rank, _ = np.linalg.lstsq(X, margin, rcond=None)
    if g < 2 or n <= rank or rank < X.shape[1]:
        raise ValueError('Insufficient independent panel variation')
    influence = np.linalg.solve(X.T @ X, X.T)[0] * (margin - X @ beta)
    scores = np.bincount(idx, weights=influence)
    variance = scores @ scores * g/(g-1) * (n-1)/(n-rank)
    half = t.ppf(.975, g-1)*sqrt(variance)
    return dict(n=n, certificates=g, pp=round(10*beta[0], 4),
                ci=[round(10*(beta[0]+s*half), 4) for s in (-1, 1)])


def survival(panel):
    """Time to confirmation, with gaps right-censored at last observed filing."""
    first, last = YEARS[0], YEARS[-1]
    cohort = [c for (c, y), (_, m) in panel.items() if y == first and m > -.10]
    events, censored = Counter(), Counter()
    for c in cohort:
        low = False
        for y in range(first+1, last+1):
            if (c, y) not in panel:
                censored[y-1] += 1
                break
            now = panel[c, y][1] <= -.10
            if low and now:
                events[y] += 1
                break
            low = now
        else:
            censored[last] += 1
    risk, free, greenwood = len(cohort), 1., 0.
    output = []
    for y in YEARS:
        if risk == 0:
            break
        d = events[y]
        free *= 1 - d/risk
        ci = None
        if 0 < free < 1:
            greenwood += d / (risk*(risk-d))
            half = 1.959963984540054*sqrt(greenwood)/abs(log(free))
            ci = [round(exp(-exp(log(-log(free)) + s*half)), 5) for s in (1, -1)]
        output.append(dict(year=y, risk=risk, events=d, censored=censored[y],
                           free=round(free, 5), ci=ci))
        risk -= d + censored[y]
    return output


def shifts(panel):
    """One descriptive level shift per certificate, on the current contiguous run."""
    last = YEARS[-1]
    results = {}
    for cert in sorted(c for c, y in panel if y == last):
        start = last
        while (cert, start-1) in panel:
            start -= 1
        m = np.asarray([panel[cert, y][1] for y in range(start, last+1)])
        if len(m) < 6:
            continue
        results[cert] = None
        total = np.sum((m - m.mean())**2)
        candidates = []
        for k in range(3, len(m)-2):
            diff = m[k:].mean() - m[:k].mean()
            gain = k*(len(m)-k)/len(m)*diff**2
            candidates.append((gain, k, diff))
        gain, k, diff = max(candidates, key=lambda x: x[0])
        if abs(diff) >= .05-1e-12 and gain >= .5*total:
            results[cert] = dict(start=start, year=start+k, pp=round(100*diff, 2))
    return results


@dataclass(frozen=True)
class Example:
    cert: str
    year: int  # target year
    x: tuple
    margin: float | None

    @property
    def event(self):
        return int(self.margin <= self.x[0] - .05 + 1e-12)


def examples(panel):
    rows = []
    for (c, y), (net, m) in sorted(panel.items()):
        if (c, y-1) not in panel or y >= YEARS[-1]:
            continue
        prior, p = panel[c, y-1]
        features = (m, p, log(net), max(-1., min(1., log(net/prior))))
        rows.append(Example(c, y+1, features, panel.get((c, y+1), (None, None))[1]))
    return rows


def tree_shap(model, background, X):
    """Exact interventional Shapley values over all subsets of four features."""
    n, d = X.shape
    grid = {}
    for k in range(d+1):
        for subset in combinations(range(d), k):
            hybrid = np.where(np.isin(np.arange(d), subset), X[:, None, :], background[None, :, :])
            pred = model.predict_proba(hybrid.reshape(-1, d))[:, 1]
            grid[frozenset(subset)] = pred.reshape(n, -1).mean(axis=1)
    phi = np.zeros_like(X, dtype=float)
    for j in range(d):
        for subset, score in grid.items():
            if j not in subset:
                delta = grid[subset | {j}] - score
                phi[:, j] += delta / (d*comb(d-1, len(subset)))
    if not np.allclose(phi.sum(axis=1) + grid[frozenset()], model.predict_proba(X)[:, 1],
                       atol=1e-10, rtol=0):
        raise ValueError('Tree attribution additivity failed')
    return phi


def radius(errors, nominal):
    rank = ceil((len(errors) + 1) * nominal)
    if rank > len(errors) or rank < 1:
        raise ValueError('Insufficient calibration observations')
    return float(np.sort(errors)[rank-1])


def predict(train, test, year):
    """No test labels used in fitting, attribution, or calibration."""
    if (not train or not test or any(r.year >= year or r.margin is None for r in train)
            or any(r.year != year for r in test)):
        raise ValueError('Invalid temporal split')
    X, Z = (np.array([r.x for r in rows]) for rows in (train, test))
    y = np.array([r.event for r in train])
    m = np.array([r.margin for r in train])
    if len(train) < 100 or min(sum(y), sum(1-y)) < 10:
        raise ValueError('Sparse training outcomes')
    recent = np.array([r.year >= year-2 for r in train])
    fit = LinearRegression().fit(X[~recent], m[~recent])
    residuals = abs(m[recent] - fit.predict(X[recent]))
    intervals = [radius(residuals, p) for p in (.80, .95)]
    scaler = StandardScaler().fit(X)
    lost = X[:, 0] < 0
    rates = [(1 + y[lost == flag].sum())/(2 + (lost == flag).sum()) for flag in (False, True)]
    baseline = np.where(Z[:, 0] < 0, rates[1], rates[0])
    by_cert = Counter(r.cert for r in train)
    events = Counter(r.cert for r in train if r.event)
    pooled = [(events[r.cert] + 10*y.mean())/(by_cert[r.cert] + 10) for r in test]
    models = {
        'logit': LogisticRegression(C=1/(.02*len(y)), tol=1e-9, max_iter=1000),
        'tree': DecisionTreeClassifier(max_depth=3, min_samples_leaf=35, random_state=SEED),
        'forest': RandomForestClassifier(n_estimators=150, max_depth=5, min_samples_leaf=15,
                                         n_jobs=1, random_state=SEED),
        'boost': GradientBoostingClassifier(n_estimators=60, learning_rate=.05, max_depth=2,
                                            min_samples_leaf=20, random_state=SEED),
        'knn': KNeighborsClassifier(n_neighbors=50, n_jobs=1),
    }
    probabilities = {'transition': baseline, 'pooled': np.array(pooled)}
    for key, model in models.items():
        scaled = key in ('logit', 'knn')
        model.fit(scaler.transform(X) if scaled else X, y)
        probabilities[key] = model.predict_proba(scaler.transform(Z) if scaled else Z)[:, 1]
    probabilities['blend'] = np.mean([probabilities[k] for k in models], axis=0)
    shap = None
    if year == HOLDOUTS[-1]:
        # All training rows as background, batched to bound peak memory.
        shap = np.vstack([tree_shap(models['tree'], X, batch)
                          for batch in np.array_split(Z, min(len(Z), 8))])
    return probabilities, fit.predict(Z), intervals, int(recent.sum()), shap


def score(y, p):
    auc = None if len(set(y)) == 1 else round(roc_auc_score(y, p), 5)
    return dict(brier=round(np.mean((p-y)**2), 6), auc=auc, mean=round(p.mean(), 5))


def calibrate(y, p):
    band = np.minimum(4, (p*5).astype(int))
    return [dict(n=int(sum(band == k)), observed=round(y[band == k].mean(), 5),
                 mean=round(p[band == k].mean(), 5)) if np.any(band == k) else None
            for k in range(5)]


def paired_interval(groups, losses):
    """Paired certificate bootstrap on fixed out-of-time predictions."""
    labels, idx = np.unique(groups, return_inverse=True)
    if len(labels) < 2:
        raise ValueError('Insufficient clusters')
    sample = np.random.default_rng(SEED).integers(len(labels), size=(2000, len(labels)))
    total = np.bincount(idx, weights=losses)[sample].sum(axis=1)
    count = np.bincount(idx)[sample].sum(axis=1)
    return np.quantile(total/count, [.025, .975]).round(6).tolist()


def coverage(actual, pred, carry, widths):
    errors = abs(actual - pred)
    return dict(n=len(actual), linearMAE=round(100*errors.mean(), 4),
                carryMAE=round(100*abs(actual-carry).mean(), 4),
                hits=(errors[:, None] <= widths).sum(axis=0).tolist(),
                fullWidth=(200*widths.mean(axis=0)).round(4).tolist())


def evaluate(panel):
    records = examples(panel)
    folds, scored, predictions, linear, widths = [], [], [], [], []
    for year in HOLDOUTS:
        train = [r for r in records if r.year < year and r.margin is not None]
        test = [r for r in records if r.year == year]
        known = np.array([r.margin is not None for r in test])
        probs, pred, radii, ncal, shap = predict(train, test, year)
        test = [r for r in test if r.margin is not None]
        if not test:
            raise ValueError('No outcomes to score')
        y = np.array([r.event for r in test])
        pr = {k: p[known] for k, p in probs.items()}
        interval = np.tile(radii, (len(test), 1))
        check = coverage(np.array([r.margin for r in test]), pred[known],
                         np.array([r.x[0] for r in test]), interval)
        folds.append(dict(year=year, train=len(train), calibration=ncal, eligible=len(known),
                          events=int(y.sum()), margin=check, scores={k: score(y, p) for k, p in pr.items()}))
        scored.extend(test)
        predictions.append(pr)
        linear.append(pred[known])
        widths.append(interval)
    probs = {k: np.concatenate([p[k] for p in predictions]) for k in predictions[0]}
    groups = [r.cert for r in scored]
    y = np.array([r.event for r in scored])
    actual = np.array([r.margin for r in scored])
    carry = np.array([r.x[0] for r in scored])
    low = np.array([r.x[2] < log(250_000_000) for r in scored])
    pred, interval = np.concatenate(linear), np.vstack(widths)
    scores = {}
    for k, p in probs.items():
        diff = (y-p)**2 - (y-probs['transition'])**2
        scores[k] = dict(**score(y, p), delta=round(diff.mean(), 6),
                         ci=paired_interval(groups, diff), bands=calibrate(y, p))
    margin = {k: coverage(actual[s], pred[s], carry[s], interval[s])
              for k, s in [('all', slice(None)), ('smaller', low), ('larger', ~low)]}
    margin['all']['deltaCI'] = paired_interval(groups, 100*(abs(pred-actual) - abs(carry-actual)))
    return dict(folds=folds, scores=scores, margin=margin, certificates=len(set(groups)),
                treeMeanAbsPP=(100*abs(shap[known]).mean(axis=0)).round(4).tolist())


def build(db, payers):
    panel, rows, meta = inputs(db, payers)
    if any(meta[k] != v for k, v in PINS_REVIEWED.items()):
        raise ValueError('Unreviewed inputs. Reconcile source and panel digests before publishing.')
    with threadpool_limits(limits=1):
        return dict(version=1, source=meta, core=fixed_effects(rows),
                    expanded=fixed_effects(rows, True), survival=survival(panel),
                    shifts=shifts(panel), review=evaluate(panel))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('warehouse', type=Path)
    parser.add_argument('payers', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    if args.output.resolve().is_relative_to(PINS.parents[1]):
        parser.error('Review the candidate outside the repository before publication')
    with duckdb.connect(str(args.warehouse), read_only=True) as db:
        data = build(db, json.loads(args.payers.read_bytes()))
    payload = encode(data) + b'\n'
    with args.output.open('xb') as output:
        output.write(payload)
    print(len(payload), sha256(payload).hexdigest())


if __name__ == '__main__':
    main()
