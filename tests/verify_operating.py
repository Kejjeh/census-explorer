"""Run with unrounded private payer build and pinned public accounts."""
import json
import sys
from pathlib import Path

import numpy as np
from scipy.stats import t


def fit(pairs):
    x, y = np.asarray(pairs).T
    design = np.column_stack([np.ones(len(x)), x])
    coef, _, rank, _ = np.linalg.lstsq(design, y, rcond=None)
    if rank != 2:
        raise ValueError('No independent share variation')
    # HC3 residual scores with one observation per certificate.
    inverse = np.linalg.pinv(design)
    leverage = np.einsum('ij,ji->i', design, inverse)
    scores = (y - design @ coef) * inverse[1] / (1 - leverage)
    delta = t.ppf(.975, len(x) - 2) * np.linalg.norm(scores)
    return [len(x), *(round(float(v * 10), 3) for v in (coef[1], coef[1]-delta, coef[1]+delta))]


def run(source):
    root = Path(__file__).resolve().parents[1]
    accounts = json.loads((root / 'intelligence/accounts.json').read_text())['byCert']
    data = json.loads(source.read_text(encoding='utf8'))['rows']
    estimates = {'core': [], 'expanded_matched': [], 'expanded_all': []}
    seen = set()
    for c, y, net, _, base, core, other, _, _ in data:
        if y != 2024:
            continue
        row = accounts[c]
        if net != row['net'] or base <= 0 or c in seen:
            raise ValueError('Scope or linkage failure')
        seen.add(c)
        revenue = net + row['other']
        if revenue <= 0 or revenue - row['expense'] != row['operating']:
            raise ValueError('Unreconciled operating result')
        margin = row['operating']/revenue
        wide = ((core or 0) + other) / base
        if not 0 <= wide <= 1:
            raise ValueError('Invalid share')
        estimates['expanded_all'].append((wide, margin))
        if core is not None:
            estimates['core'].append((core/base, margin))
            estimates['expanded_matched'].append((wide, margin))
    result = {k: fit(v) for k, v in estimates.items()}
    if [len(v) for v in estimates.values()] != [105, 105, 121]:
        raise ValueError('Review alternate payer coverage before updating results')
    print(result)
    return result


if __name__ == '__main__':
    run(Path(sys.argv[1]))
