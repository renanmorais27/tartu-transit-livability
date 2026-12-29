#!/usr/bin/env bash
#
# One-time OSRM setup: download the Estonia OSM extract and preprocess it
# with the walking (foot) profile for the MLD algorithm.
#
# Artifacts are written to .cache/osrm/ (git-ignored).
# After this completes, start the router with: npm run osrm:run
#
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DATA_DIR="${OSRM_DATA_DIR:-$ROOT/.cache/osrm}"
IMAGE="${OSRM_IMAGE:-ghcr.io/project-osrm/osrm-backend:latest}"
PBF_URL="${OSRM_PBF_URL:-https://download.geofabrik.de/europe/estonia-latest.osm.pbf}"
PBF="$DATA_DIR/estonia-latest.osm.pbf"
BASE="$DATA_DIR/estonia-latest.osrm"

mkdir -p "$DATA_DIR"

if [[ ! -f "$PBF" ]]; then
  echo "↓ Downloading $PBF_URL"
  curl -fL --retry 3 -o "$PBF.part" "$PBF_URL"
  mv "$PBF.part" "$PBF"
else
  echo "↺ Using cached extract: $PBF"
fi

echo "↓ Pulling OSRM image: $IMAGE"
docker pull "$IMAGE"

echo "▶ osrm-extract (foot profile)…"
docker run --rm -v "$DATA_DIR:/data" "$IMAGE" \
  osrm-extract -p /opt/foot.lua /data/estonia-latest.osm.pbf

echo "▶ osrm-partition…"
docker run --rm -v "$DATA_DIR:/data" "$IMAGE" \
  osrm-partition /data/estonia-latest.osrm

echo "▶ osrm-customize…"
docker run --rm -v "$DATA_DIR:/data" "$IMAGE" \
  osrm-customize /data/estonia-latest.osrm

echo "✓ OSRM data ready in $DATA_DIR"
echo "  Start the router with: npm run osrm:run"
