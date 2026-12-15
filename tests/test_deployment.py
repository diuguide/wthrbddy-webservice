"""Production traffic may change only after a verified, current deployment."""

import argparse
import importlib
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
deployment = importlib.import_module('deploy_appengine')


class DeploymentTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        previous = Path.cwd()
        self.addCleanup(os.chdir, previous)
        os.chdir(temporary.name)
        Path('target').mkdir()
        Path('target/weatherBuddy-0.0.1-SNAPSHOT.jar').write_bytes(b'tested jar')
        Path('app.yaml').write_text('runtime: java17\nentrypoint: java -jar app.jar\n')
        self.args = argparse.Namespace(
            project='test-project', commit='a' * 40,
            build_id='12345678-1234-1234-1234-123456789abc',
            artifact_bucket='test-artifacts', promote='true',
        )
        self.cloud = Mock(return_value='test-project.ue.r.appspot.com\n')
        self.settings = Mock(return_value={'username': 'admin',
                                          'password_hash': '$2b$12$' + 'a' * 53})
        self.smoke = Mock()
        self.traffic = Mock(return_value={'previous': 1.0})
        self.main = Mock(return_value=self.args.commit)
        patches = patch.multiple(deployment, gcloud=self.cloud, smoke_test=self.smoke,
                                 traffic=self.traffic, current_main=self.main,
                                 admin_settings=self.settings)
        patches.start()
        self.addCleanup(patches.stop)

    def promoted(self):
        return any(call.args[:3] == ('app', 'services', 'set-traffic')
                   for call in self.cloud.call_args_list)

    def test_failed_smoke_test_never_promotes(self):
        self.smoke.side_effect = RuntimeError('broken page')
        with self.assertRaisesRegex(RuntimeError, 'broken page'):
            deployment.deploy(self.args)
        self.assertFalse(self.promoted())

    def test_preview_leaves_traffic_unchanged_and_records_rollback(self):
        self.args.promote = 'false'
        deployment.deploy(self.args)
        self.assertFalse(self.promoted())
        self.main.assert_not_called()
        record = json.loads(Path('target/deployment.json').read_text())
        self.assertEqual(record['previous_traffic'], {'previous': 1.0})
        self.assertIn('--splits=previous=1.0', record['rollback_command'])
        self.assertFalse(record['promoted'])
        deploy_call = self.cloud.call_args_list[1]
        self.assertIn('--no-promote', deploy_call.args)
        self.assertEqual(Path('target/appengine/app.jar').read_bytes(), b'tested jar')

    def test_successful_current_build_promotes_after_smoke_check(self):
        self.smoke.side_effect = lambda url: self.assertFalse(self.promoted())
        deployment.deploy(self.args)
        self.assertTrue(self.promoted())
        record = json.loads(Path('target/deployment.json').read_text())
        self.assertTrue(record['promoted'])
        # Rollback metadata is stored before the traffic update.
        operations = [call.args[:3] for call in self.cloud.call_args_list]
        self.assertLess(operations.index(('storage', 'cp', 'target/deployment.json')),
                        operations.index(('app', 'services', 'set-traffic')))

    def test_older_commit_cannot_replace_newer_main(self):
        self.main.return_value = 'b' * 40
        deployment.deploy(self.args)
        self.assertFalse(self.promoted())

    def test_operator_traffic_change_is_preserved(self):
        self.traffic.side_effect = [{'previous': 1.0}, {'operator-rollback': 1.0}]
        with self.assertRaisesRegex(RuntimeError, 'Traffic changed'):
            deployment.deploy(self.args)
        self.assertFalse(self.promoted())

    def test_manual_build_requires_commit_identity(self):
        self.args.commit = ''
        with self.assertRaisesRegex(ValueError, 'commit SHA'):
            deployment.deploy(self.args)
        self.cloud.assert_not_called()

    def test_missing_login_secret_stops_deployment_before_traffic_changes(self):
        self.settings.side_effect = ValueError('Missing admin secret')
        with self.assertRaises(ValueError):
            deployment.deploy(self.args)
        self.cloud.assert_not_called()
        self.assertFalse(self.promoted())

    def test_only_password_hash_is_staged_and_not_in_rollback_metadata(self):
        deployment.deploy(self.args)
        staged = Path('target/appengine/app.yaml').read_text()
        self.assertIn('WEATHERBUDDY_ADMIN_PASSWORD_HASH', staged)
        self.assertIn('SERVER_SERVLET_SESSION_COOKIE_SECURE: "true"', staged)
        self.assertNotIn('password_hash', Path('target/deployment.json').read_text())


if __name__ == '__main__':
    unittest.main()
