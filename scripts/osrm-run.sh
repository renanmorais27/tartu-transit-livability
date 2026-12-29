#!/usr/bin/env bash
#
# Start the self-hosted OSRM router on 127.0.0.1:5000.
# Run this in a separate terminal while developing; the Nuxt/Nitro server
# calls it directly (server-side), so no CORS is involved.
#
# Uses host networking so the router listens on the host loopback directly
# (Docker's port forwarding can be unreliable in nested/CI environments).
#
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DATA_DIR="${OSRM_DATA_DIR:-$ROOT/.cache/osrm}"
IMAGE="${OSRM_IMAGE:-ghcr.io/project-osrm/osrm-backend:latest}"
PORT="${OSRM_PORT:-5000}"
BASE="$DATA_DIR/estonia-latest.osrm"
MLD_FILE="$DATA_DIR/estonia-latest.osrm.mldgr"

if [[ ! -f "$MLD_FILE" ]]; then
  echo "✗ OSRM data not found in $DATA_DIR" >&2
  echo "  Run 'npm run osrm:setup' first." >&2
  exit 1
fi

echo "▶ Starting OSRM router on http://127.0.0.1:$PORT (Ctrl+C to stop)…"
exec docker run --rm --network host -v "$DATA_DIR:/data" "$IMAGE" \
  osrm-routed --algorithm mld --max-table-size 500 --ip 127.0.0.1 --port "$PORT" \
  /data/estonia-latest.osrm
