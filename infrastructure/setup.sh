#!/usr/bin/env bash
# Run as the project administrator. No service-account keys are created.
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
PROJECT_ID=intense-idea-281222
BUILD_BUCKET="${PROJECT_ID}-wthrbddy-builds"
CI_ACCOUNT="wthrbddy-ci@${PROJECT_ID}.iam.gserviceaccount.com"
DEPLOY_ACCOUNT="wthrbddy-deploy@${PROJECT_ID}.iam.gserviceaccount.com"
RUNTIME_ACCOUNT="${PROJECT_ID}@appspot.gserviceaccount.com"
PROJECT_NUMBER=$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')

for account_name in wthrbddy-ci wthrbddy-deploy; do
  if ! gcloud iam service-accounts describe "${account_name}@${PROJECT_ID}.iam.gserviceaccount.com" --project="$PROJECT_ID" >/dev/null 2>&1; then
    gcloud iam service-accounts create "$account_name" --project="$PROJECT_ID" --display-name="$account_name pipeline" --quiet
  fi
done
if ! gcloud storage buckets describe "gs://${BUILD_BUCKET}" >/dev/null 2>&1; then
  gcloud storage buckets create "gs://${BUILD_BUCKET}" --location=us-east1 --uniform-bucket-level-access --public-access-prevention --project="$PROJECT_ID"
fi
gcloud storage buckets update "gs://${BUILD_BUCKET}" --lifecycle-file=infrastructure/artifact-lifecycle.json --quiet

for account_email in "$CI_ACCOUNT" "$DEPLOY_ACCOUNT"; do
  gcloud projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:${account_email}" --role=roles/logging.logWriter --condition=None --quiet --format=none
done
gcloud storage buckets add-iam-policy-binding "gs://${BUILD_BUCKET}" --member="serviceAccount:${CI_ACCOUNT}" --role=roles/storage.objectCreator --quiet --format=none
gcloud storage buckets add-iam-policy-binding "gs://${BUILD_BUCKET}" --member="serviceAccount:${CI_ACCOUNT}" --role=roles/storage.objectViewer --quiet --format=none
gcloud storage buckets add-iam-policy-binding "gs://${BUILD_BUCKET}" --member="serviceAccount:${CI_ACCOUNT}" --role=roles/storage.legacyBucketReader --quiet --format=none
gcloud storage buckets add-iam-policy-binding "gs://${BUILD_BUCKET}" --member="serviceAccount:${DEPLOY_ACCOUNT}" --role=roles/storage.objectAdmin --quiet --format=none

for role_name in roles/appengine.deployer roles/appengine.serviceAdmin roles/cloudbuild.builds.editor roles/artifactregistry.writer; do
  gcloud projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:${DEPLOY_ACCOUNT}" --role="$role_name" --condition=None --quiet --format=none
done
# Bucket access is scoped to the two App Engine buckets, not project-wide.
for bucket_name in "${PROJECT_ID}.appspot.com" "staging.${PROJECT_ID}.appspot.com"; do
  gcloud storage buckets add-iam-policy-binding "gs://${bucket_name}" --member="serviceAccount:${DEPLOY_ACCOUNT}" --role=roles/storage.admin --quiet --format=none
done
# App Engine's nested build uses the project's existing default build account.
for target_account in "$RUNTIME_ACCOUNT" "${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"; do
  gcloud iam service-accounts add-iam-policy-binding "$target_account" --project="$PROJECT_ID" --member="serviceAccount:${DEPLOY_ACCOUNT}" --role=roles/iam.serviceAccountUser --quiet --format=none
done

# Import/update triggers separately after the pipeline files are on main:
# gcloud builds triggers import --source=infrastructure/ci-trigger.yaml --region=global --project="$PROJECT_ID"
# gcloud builds triggers import --source=infrastructure/publish-trigger.yaml --region=global --project="$PROJECT_ID"
