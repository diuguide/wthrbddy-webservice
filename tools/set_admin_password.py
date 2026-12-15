#!/usr/bin/env python3
"""Set the dashboard password hash in Secret Manager; redeploy to apply it."""

import argparse
import getpass
import json
import re
import subprocess


def main():
    import bcrypt  # Install locally with: python3 -m pip install bcrypt

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--project', default='intense-idea-281222')
    parser.add_argument('--username', default='admin')
    args = parser.parse_args()
    if not re.fullmatch(r'[A-Za-z0-9_.@-]{1,64}', args.username):
        parser.error('Use 1–64 letters, digits, dots, underscores, @ or hyphens for the username')
    password = getpass.getpass('New dashboard password (at least 16 characters): ')
    if len(password) < 16 or len(password.encode()) > 72:
        parser.error('Use at least 16 characters and no more than 72 UTF-8 bytes')
    if password != getpass.getpass('Confirm password: '):
        parser.error('Passwords do not match')
    payload = json.dumps({'username': args.username,
                          'password_hash': bcrypt.hashpw(password.encode(),
                                                         bcrypt.gensalt(rounds=12)).decode()})
    subprocess.run(['gcloud', 'secrets', 'versions', 'add', 'wthrbddy-admin-login',
                    '--project=' + args.project, '--data-file=-', '--quiet'],
                   input=payload, text=True, check=True, stdout=subprocess.DEVNULL)
    print('Password hash updated. Redeploy the webservice to apply it and end existing sessions.')


if __name__ == '__main__':
    main()
