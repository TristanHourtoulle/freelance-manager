#!/usr/bin/env bash
# Paradev teardown: stops the dev server of this workspace if one is still
# running, then frees its port. The shared database is left alone.
set -euo pipefail

# shellcheck source=.paradev/lib.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
cd "$WORKSPACE_DIR"

if is_main_checkout; then
  log "Main checkout: nothing to tear down."
  exit 0
fi

port=$(allocated_port)
if [ -z "$port" ]; then
  log "No port reserved for this workspace: nothing to tear down."
  exit 0
fi

# Only processes started from inside this workspace are stopped: the port
# alone does not prove that a listener is ours.
pids=$(own_listener_pids "$port" | tr '\n' ' ')
if [ -n "$pids" ]; then
  log "Stopping the dev server on port $port (pid $pids)."
  # shellcheck disable=SC2086
  kill $pids 2>/dev/null || true
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    [ -z "$(own_listener_pids "$port")" ] && break
    sleep 0.5
  done
elif port_is_listening "$port"; then
  log "Port $port is used by a program outside this workspace: left running."
fi

release_port
log "Released port $port."
