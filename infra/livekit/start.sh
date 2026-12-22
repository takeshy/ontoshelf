#!/bin/bash
# Starts the meeting server and keeps the Mac awake while it runs. Stop it with Ctrl-C.
set -euo pipefail
cd "$(dirname "$0")"
set -a; . ./.env; set +a
docker compose up -d
export LIVEKIT_KEYS="$LIVEKIT_API_KEY: $LIVEKIT_API_SECRET"
exec caffeinate -s livekit-server --config livekit.yaml
