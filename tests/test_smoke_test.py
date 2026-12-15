"""Deployment must verify that the dashboard stays private."""

from pathlib import Path
import sys
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
from smoke_test import smoke_test


class Response:
    status = 200

    def __init__(self, text, url='https://preview.test/login'):
        self.text = text
        self.url = url

    def read(self):
        return self.text.encode()

    def __enter__(self):
        return self

    def __exit__(self, *args):
        pass


class SmokeTests(unittest.TestCase):
    def responses(self):
        return [Response('Station ID: 2147483647'),
                Response('72.5 48.0 2147483647'),
                Response('<input name="password"><input name="_csrf">')]

    def test_public_readings_and_private_dashboard_pass(self):
        replies = self.responses() + [HTTPError('https://preview.test/api/admin/overview',
                                                401, 'Unauthorized', {}, None)]
        with patch('smoke_test.urlopen', side_effect=replies):
            smoke_test('https://preview.test', timeout=0)

    def test_exposed_admin_api_fails(self):
        with patch('smoke_test.urlopen', side_effect=self.responses() + [Response('{}')]):
            with self.assertRaises(RuntimeError):
                smoke_test('https://preview.test', timeout=0)

    def test_dashboard_without_csrf_login_fails(self):
        replies = self.responses()
        replies[2] = Response('<input name="password">')
        with patch('smoke_test.urlopen', side_effect=replies):
            with self.assertRaises(RuntimeError):
                smoke_test('https://preview.test', timeout=0)

    def test_unprotected_dashboard_does_not_pass_as_login(self):
        replies = self.responses()
        replies[2].url = 'https://preview.test/admin'
        with patch('smoke_test.urlopen', side_effect=replies):
            with self.assertRaises(RuntimeError):
                smoke_test('https://preview.test', timeout=0)


if __name__ == '__main__':
    unittest.main()
