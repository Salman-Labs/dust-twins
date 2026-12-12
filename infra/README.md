# Dust Twins infra

Terraform for the Dust Twins app on Google Cloud (project `gdp-event-cwgd6l`, `asia-south1`).

Creates:
- API enablement: run, artifactregistry, cloudbuild, aiplatform, logging
- Artifact Registry Docker repo `dust-twins`
- Service accounts `dust-twins-run` (roles/aiplatform.user only) and `dust-twins-build` (logs, repo push, storage read)
- Cloud Run service `dust-twins` (port 8080, 0-3 instances, public), using the Vertex AI runtime SA, no API key

State lives in GCS bucket `gdp-event-cwgd6l-tfstate` (prefix `dust-twins`).

Auth: log in with `gcloud auth login` as an account that can manage the project, then (token lasts 1 hour; run this in every new shell):

    export GOOGLE_OAUTH_ACCESS_TOKEN=$(gcloud auth print-access-token)

Use:

    terraform init
    terraform plan -out=tfplan
    terraform apply tfplan
    terraform apply -var image=asia-south1-docker.pkg.dev/gdp-event-cwgd6l/dust-twins/web:<tag>   # deploy a real image

Destroy everything (APIs stay enabled; the state bucket is not managed here):

    terraform destroy
