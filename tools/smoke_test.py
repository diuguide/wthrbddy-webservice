#!/usr/bin/env python3
"""Check ingestion and rendered readings on an isolated App Engine version."""

import argparse
import time
from urllib.error import URLError
from urllib.request import urlopen

STATION = 2147483647


def smoke_test(base_url, timeout=180):
    deadline = time.monotonic() + timeout
    while True:
        try:
            # This ID is reserved for smoke tests. Use a version URL, never production.
            with urlopen(base_url + '/inbound/72.5-48.0-%s' % STATION, timeout=20) as response:
                body = response.read().decode()
                if response.status != 200 or 'Station ID: %s' % STATION not in body:
                    raise ValueError('Ingestion response is invalid')
            with urlopen(base_url + '/station/%s' % STATION, timeout=20) as response:
                page = response.read().decode()
                if response.status != 200 or not all(
                        value in page for value in ('72.5', '48.0', str(STATION))):
                    raise ValueError('Station page is missing the uploaded readings')
            print('Smoke test passed: ingestion and rendered readings at ' + base_url, flush=True)
            return
        except (URLError, OSError, ValueError) as error:
            if time.monotonic() >= deadline:
                raise RuntimeError('Smoke test failed at ' + base_url) from error
            print('Waiting for version to be ready: ' + str(error), flush=True)
            time.sleep(5)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('version_url')
    args = parser.parse_args()
    smoke_test(args.version_url.rstrip('/'))
