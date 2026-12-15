# Build and deployment pipeline

The repository uses Google Cloud Build in project `intense-idea-281222`.
App Engine remains Java 17, service `default`, region `us-east1`.

| Event | Trigger | Configuration | Result |
| --- | --- | --- | --- |
| Pull request into `main` | `wthrbddy-ws-ci` | `cloudbuild.ci.yaml` | Tests and reports; no deployment |
| Push to `main` | `wthrbddy-ws-publish` | `cloudbuild.yaml` | Verify, deploy, smoke-test, promote |

Both configurations run `mvn --batch-mode --no-transfer-progress clean verify`.
This runs JUnit, JaCoCo reporting, Checkstyle and SpotBugs. Checkstyle currently
reports Google's style findings at warning severity; SpotBugs errors fail the
build. Python tests cover deployment promotion and rollback guards. Reports and
deployed JARs are stored under
`gs://intense-idea-281222-wthrbddy-builds/builds/BUILD_ID/` for 90 days.

PR builds use `wthrbddy-ci@intense-idea-281222.iam.gserviceaccount.com`, which
can write logs and create build artifacts but cannot deploy. External PR authors
need a maintainer's `/gcbrun` comment. Never switch the PR trigger to the
deployment service account. Deployment builds use the separate `wthrbddy-deploy`
account, without a downloaded service-account key.

Infrastructure definitions are in `infrastructure/`. Administrators can rerun
`bash infrastructure/setup.sh` to configure service accounts, scoped storage
access and the 90-day artifact lifecycle. It does not change production traffic.
The trigger YAML files document the live trigger configuration.

## Deployment behavior

The verified executable JAR is staged with `app.yaml` in `target/appengine/`.
Each deployment creates a unique version named `g-COMMIT_PREFIX-BUILD_PREFIX`
using `--no-promote --no-stop-previous-version`. The smoke test uploads a reading
for reserved station ID `2147483647` to that version's URL and verifies the HTML
contains its readings. It also checks that the dashboard redirects to sign-in
and its JSON API returns HTTP 401 without authentication. Do not assign this ID
to a real device.

Only a successful smoke test allows promotion. Immediately before promotion,
the script checks that the built commit is still `main` and that traffic hasn't
changed since deployment began. A newer commit skips promotion; a concurrent
operator traffic change fails it for review. Avoid running manual promotions
concurrently with the publish trigger. Previous App Engine versions are kept.

Rollback metadata is written before promotion to
`gs://intense-idea-281222-wthrbddy-builds/deployments/BUILD_ID.json` and includes
the exact previous traffic allocations and rollback command. The same record
is included with the successful build artifacts. Build logs also show the
previous allocations. Failed verification or smoke tests leave traffic alone.

## Preview a revision without changing production

From a clean checkout of the revision to test:

```sh
gcloud builds submit . --config=cloudbuild.yaml \
  --project=intense-idea-281222 \
  --service-account=projects/intense-idea-281222/serviceAccounts/wthrbddy-deploy@intense-idea-281222.iam.gserviceaccount.com \
  --gcs-source-staging-dir=gs://intense-idea-281222-wthrbddy-builds/sources \
  --substitutions="COMMIT_SHA=$(git rev-parse HEAD),_PROMOTE=false"
```

The build prints the tested version URL. The `_PROMOTE=false` override applies
only to this build. Normal pushes to `main` promote after verification.

## Roll back or diagnose a failure

Open Cloud Build History, select the failed build and inspect its failing step.
Build logs contain test failures, static analysis errors and smoke-test retries.
To restore the previous version, read the deployment record and run its
`rollback_command`. For a known version:

```sh
gcloud app versions list --project=intense-idea-281222
gcloud app services set-traffic default --splits=PREVIOUS_VERSION=1 \
  --project=intense-idea-281222
```

Do not redeploy an old version ID. A fresh build creates a new ID, preserving
the previous version for rollback. Old App Engine versions require occasional
manual cleanup; retain the current and rollback versions.

Measurements, recent history, and admin sessions live in instance memory.
`app.yaml` limits the service to one instance. Deploys/restarts reset these;
real readings return when the stations upload again. Rollback restores code and
traffic, not measurements.

## Dashboard login provisioning

Before deployment, enable Secret Manager and create `wthrbddy-admin-login` with
JSON fields `username` and `password_hash` (BCrypt, cost 10–14). Grant
`roles/secretmanager.secretAccessor` on that secret to
`wthrbddy-deploy@intense-idea-281222.iam.gserviceaccount.com`. No plaintext password
or service-account key is needed in the repository or Cloud Build substitutions.
The deploy script fails before deployment if it cannot load valid login settings.
It appends the username/hash and secure-cookie setting to the staged `app.yaml`.

Use `tools/set_admin_password.py` to rotate the password hash, then redeploy.
The generated staging YAML contains the hash and must stay under ignored `target/`.
Existing versions keep their prior settings. PR CI never reads the production
secret. Tests exercise successful/failed login, CSRF, logout, role checks,
unauthenticated API denial, station compatibility, and bounded history.
