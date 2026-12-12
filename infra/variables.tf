variable "project_id" {
  type        = string
  description = "GCP project id."
}

variable "region" {
  type        = string
  description = "Region for Cloud Run and Artifact Registry."
  default     = "asia-south1"
}

variable "image" {
  type        = string
  description = "Container image for the Cloud Run service. Placeholder until the first real build."
  default     = "us-docker.pkg.dev/cloudrun/container/hello"
}

variable "vertex_location" {
  type        = string
  description = "Vertex AI location passed to the app as VERTEX_LOCATION."
  default     = "global"
}

variable "vertex_model" {
  type        = string
  description = "Gemini model id passed to the app as VERTEX_MODEL."
  default     = "gemini-3.5-flash-lite"
}
