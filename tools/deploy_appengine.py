#!/usr/bin/env python3
"""Deploy a tested JAR, verify its version URL, then optionally promote it."""

import argparse
import json
from pathlib import Path
import re
import shutil
import subprocess
from urllib.request import Request, urlopen

from smoke_test import smoke_test


def gcloud(*args, capture=False):
    command = ['gcloud', *args, '--quiet']
    print('+ ' + ' '.join(command), flush=True)
    result = subprocess.run(command, check=True, text=True,
                            stdout=subprocess.PIPE if capture else None)
    return result.stdout if capture else None


def current_main():
    request = Request(
        'https://api.github.com/repos/diuguide/wthrbddy-webservice/git/ref/heads/main',
        headers={'Accept': 'application/vnd.github+json', 'User-Agent': 'wthrbddy-deploy'},
    )
    with urlopen(request, timeout=30) as response:
        return json.load(response)['object']['sha']


def traffic(project):
    service = json.loads(gcloud('app', 'services', 'describe', 'default',
                                '--project=' + project, '--format=json', capture=True))
    return service['split']['allocations']


def admin_settings(project):
    """Load only a password hash; neither plaintext nor secrets enter source control."""
    settings = json.loads(gcloud('secrets', 'versions', 'access', 'latest',
                                '--secret=wthrbddy-admin-login', '--project=' + project,
                                capture=True))
    if (not isinstance(settings, dict)
            or not re.fullmatch(r'[A-Za-z0-9_.@-]{1,64}', settings.get('username', ''))
            or not re.fullmatch(r'\$2[aby]\$(?:10|11|12|13|14)\$[./A-Za-z0-9]{53}',
                                settings.get('password_hash', ''))):
        raise ValueError('Admin login secret must contain a username and BCrypt password_hash')
    return settings


def deploy(args):
    if not re.fullmatch(r'[0-9a-f]{40}', args.commit):
        raise ValueError('A full commit SHA is required; set COMMIT_SHA for manual builds')
    if not re.fullmatch(r'[0-9a-f-]{36}', args.build_id):
        raise ValueError('A Cloud Build ID is required')
    version = 'g-%s-%s' % (args.commit[:12], args.build_id[:8])
    staged = Path('target/appengine')
    staged.mkdir(parents=True, exist_ok=True)
    settings = admin_settings(args.project)
    source_yaml = Path('app.yaml').read_text()
    if re.search(r'^env_variables:', source_yaml, flags=re.MULTILINE):
        raise ValueError('Merge deployment settings with app.yaml env_variables before deploying')
    # JSON strings are valid YAML scalars. Values never appear in logs or rollback records.
    environment = {'WEATHERBUDDY_ADMIN_USERNAME': settings['username'],
                   'WEATHERBUDDY_ADMIN_PASSWORD_HASH': settings['password_hash'],
                   'SERVER_SERVLET_SESSION_COOKIE_SECURE': 'true'}
    (staged / 'app.yaml').write_text(source_yaml.rstrip() + '\nenv_variables:\n' + ''.join(
        '  %s: %s\n' % (key, json.dumps(value)) for key, value in environment.items()))
    shutil.copyfile('target/weatherBuddy-0.0.1-SNAPSHOT.jar', staged / 'app.jar')
    previous = traffic(args.project)
    hostname = gcloud('app', 'describe', '--project=' + args.project,
                      '--format=value(defaultHostname)', capture=True).strip()
    version_url = 'https://%s-dot-%s' % (version, hostname)
    splits = ','.join('%s=%s' % item for item in sorted(previous.items()))
    record = {
        'commit': args.commit, 'build_id': args.build_id, 'version': version,
        'version_url': version_url, 'previous_traffic': previous,
        'promoted': False,
        'rollback_command': 'gcloud app services set-traffic default --project=%s --splits=%s'
                            % (args.project, splits),
    }

    def save_record():
        Path('target/deployment.json').write_text(json.dumps(record, indent=2) + '\n')
        # Persist rollback metadata before traffic changes, even if promotion fails.
        gcloud('storage', 'cp', 'target/deployment.json',
               'gs://%s/deployments/%s.json' % (args.artifact_bucket, args.build_id))

    print('Previous traffic: ' + json.dumps(previous), flush=True)
    gcloud('app', 'deploy', str(staged / 'app.yaml'), '--project=' + args.project,
           '--version=' + version, '--no-promote', '--no-stop-previous-version')
    smoke_test(version_url)
    save_record()
    if args.promote == 'false':
        print('Verified preview; production traffic is unchanged: ' + version_url, flush=True)
        return
    # An older build must not replace a newer main commit or an operator's rollback.
    if current_main() != args.commit:
        record['promotion_skipped'] = 'main has advanced since this build started'
        save_record()
        print(record['promotion_skipped'], flush=True)
        return
    if traffic(args.project) != previous:
        raise RuntimeError('Traffic changed during deployment; review before promoting')
    gcloud('app', 'services', 'set-traffic', 'default', '--project=' + args.project,
           '--splits=' + version + '=1')
    record['promoted'] = True
    save_record()
    print('Promoted ' + version + '. Rollback: ' + record['rollback_command'], flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--project', required=True)
    parser.add_argument('--commit', required=True)
    parser.add_argument('--build-id', required=True)
    parser.add_argument('--artifact-bucket', required=True)
    parser.add_argument('--promote', choices=('true', 'false'), default='false')
    deploy(parser.parse_args())


if __name__ == '__main__':
    main()
