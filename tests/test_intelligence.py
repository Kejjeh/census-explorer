"""Run the hospital browser logic in the normal Python/Node test job."""
import os
from pathlib import Path
import shutil
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[1]


class HospitalBrowserTests(unittest.TestCase):
    def test_offline_browser_suites(self):
        node = shutil.which('node') or shutil.which('nodejs')
        if not node:
            self.skipTest('Node not installed, run node --test tests/js/hospital-*.test.js')
        suites = sorted((ROOT / 'tests/js').glob('hospital-*.test.js'))
        self.assertGreaterEqual(len(suites), 9)
        # Real-release regression tests are run separately, with explicit inputs.
        env = {k: v for k, v in os.environ.items() if not k.startswith('ATLAS_')}
        run = subprocess.run([node, '--test', '--test-reporter=tap', *map(str, suites)],
                             cwd=ROOT, env=env, timeout=120, stdout=subprocess.PIPE,
                             stderr=subprocess.STDOUT, encoding='utf-8', errors='replace')
        self.assertEqual(run.returncode, 0, run.stdout)
