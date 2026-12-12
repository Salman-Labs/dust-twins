#!/usr/bin/env bash
# Builds the landing page (site/) and deploys it as its own Cloud Run service.
set -euo pipefail

PROJECT=gdp-event-cwgd6l
REGION=asia-south1
ACCOUNT=${GCLOUD_ACCOUNT:-$(gcloud config get-value account 2>/dev/null)}   # the logged-in gcloud account, or set GCLOUD_ACCOUNT
TAG=$(git rev-parse --short HEAD)-$(date +%H%M%S)
IMAGE=asia-south1-docker.pkg.dev/$PROJECT/dust-twins/site:$TAG

cd "$(dirname "$0")/../site"

gcloud builds submit . --config cloudbuild.yaml --substitutions=_TAG=$TAG \
  --service-account=projects/$PROJECT/serviceAccounts/dust-twins-build@$PROJECT.iam.gserviceaccount.com \
  --region=$REGION --project=$PROJECT --account=$ACCOUNT

gcloud run deploy dust-twins-site --image "$IMAGE" --region=$REGION --project=$PROJECT --account=$ACCOUNT \
  --allow-unauthenticated --port=8080 --cpu=1 --memory=256Mi --min-instances=0 --max-instances=3 \
  --service-account=dust-twins-run@$PROJECT.iam.gserviceaccount.com

echo "Site URL: $(gcloud run services describe dust-twins-site --region=$REGION --project=$PROJECT --account=$ACCOUNT --format='value(status.url)')"
