#!/bin/bash
set -euo pipefail
umask 077
export HOME=/root DEBIAN_FRONTEND=noninteractive
if ! docker compose version >/dev/null 2>&1; then
  apt-get update
  apt-get install -y ca-certificates curl python3
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/debian $(. /etc/os-release && echo "$VERSION_CODENAME") stable" > /etc/apt/sources.list.d/docker.list
  chmod a+r /etc/apt/sources.list.d/docker.list
  apt-get update
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
fi
meta() { curl -fsS -H 'Metadata-Flavor: Google' "http://metadata.google.internal/computeMetadata/v1/$1"; }
install -d -m 755 /opt/ontomeet
install -d /etc/ontomeet /var/lib/ontomeet/caddy
meta instance/attributes/compose > /opt/ontomeet/compose.yaml
meta instance/attributes/caddyfile > /opt/ontomeet/Caddyfile
image=$(meta instance/attributes/app-image)
project=$(meta project/project-id)
token=$(meta instance/service-accounts/default/token | python3 -c 'import json,sys; print(json.load(sys.stdin)["access_token"])')
curl -fsS -H "Authorization: Bearer $token" "https://secretmanager.googleapis.com/v1/projects/$project/secrets/ontomeet-env/versions/latest:access" \
  | python3 -c 'import base64,json,sys; sys.stdout.buffer.write(base64.b64decode(json.load(sys.stdin)["payload"]["data"]))' > /etc/ontomeet/app.env
echo "$token" | docker login -u oauth2accesstoken --password-stdin "https://${image%%/*}"
cd /opt/ontomeet
APP_IMAGE=$image docker compose --env-file /etc/ontomeet/app.env up -d --pull always
