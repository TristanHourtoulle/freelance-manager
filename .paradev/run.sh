#!/usr/bin/env bash
# Paradev run command: starts the Next.js dev server of this workspace on the
# port reserved for it, so that several workspaces can run side by side.
set -euo pipefail

# shellcheck source=.paradev/lib.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
cd "$WORKSPACE_DIR"

# A worktree opened as a workspace without going through setup.
if ! is_main_checkout && { [ ! -f "$ENV_FILE" ] || [ -z "$(allocated_port)" ]; }; then
  ./.paradev/setup-env.sh
fi
if [ ! -d node_modules ]; then
  log "No node_modules yet: installing once."
  pnpm install --frozen-lockfile
fi
if [ ! -d src/generated ]; then
  pnpm exec prisma generate
fi

if is_main_checkout; then
  port=$(env_get NEXT_PUBLIC_APP_URL | sed -nE 's#^https?://[^/:]+:([0-9]+).*#\1#p')
  port=${port:-3000}
else
  port=$(allocate_port) || die "No free port between $PORT_MIN and $PORT_MAX. See $ALLOC_FILE."

  if port_is_listening "$port"; then
    own=$(own_listener_pids "$port" | tr '\n' ' ')
    if [ -n "$own" ]; then
      die "This workspace already serves http://localhost:$port (pid $own). Stop that server first."
    fi
    taken=$port
    port=$(reallocate_port) || die "No free port between $PORT_MIN and $PORT_MAX. See $ALLOC_FILE."
    log "Port $taken is used by another program: this workspace moves to $port."
  fi
  write_app_url "$port"
fi

# The server starts without its database, but every page behind the login fails.
database=$(env_get DATABASE_URL | sed -nE 's#^[a-z]+://([^@/]*@)?([^/:?]+)(:([0-9]+))?.*#\2 \4#p')
database_host=${database%% *}
database_port=${database##* }
case "$database_host" in
  localhost | 127.0.0.1)
    if ! port_is_listening "${database_port:-5432}"; then
      log "WARNING: nothing listens on $database_host:${database_port:-5432} (DATABASE_URL)."
      log "The database is shared by all workspaces. Start it once with:"
      log "  docker compose -p freelance-manager up -d --wait postgres"
    fi
    ;;
esac

export PORT="$port"
export NEXT_PUBLIC_APP_URL="http://localhost:$port"
export BETTER_AUTH_URL="http://localhost:$port"

log "Dev server  http://localhost:$port"
exec pnpm exec next dev --port "$port"
