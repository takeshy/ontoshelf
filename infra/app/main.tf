terraform {
  required_version = ">= 1.7"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = ">= 6.0, < 8.0"
    }
  }
}
variable "project_id" { type = string }
variable "region" {
  type    = string
  default = "asia-northeast1"
}
variable "app_image" {
  type        = string
  description = "Image in this project's Artifact Registry, with its tag."
}
variable "recording_days" {
  type        = number
  default     = 30
  description = "Days until a recording is deleted. The minutes stay."
}
locals { name = "ontomeet" }
provider "google" {
  project = var.project_id
  region  = var.region
  zone    = "${var.region}-b"
}

resource "google_project_service" "used" {
  for_each           = toset(["compute.googleapis.com", "firestore.googleapis.com", "storage.googleapis.com", "secretmanager.googleapis.com", "artifactregistry.googleapis.com"])
  service            = each.value
  disable_on_destroy = false
}
resource "google_service_account" "app" {
  account_id   = local.name
  display_name = "Ontomeet server"
}
# The home meeting server saves recordings as this account. It can add files and read none.
resource "google_service_account" "recorder" {
  account_id   = "${local.name}-recorder"
  display_name = "Ontomeet recorder"
}

resource "google_firestore_database" "app" {
  name                    = local.name
  location_id             = var.region
  type                    = "FIRESTORE_NATIVE"
  delete_protection_state = "DELETE_PROTECTION_ENABLED"
  depends_on              = [google_project_service.used]
}
# The one search: sessions with a key, by start time.
resource "google_firestore_index" "search" {
  database   = google_firestore_database.app.name
  collection = "om_event"
  fields {
    field_path   = "search_keys"
    array_config = "CONTAINS"
  }
  fields {
    field_path = "starts_ms"
    order      = "ASCENDING"
  }
}
resource "google_project_iam_member" "database" {
  project = var.project_id
  role    = "roles/datastore.user"
  member  = "serviceAccount:${google_service_account.app.email}"
  condition {
    title      = "ontomeet_database_only"
    expression = "resource.name == 'projects/${var.project_id}/databases/${local.name}'"
  }
}

resource "google_storage_bucket" "recordings" {
  name                        = "${var.project_id}-${local.name}-recordings"
  location                    = var.region
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  depends_on                  = [google_project_service.used]
  # Without this, Cloud Storage would keep a deleted recording for another week.
  soft_delete_policy { retention_duration_seconds = 0 }
  lifecycle_rule {
    condition { age = var.recording_days }
    action { type = "Delete" }
  }
}
resource "google_storage_bucket_iam_member" "read" {
  bucket = google_storage_bucket.recordings.name
  role   = "roles/storage.objectViewer"
  member = "serviceAccount:${google_service_account.app.email}"
}
resource "google_storage_bucket_iam_member" "write" {
  bucket = google_storage_bucket.recordings.name
  role   = "roles/storage.objectCreator"
  member = "serviceAccount:${google_service_account.recorder.email}"
}

resource "google_artifact_registry_repository" "app" {
  location      = var.region
  repository_id = local.name
  format        = "DOCKER"
  depends_on    = [google_project_service.used]
}
resource "google_artifact_registry_repository_iam_member" "pull" {
  location   = google_artifact_registry_repository.app.location
  repository = google_artifact_registry_repository.app.name
  role       = "roles/artifactregistry.reader"
  member     = "serviceAccount:${google_service_account.app.email}"
}
# Holds app.env as one text. Its value is added by hand, so it never enters the Terraform state.
resource "google_secret_manager_secret" "env" {
  secret_id = "${local.name}-env"
  replication {
    auto {}
  }
  depends_on = [google_project_service.used]
}
resource "google_secret_manager_secret_iam_member" "env" {
  secret_id = google_secret_manager_secret.env.id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.app.email}"
}

resource "google_compute_address" "app" {
  name       = local.name
  depends_on = [google_project_service.used]
}
resource "google_compute_network" "app" {
  name                    = local.name
  auto_create_subnetworks = false
  depends_on              = [google_project_service.used]
}
resource "google_compute_subnetwork" "app" {
  name          = local.name
  network       = google_compute_network.app.id
  ip_cidr_range = "10.20.0.0/24"
}
resource "google_compute_firewall" "web" {
  name          = "${local.name}-web"
  network       = google_compute_network.app.name
  source_ranges = ["0.0.0.0/0"]
  allow {
    protocol = "tcp"
    ports    = ["80", "443"]
  }
}
resource "google_compute_firewall" "iap" {
  name          = "${local.name}-iap"
  network       = google_compute_network.app.name
  source_ranges = ["35.235.240.0/20"]
  allow {
    protocol = "tcp"
    ports    = ["22"]
  }
}
resource "google_compute_instance" "app" {
  name                      = local.name
  machine_type              = "e2-small"
  allow_stopping_for_update = true
  boot_disk {
    initialize_params {
      image = "debian-cloud/debian-12"
      size  = 20
    }
  }
  network_interface {
    subnetwork = google_compute_subnetwork.app.id
    access_config { nat_ip = google_compute_address.app.address }
  }
  service_account {
    email  = google_service_account.app.email
    scopes = ["cloud-platform"]
  }
  metadata = {
    enable-oslogin = "TRUE"
    app-image      = var.app_image
    compose        = file("${path.module}/compose.yaml")
    caddyfile      = file("${path.module}/Caddyfile")
  }
  # Runs at every start, so a new image or setting is taken with a restart of the VM.
  metadata_startup_script = file("${path.module}/startup.sh")
  depends_on              = [google_secret_manager_secret_iam_member.env, google_artifact_registry_repository_iam_member.pull]
}

output "ip_address" { value = google_compute_address.app.address }
output "recording_bucket" { value = google_storage_bucket.recordings.name }
output "recorder_account" { value = google_service_account.recorder.email }
