#!/bin/bash
# Starts the meeting server, and keeps a Mac awake while it runs. Stop it with Ctrl-C.
set -euo pipefail
cd "$(dirname "$0")"
set -a; . ./.env; set +a
mkdir -p recordings keys
# The recorder runs as a user of its own inside its container.
chmod 777 recordings
EGRESS_CONFIG_BODY="api_key: $LIVEKIT_API_KEY
api_secret: $LIVEKIT_API_SECRET
ws_url: ws://host.docker.internal:7880
insecure: true
redis:
  address: redis:6379"
if [ -n "${RECORDING_BUCKET:-}" ]; then
  [ -f keys/recorder.json ] || { echo "RECORDING_BUCKET needs keys/recorder.json (see README.md)."; exit 1; }
  EGRESS_CONFIG_BODY="$EGRESS_CONFIG_BODY
storage:
  gcp:
    bucket: $RECORDING_BUCKET"
fi
export EGRESS_CONFIG_BODY LIVEKIT_KEYS="$LIVEKIT_API_KEY: $LIVEKIT_API_SECRET"
if [ -n "${CERTBOT_DIR:-}" ]; then
  [ -d "$CERTBOT_DIR/live/$LIVEKIT_DOMAIN" ] || { echo "No certificate for $LIVEKIT_DOMAIN in $CERTBOT_DIR (see README.md)."; exit 1; }
  export COMPOSE_FILE=compose.yaml:compose.certbot.yaml
fi
docker compose up -d
awake=(); if command -v caffeinate >/dev/null; then awake=(caffeinate -s); fi
exec ${awake[@]+"${awake[@]}"} livekit-server --config livekit.yaml
