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

Station measurements currently live in instance memory. Deploying/restarting
resets them; readings reappear when the station sends another update. Multiple
instances do not share measurements. Durable storage is a separate backend change.
