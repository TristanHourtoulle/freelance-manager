#!/usr/bin/env bash
# Paradev setup, first step: copies the untracked files of the main checkout
# into this workspace and reserves its dev-server port. Safe to run again: a
# file already present is kept and the reserved port is reused.
set -euo pipefail

# shellcheck source=.paradev/lib.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
cd "$WORKSPACE_DIR"

if is_main_checkout; then
  log "Main checkout: it keeps its own .env.local and its own port."
  exit 0
fi

# Gitignored files a fresh worktree does not have.
UNTRACKED_FILES=(.env.local .env .claude/settings.local.json)

for file in "${UNTRACKED_FILES[@]}"; do
  if [ -e "$file" ]; then
    log "kept    $file"
  elif [ -f "$ROOT_DIR/$file" ]; then
    mkdir -p "$(dirname "$file")"
    cp -p "$ROOT_DIR/$file" "$file"
    log "copied  $file"
  fi
done

if [ ! -f "$ENV_FILE" ]; then
  die "No .env.local in $ROOT_DIR. Create it there from .env.example, then run ./.paradev/setup-env.sh again."
fi

port=$(allocate_port) || die "No free port between $PORT_MIN and $PORT_MAX. See $ALLOC_FILE."
write_app_url "$port"

log "Dev server port: $port (http://localhost:$port)"
