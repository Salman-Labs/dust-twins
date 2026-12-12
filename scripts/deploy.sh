#!/usr/bin/env bash
set -euo pipefail

PROJECT=gdp-event-cwgd6l
REGION=asia-south1
ACCOUNT=${GCLOUD_ACCOUNT:-$(gcloud config get-value account 2>/dev/null)}   # the logged-in gcloud account, or set GCLOUD_ACCOUNT
TAG=$(git rev-parse --short HEAD)-$(date +%H%M%S)
IMAGE=asia-south1-docker.pkg.dev/$PROJECT/dust-twins/web:$TAG

cd "$(dirname "$0")/.."

gcloud builds submit . --config cloudbuild.yaml --substitutions=_TAG=$TAG \
  --service-account=projects/$PROJECT/serviceAccounts/dust-twins-build@$PROJECT.iam.gserviceaccount.com \
  --region=$REGION --project=$PROJECT --account=$ACCOUNT

export GOOGLE_OAUTH_ACCESS_TOKEN=$(gcloud auth print-access-token --account=$ACCOUNT)
terraform -chdir=infra apply -auto-approve -var image=$IMAGE

echo "Service URL: $(terraform -chdir=infra output -raw service_url)"
