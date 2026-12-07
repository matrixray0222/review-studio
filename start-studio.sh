#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PORT="${PORT:-4310}"
URL="http://127.0.0.1:${PORT}"
LOG_FILE="${TMPDIR:-/tmp}/review-studio.log"

is_healthy() {
  node -e "fetch('${URL}/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null
}

if is_healthy; then
  echo "[Review Studio] Already running at ${URL}"
else
  echo "[Review Studio] Starting detached server on ${URL}..."
  nohup node "${SCRIPT_DIR}/server.js" </dev/null >>"${LOG_FILE}" 2>&1 &
  disown 2>/dev/null || true

  for _ in $(seq 1 15); do
    sleep 0.4
    if is_healthy; then
      echo "[Review Studio] Ready at ${URL}"
      break
    fi
  done
fi

if [[ "${NO_OPEN:-0}" != "1" ]]; then
  if command -v open >/dev/null 2>&1; then
    open "${URL}" >/dev/null 2>&1 || true
  elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open "${URL}" >/dev/null 2>&1 || true
  fi
fi
