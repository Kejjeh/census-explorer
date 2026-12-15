"""Synthetic, offline checks for the CMS acquisition boundary."""
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from census_explorer import cms_acquire as acq
from tests.test_cms_history import fixture, fields


class AcquireTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.out = Path(directory.name) / 'candidate'
        self.url = json.loads(acq.cms.SOURCES.read_bytes())['sources']['2023']['url']
        mock = patch.object(acq, 'build_opener')
        self.opener = mock.start().return_value
        self.addCleanup(mock.stop)

    def respond(self, raw, url=None, status=200, length=None):
        response = io.BytesIO(raw)
        response.status = status
        response.geturl = lambda: url or self.url
        response.headers = {} if length is None else {'Content-Length': str(length)}
        self.opener.open.return_value = response

    def test_opt_in_and_new_destination(self):
        with self.assertRaises(ValueError):
            acq.acquire(self.out)
        for years in (['2010'], ['2024'], ['2021', '2021'], []):
            with self.assertRaises(ValueError):
                acq.acquire(self.out, years, fetch=True)
        self.out.mkdir()
        with self.assertRaises(FileExistsError):
            acq.acquire(self.out, fetch=True)
        self.opener.open.assert_not_called()

    def test_review_required(self):
        raw = fixture(fields())
        self.respond(raw, length=len(raw))
        candidate = acq.acquire(self.out, ['2023'], fetch=True)
        self.assertEqual(candidate['status'], 'UNREVIEWED')
        self.assertEqual(candidate['coverage']['2023']['rows'], 1)
        self.assertEqual(candidate['pins']['2023']['sha256'], acq.cms.sha(raw))
        self.assertEqual(json.loads((self.out/'candidate.json').read_bytes()), candidate)
        self.assertEqual((self.out/'CostReport_2023_Final.csv').read_bytes(), raw)
        self.assertEqual(self.opener.open.call_args.args[0].full_url, self.url)

    def test_redirect_size_schema_and_network_controls(self):
        with self.assertRaises(ValueError):
            acq.NoRedirect().redirect_request(None)
        with self.assertRaises(ValueError):
            acq.retrieve(self.opener, self.url.replace('https:', 'http:'), '2023')
        self.opener.open.assert_not_called()
        for opts in ({'status':206}, {'length':acq.LIMIT+1}, {'length':1},
                     {'url':'https://example.org/test'}, {}):
            self.respond(b'<html>Not a CSV</html>', **opts)
            with self.assertRaises(ValueError):
                acq.acquire(self.out, ['2023'], fetch=True)
            self.assertFalse(self.out.exists())
        with patch.object(acq, 'LIMIT', 32):
            self.respond(fixture(fields()))
            with self.assertRaisesRegex(ValueError, 'oversized'):
                acq.acquire(self.out, ['2023'], fetch=True)
