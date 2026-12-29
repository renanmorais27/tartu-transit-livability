#!/usr/bin/env bash
#
# One-time OSRM setup for cycling: reuse (or download) the Estonia OSM extract
# and preprocess it with the bicycle profile for the MLD algorithm.
#
# The graph is kept separate from the foot graph because OSRM graphs are
# profile-specific. Artifacts are written to .cache/osrm-bike/ (git-ignored).
# After this completes, start the router with: npm run osrm:bike-run
#
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DATA_DIR="${OSRM_BIKE_DATA_DIR:-$ROOT/.cache/osrm-bike}"
SHARED_PBF="${OSRM_PBF_PATH:-$ROOT/.cache/osrm/estonia-latest.osm.pbf}"
IMAGE="${OSRM_IMAGE:-ghcr.io/project-osrm/osrm-backend:latest}"
PBF_URL="${OSRM_PBF_URL:-https://download.geofabrik.de/europe/estonia-latest.osm.pbf}"
PBF="$DATA_DIR/estonia-latest.osm.pbf"

mkdir -p "$DATA_DIR"

if [[ ! -f "$PBF" ]]; then
  if [[ -f "$SHARED_PBF" ]]; then
    echo "↺ Reusing cached OSM extract: $SHARED_PBF"
    cp "$SHARED_PBF" "$PBF"
  else
    echo "↓ Downloading $PBF_URL"
    curl -fL --retry 3 -o "$PBF.part" "$PBF_URL"
    mv "$PBF.part" "$PBF"
  fi
else
  echo "↺ Using cached extract: $PBF"
fi

echo "↓ Pulling OSRM image: $IMAGE"
docker pull "$IMAGE"

echo "▶ osrm-extract (bicycle profile)…"
docker run --rm -v "$DATA_DIR:/data" "$IMAGE" \
  osrm-extract -p /opt/bicycle.lua /data/estonia-latest.osm.pbf

echo "▶ osrm-partition…"
docker run --rm -v "$DATA_DIR:/data" "$IMAGE" \
  osrm-partition /data/estonia-latest.osrm

echo "▶ osrm-customize…"
docker run --rm -v "$DATA_DIR:/data" "$IMAGE" \
  osrm-customize /data/estonia-latest.osrm

echo "✓ OSRM bicycle data ready in $DATA_DIR"
echo "  Start the router with: npm run osrm:bike-run"
