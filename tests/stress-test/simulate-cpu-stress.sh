#!/usr/bin/env bash
# Safe CPU Stress Test for Linux/WSL2 (Runs for 60 seconds then stops)
set -euo pipefail

DURATION="${1:-60}"
CORES="$(nproc || echo 2)"

echo "Simulating CPU load on ${CORES} cores for ${DURATION}s..."
if command -v stress-ng >/dev/null 2>&1; then
  stress-ng --cpu "${CORES}" --timeout "${DURATION}s"
else
  PIDS=()
  for _ in $(seq 1 "${CORES}"); do
    ( while :; do :; done ) &
    PIDS+=($!)
  done
  sleep "${DURATION}"
  for pid in "${PIDS[@]}"; do
    kill "${pid}" 2>/dev/null || true
  done
fi
echo "Stress test completed."
