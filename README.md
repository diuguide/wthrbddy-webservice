# WeatherBuddy Webservice

See [the pipeline guide](docs/pipeline.md) for automatic checks, Google Cloud
deployment, previews and rollback.

## Tests

- Run all tests:

```bash
mvn test
```

- Run a specific test class:

```bash
mvn -Dtest=com.home.weatherbuddy.controller.OutboundControllerTest test
```

## Code coverage (JaCoCo)

Coverage is generated automatically on `mvn verify`.

- Generate coverage and build:

```bash
mvn verify
```

- Open the HTML report:

`target/site/jacoco/index.html`

If you need to regenerate without running verify, you can also run:

```bash
mvn jacoco:report
```

## UI and local development

Run `mvn spring-boot:run`, then visit `http://localhost:8080/station/1`.
The Thymeleaf page uses `src/main/resources/static/css/weather.css` and
`src/main/resources/static/js/weather.js`. It checks for readings every 30 seconds
and supports Fahrenheit/Celsius display. Unknown stations show a waiting state.

## Google Cloud deployment

This service runs on **App Engine Standard, Java 17**, in project
`intense-idea-281222` (region `us-east1`, service `default`).
Production: https://intense-idea-281222.ue.r.appspot.com/station/1

Build and stage the executable Spring Boot JAR alongside `app.yaml`:

```bash
mvn clean verify
mkdir -p target/appengine
cp app.yaml target/appengine/app.yaml
cp target/weatherBuddy-0.0.1-SNAPSHOT.jar target/appengine/app.jar
gcloud app deploy target/appengine/app.yaml --project=intense-idea-281222 --no-promote --version=YOUR_VERSION
```

Check `https://YOUR_VERSION-dot-intense-idea-281222.ue.r.appspot.com/station/1`,
then route traffic to the tested version:

```bash
gcloud app services set-traffic default --splits=YOUR_VERSION=1 --project=intense-idea-281222
```

To roll back, run the same command with the previous version ID. List versions
with `gcloud app versions list --project=intense-idea-281222`.
Cloud Build verifies pull requests and deploys pushes to `main`. Deployment
smoke-tests the new version before promoting it. For a manual preview build,
use the command in [the pipeline guide](docs/pipeline.md); it includes the
required commit identifier, deployment account and promotion override.

Station measurements, dashboard history, and login sessions live in instance
memory. The service is limited to one App Engine instance so all requests see
the same readings. Deploying/restarting resets them; readings reappear when the
station sends another update. Durable storage is a separate backend change.

## Private system dashboard

Open **https://intense-idea-281222.ue.r.appspot.com/admin** and sign in with the
admin credentials supplied separately. The root URL also leads to the dashboard.
Public station pages link to it through **All stations**.

The dashboard includes all four stations, actual readings, last received time,
reporting status, temperature/humidity comparison charts, configured sensor and
button wiring, service uptime, and deployed version. It refreshes every ten
seconds. Use the Fahrenheit/Celsius switch, chart measurement and time-window
controls, or click a station in the legend to hide/show it. A station name opens
its existing public reading page.

- **Reporting:** received within 15 seconds.
- **Delayed:** received 15–60 seconds ago.
- **Stale:** no new reading for more than 60 seconds.
- **Waiting:** no reading received since the service started.

Status describes upload freshness, not a direct test of the sensor or Wi-Fi.
Averages include only currently reporting stations. History is bounded to one
hour and 720 samples per station; it resets on restart. The inventory records
known hardware, rather than firmware telemetry. Stations 1–2 use DHT22, 3–4 use
HDC1080, and station 4's button uses GP14 (physical 19 to 18 ground).

Both `/admin` and `/api/admin/overview` require the ADMIN role. Sign-in and logout
use CSRF protection, sessions expire after 30 minutes of inactivity, and production
cookies require HTTPS and are HttpOnly/SameSite=Lax. There is no default password.
The existing `/inbound/...` and `/station/...` endpoints retain their public access
for compatibility with the installed stations. No remote reset or configuration
controls are exposed by this dashboard.

### Admin credentials and rotation

Secret Manager secret `wthrbddy-admin-login` holds JSON with `username` and a
BCrypt `password_hash`. The deployment account has access to this secret only;
PR builds do not need it. Deployment stages the hash in App Engine's environment,
never in tracked source or rollback metadata. The plaintext password is not
stored in Google Cloud or the repository.

To change the login, install Python's `bcrypt` in a local virtual environment and
run `python tools/set_admin_password.py --username admin`. The script prompts for
the password without echoing it and uploads only the hash. Then deploy a fresh
version using the pipeline; existing versions retain the previous hash, so
rolling back code also restores that version's login settings.

For local development, set `WEATHERBUDDY_ADMIN_USERNAME` and
`WEATHERBUDDY_ADMIN_PASSWORD_HASH` in your process environment before starting
Spring Boot. Without a hash, the public pages work but nobody can sign in.
