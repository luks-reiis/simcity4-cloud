#!/usr/bin/env bash
# Desliga a VM após IDLE_LIMIT_MIN minutos sem conexão no stream e sem o jogo rodando.
# Executado a cada 5 min pelo timer systemd (ver vm-bootstrap.sh).
set -euo pipefail

STREAM_PORT="${STREAM_PORT:-3001}"
IDLE_LIMIT_MIN="${IDLE_LIMIT_MIN:-15}"
CHECK_INTERVAL_MIN="${CHECK_INTERVAL_MIN:-5}"
COUNTER_FILE="${COUNTER_FILE:-/tmp/idle_minutes}"
DRY_RUN="${DRY_RUN:-0}"

has_connection() {
  [[ "$(ss -Htn state established "( sport = :${STREAM_PORT} )" | wc -l)" -gt 0 ]]
}

game_running() {
  pgrep -f "SimCity 4" >/dev/null
}

if has_connection || game_running; then
  echo 0 > "$COUNTER_FILE"
  exit 0
fi

idle=$(( $(cat "$COUNTER_FILE" 2>/dev/null || echo 0) + CHECK_INTERVAL_MIN ))
echo "$idle" > "$COUNTER_FILE"
echo "ociosidade: ${idle}/${IDLE_LIMIT_MIN} min"

if (( idle >= IDLE_LIMIT_MIN )); then
  if [[ "$DRY_RUN" == "1" ]]; then
    echo "[DRY_RUN] shutdown -h now"
  else
    /sbin/shutdown -h now
  fi
fi
