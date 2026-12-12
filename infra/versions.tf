terraform {
  required_version = ">= 1.6"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 7.0"
    }
  }

  backend "gcs" {
    bucket = "gdp-event-cwgd6l-tfstate"
    prefix = "dust-twins"
  }
}

provider "google" {
  project = var.project_id
  region  = var.region
}
