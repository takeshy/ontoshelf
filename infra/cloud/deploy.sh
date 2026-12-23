#!/bin/bash
# Puts the current commit on Google Cloud, the first time and every time after. Terraform asks before it changes anything.
#   bash infra/cloud/deploy.sh <project id>
# Needs gcloud (signed in), terraform, docker, and app.env next to this file. ACCOUNT=<email> picks one of several gcloud accounts.
set -euo pipefail
cd "$(dirname "$0")"
project=${1:?Give the project id.} region=asia-northeast1 zone=asia-northeast1-b name=ontoshelf
stop() { echo "$*" >&2; exit 1; }
value() { sed -n "s/^$1=//p" app.env | tail -1; }

[ -f app.env ] || stop "app.env is missing. Copy app.env.example and fill it in."
for key in BOARD_ORIGIN GROUPS_ORIGIN GOOGLE_CLOUD_PROJECT GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET ADMIN_EMAILS; do [ -n "$(value $key)" ] || stop "$key is empty in app.env."; done
[ "$(value GOOGLE_CLOUD_PROJECT)" = "$project" ] || stop "GOOGLE_CLOUD_PROJECT in app.env is not $project."
if grep -qE '^[A-Z_]+=.*example\.com' app.env; then stop "app.env still has an example.com address."; fi
[ -z "$(git status --porcelain)" ] || stop "Commit your changes first: the image is named after the commit."

cloud() { gcloud --project "$project" --quiet ${ACCOUNT:+--account "$ACCOUNT"} "$@"; }
GOOGLE_OAUTH_ACCESS_TOKEN=$(cloud auth print-access-token); export GOOGLE_OAUTH_ACCESS_TOKEN
image=$region-docker.pkg.dev/$project/$name/app:$(git rev-parse --short=12 HEAD)
apply() { terraform apply -input=true -var "project_id=$project" -var "region=$region" -var "app_image=$image" "$@"; }

terraform init -input=false >/dev/null
# The image and the settings must be there before the server starts for the first time.
if ! cloud artifacts repositories describe $name --location $region >/dev/null 2>&1 || ! cloud secrets describe $name-env >/dev/null 2>&1; then
  apply -target=google_artifact_registry_repository.app -target=google_secret_manager_secret.env
fi

docker build --platform linux/amd64 -t "$image" ../..
login=$(mktemp -d); trap 'rm -rf "$login"' EXIT
echo "$GOOGLE_OAUTH_ACCESS_TOKEN" | docker --config "$login" login -u oauth2accesstoken --password-stdin "https://$region-docker.pkg.dev" >/dev/null 2>&1
docker --config "$login" push "$image"

if ! cloud secrets versions access latest --secret $name-env 2>/dev/null | cmp -s - app.env; then cloud secrets versions add $name-env --data-file=app.env; fi

before=$(cloud compute instances describe $name --zone $zone --format='value(id)' 2>/dev/null || true)
apply
after=$(cloud compute instances describe $name --zone $zone --format='value(id)')
# The server reads the image name and the settings when it starts.
if [ "$before" = "$after" ]; then cloud compute instances reset $name --zone $zone; fi
echo "Point the hosts of $(value BOARD_ORIGIN) and $(value GROUPS_ORIGIN), and *.<the second one>, to $(terraform output -raw ip_address)."
echo "The start takes a few minutes. Log: gcloud compute instances get-serial-port-output $name --zone $zone --project $project"
