"""Phase 14 checks. The published release checks always run, even on stdlib CI."""
from dataclasses import replace
from hashlib import sha256
from importlib.util import find_spec
import json
import math
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
OPTIONAL = all(find_spec(k) for k in ('duckdb', 'numpy', 'scipy', 'sklearn', 'threadpoolctl'))
if OPTIONAL:
    from census_explorer import evidence as e


class PublishedReview(unittest.TestCase):
    def setUp(self):
        raw = (ROOT / 'intelligence/evidence.json').read_bytes()
        self.assertEqual(sha256(raw.replace(b'\r\n', b'\n')).hexdigest(),
                         '4ee982cf5c723681b78687fad75d4909e5059e4cd08b157ebf69842b63ddf856')
        self.d = json.loads(raw)

    def test_universe(self):
        self.assertEqual(set(self.d), {'source', 'review', 'shifts', 'core', 'expanded', 'version', 'survival'})
        s = self.d['source']
        self.assertEqual((s['filings'], s['valid'], s['linked'], s['payers']), (2721, 2703, 1883, 1812))
        for measure in ('core', 'expanded'):
            self.assertEqual((self.d[measure]['n'], self.d[measure]['certificates']), (1711, 127))
        self.assertEqual(len(self.d['shifts']), 159)
        for cert, item in self.d['shifts'].items():
            self.assertRegex(cert, r'^\d{7}H$')
            if item:
                self.assertEqual(set(item), {'start', 'year', 'pp'})
                self.assertGreaterEqual(item['year']-item['start'], 3)
                self.assertLessEqual(item['year'], 2022)
                self.assertGreaterEqual(abs(item['pp']), 5)
        risk = 138
        for row in self.d['survival']:
            self.assertEqual(row['risk'], risk)
            risk -= row['events'] + row['censored']
        self.assertEqual(risk, 0)

    def test_backtest_denominators(self):
        review = self.d['review']
        folds = review['folds']
        self.assertEqual([(f['year'], f['eligible'], f['margin']['n'], f['events']) for f in folds],
                         [(2019,180,175,46), (2020,175,171,131), (2021,172,167,13),
                          (2022,168,165,64), (2023,165,164,38), (2024,164,159,32)])
        for a, b in zip(folds, folds[1:]):
            self.assertEqual(a['train']+a['margin']['n'], b['train'])
        for k, score in review['scores'].items():
            n = sum(b['n'] for b in score['bands'] if b)
            self.assertEqual(n, 1001)
            check = sum(f['margin']['n']*f['scores'][k]['brier'] for f in folds)/n
            self.assertAlmostEqual(check, score['brier'], delta=1e-6)
        m = review['margin']
        for i in range(2):
            total = m['all']['hits'][i]
            self.assertEqual(total, m['larger']['hits'][i]+m['smaller']['hits'][i])
            self.assertEqual(total, sum(f['margin']['hits'][i] for f in folds))


@unittest.skipUnless(OPTIONAL, 'Install requirements-evidence.txt for model tests')
class NumericalChecks(unittest.TestCase):
    def test_known_panel_slope_and_rank_deficiency(self):
        rows = []
        for c in range(5):
            for year in range(4):
                x = (c+1)*(year+1)
                rows.append((str(c), year, 100, .3*x/100+c/10-year/20, 100, x, 2))
        rows.pop()
        fit = e.fixed_effects(rows)
        self.assertEqual(fit['pp'], 3)
        self.assertEqual(fit['ci'], [3, 3])
        with self.assertRaises(ValueError):
            e.fixed_effects([(*r[:5], 5, 0) for r in rows])

    def test_gaps_and_event_date(self):
        panel = {(c, y): (1, m) for c, values in {
            'a': [.01, -.10, -.10], 'b': [.02, None, -.20, -.20], 'c': [-.11, -.11],
            'd': [.03, -.20, .01]}.items() for y, m in enumerate(values, 2010) if m is not None}
        curve = e.survival(panel)
        self.assertEqual(curve[0]['risk'], 3)
        self.assertEqual(curve[0]['censored'], 1)
        self.assertEqual(curve[-1]['year'], 2012)
        self.assertEqual(curve[-1]['free'], .5)
        self.assertEqual(curve[-1]['events'], 1)
        self.assertTrue(all(r.year != 2012 or r.cert != 'b' for r in e.examples(panel)))
        self.assertEqual(e.Example('a', 2015, (.15,), .10).event, 1)

    def test_shift_and_calibration_rank(self):
        panel = {('a', y): (10, .01 if y < 2022 else -.10) for y in range(2019, 2025)}
        self.assertEqual(e.shifts(panel)['a'], dict(start=2019, year=2022, pp=-11.))
        del panel['a', 2021]
        self.assertEqual(e.shifts(panel), {})
        self.assertEqual(e.radius(range(1, 21), .95), 20)
        with self.assertRaises(ValueError):
            e.radius([1, 2], .95)
        self.assertEqual(e.paired_interval(['a','a','b'], [1.,1.,1.]), [1.,1.])

    def test_future_labels_never_in_fit(self):
        panel = {(str(c), y): (1e6+c*y, .1*math.sin(c+2*y))
                 for c in range(20) for y in e.YEARS}
        rows = e.examples(panel)
        train, test = ([r for r in rows if r.year < 2024], [r for r in rows if r.year == 2024])
        with e.threadpool_limits(limits=1):
            p, linear, radius, count, shap = e.predict(train, test, 2024)
            q, change, widths, n, attribution = e.predict(train, [replace(r, margin=None) for r in test], 2024)
        self.assertEqual(count, 40)
        self.assertEqual(n, count)
        for k in p:
            e.np.testing.assert_array_equal(p[k], q[k])
        e.np.testing.assert_array_equal(linear, change)
        e.np.testing.assert_array_equal(shap, attribution)
        self.assertEqual(radius, widths)
        with self.assertRaises(ValueError):
            e.predict(train+test[:1], test, 2024)
