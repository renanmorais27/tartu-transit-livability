#!/bin/sh
#
# Prepare the OSRM walking and bicycle graphs inside Docker.
#
# The script is idempotent: existing graphs are left untouched, so Compose can
# run it on every startup while downloading and preprocessing only what is
# missing.
#
set -eu

PBF_URL="${OSRM_PBF_URL:-https://download.geofabrik.de/europe/estonia-latest.osm.pbf}"
FOOT_DIR="${OSRM_FOOT_DATA_DIR:-/cache/osrm}"
BIKE_DIR="${OSRM_BIKE_DATA_DIR:-/cache/osrm-bike}"

mkdir -p "$FOOT_DIR" "$BIKE_DIR"

download_pbf() {
  target="$1"

  if [ -f "$target" ]; then
    echo "↺ Using cached OSM extract: $target"
    return
  fi

  echo "↓ Downloading $PBF_URL"
  curl -fL --retry 3 --retry-delay 2 --connect-timeout 30 -o "$target.part" "$PBF_URL"
  mv "$target.part" "$target"
}

prepare_graph() {
  profile="$1"
  data_dir="$2"
  label="$3"
  pbf="$data_dir/estonia-latest.osm.pbf"

  if [ -f "$data_dir/estonia-latest.osrm.mldgr" ]; then
    echo "✓ $label graph is already prepared"
    return
  fi

  if [ ! -f "$pbf" ]; then
    if [ -f "$FOOT_DIR/estonia-latest.osm.pbf" ]; then
      echo "↺ Reusing cached OSM extract: $FOOT_DIR/estonia-latest.osm.pbf"
      cp "$FOOT_DIR/estonia-latest.osm.pbf" "$pbf"
    elif [ -f "$BIKE_DIR/estonia-latest.osm.pbf" ]; then
      echo "↺ Reusing cached OSM extract: $BIKE_DIR/estonia-latest.osm.pbf"
      cp "$BIKE_DIR/estonia-latest.osm.pbf" "$pbf"
    else
      download_pbf "$pbf"
    fi
  fi

  echo "▶ Preparing $label graph…"
  osrm-extract -p "/opt/$profile.lua" "$pbf"
  osrm-partition "$data_dir/estonia-latest.osrm"
  osrm-customize "$data_dir/estonia-latest.osrm"
  echo "✓ $label graph is ready"
}

prepare_graph foot "$FOOT_DIR" "OSRM walking"
prepare_graph bicycle "$BIKE_DIR" "OSRM bicycle"

echo "✓ OSRM graphs are ready"
