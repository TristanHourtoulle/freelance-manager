#!/usr/bin/env bash
# Shared helpers for the Paradev workspace scripts (setup-env.sh, run.sh,
# teardown.sh). Sourced, never executed. Written for the bash 3.2 of macOS.

# Each workspace reserves one dev-server port in this range. The range avoids
# the ports already taken on the usual dev machine (3000-3047, 3910, 3930).
PORT_MIN=3100
PORT_MAX=3199

# One line per workspace: "<port><TAB><workspace path>". Lives outside the
# repository because every workspace of the machine has to see the same file.
ALLOC_FILE="$HOME/.paradev/port-allocations/freelance-manager.tsv"

WORKSPACE_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)
ENV_FILE="$WORKSPACE_DIR/.env.local"

log() {
  printf '[paradev] %s\n' "$*"
}

die() {
  printf '[paradev] ERROR: %s\n' "$*" >&2
  exit 1
}

# The main checkout: given by Paradev, otherwise derived from the git metadata
# that all worktrees share.
resolve_root_dir() {
  local root="${SUPERSET_ROOT_PATH:-${PARADEV_ROOT_PATH:-}}"
  if [ -z "$root" ]; then
    root=$(dirname "$(git -C "$WORKSPACE_DIR" rev-parse --path-format=absolute --git-common-dir)")
  fi
  (cd "$root" && pwd -P)
}

ROOT_DIR=$(resolve_root_dir)

is_main_checkout() {
  [ "$WORKSPACE_DIR" = "$ROOT_DIR" ]
}

# env_get KEY: last value of KEY in .env.local, without its quotes.
env_get() {
  [ -f "$ENV_FILE" ] || return 0
  sed -nE "s/^[[:space:]]*(export[[:space:]]+)?$1=//p" "$ENV_FILE" |
    tail -n 1 |
    sed -E "s/^\"(.*)\"$/\1/; s/^'(.*)'$/\1/"
}

# env_set KEY VALUE: replaces KEY in .env.local, or appends it.
env_set() {
  local key="$1" value="$2" tmp
  tmp=$(mktemp "$ENV_FILE.XXXXXX")
  awk -v key="$key" -v value="$value" '
    $0 ~ "^[[:space:]]*(export[[:space:]]+)?" key "=" {
      if (!done) { print key "=\"" value "\""; done = 1 }
      next
    }
    { print }
    END { if (!done) print key "=\"" value "\"" }
  ' "$ENV_FILE" >"$tmp"
  mv "$tmp" "$ENV_FILE"
}

port_is_listening() {
  if command -v lsof >/dev/null 2>&1 &&
    lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1; then
    return 0
  fi
  (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null
}

pid_cwd() {
  if [ -e "/proc/$1/cwd" ]; then
    readlink "/proc/$1/cwd"
  else
    lsof -a -p "$1" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p' | head -n 1
  fi
}

# Listeners on the port whose working directory is inside this workspace.
# Anything else on the port belongs to other work and is never returned.
own_listener_pids() {
  local pid cwd
  command -v lsof >/dev/null 2>&1 || return 0
  for pid in $(lsof -nP -t -iTCP:"$1" -sTCP:LISTEN 2>/dev/null | sort -u); do
    cwd=$(pid_cwd "$pid")
    case "$cwd/" in
      "$WORKSPACE_DIR"/*) echo "$pid" ;;
    esac
  done
}

# Runs a command while holding the allocation lock. mkdir is atomic, so two
# workspaces created at the same time cannot pick the same port.
with_alloc_lock() {
  local lock="$ALLOC_FILE.lock" tries=0 status=0
  mkdir -p "$(dirname "$ALLOC_FILE")"
  until mkdir "$lock" 2>/dev/null; do
    tries=$((tries + 1))
    if [ "$tries" -ge 50 ]; then
      rmdir "$lock" 2>/dev/null || true
      tries=0
    fi
    sleep 0.1
  done
  "$@" || status=$?
  rmdir "$lock" 2>/dev/null || true
  return "$status"
}

allocated_port() {
  [ -f "$ALLOC_FILE" ] || return 0
  awk -F'\t' -v path="$WORKSPACE_DIR" '$2 == path { print $1; exit }' "$ALLOC_FILE"
}

_forget_workspace() {
  local tmp
  [ -f "$ALLOC_FILE" ] || return 0
  tmp=$(mktemp "$ALLOC_FILE.XXXXXX")
  awk -F'\t' -v path="$WORKSPACE_DIR" '$2 != path' "$ALLOC_FILE" >"$tmp"
  mv "$tmp" "$ALLOC_FILE"
}

_allocate_port() {
  local tmp port path existing
  touch "$ALLOC_FILE"

  tmp=$(mktemp "$ALLOC_FILE.XXXXXX")
  while IFS=$'\t' read -r port path; do
    if [ -n "$port" ] && [ -d "$path" ]; then
      printf '%s\t%s\n' "$port" "$path"
    fi
  done <"$ALLOC_FILE" >"$tmp"
  mv "$tmp" "$ALLOC_FILE"

  existing=$(allocated_port)
  if [ -n "$existing" ]; then
    echo "$existing"
    return 0
  fi

  port=$PORT_MIN
  while [ "$port" -le "$PORT_MAX" ]; do
    if ! grep -q "^$port"$'\t' "$ALLOC_FILE" && ! port_is_listening "$port"; then
      printf '%s\t%s\n' "$port" "$WORKSPACE_DIR" >>"$ALLOC_FILE"
      echo "$port"
      return 0
    fi
    port=$((port + 1))
  done
  return 1
}

_reallocate_port() {
  _forget_workspace
  _allocate_port
}

# Prints the port reserved for this workspace, reserving one first if needed.
# Reservations of workspaces whose folder is gone are dropped on the way.
allocate_port() {
  with_alloc_lock _allocate_port
}

# Gives up the current reservation and prints a new one.
reallocate_port() {
  with_alloc_lock _reallocate_port
}

release_port() {
  with_alloc_lock _forget_workspace
}

# Records the dev-server URL where the app and its tooling read it. The API
# compares the Origin header to NEXT_PUBLIC_APP_URL by strict equality, so a
# server on another port than the one written here rejects every mutation.
write_app_url() {
  [ -f "$ENV_FILE" ] || return 0
  env_set NEXT_PUBLIC_APP_URL "http://localhost:$1"
  env_set BETTER_AUTH_URL "http://localhost:$1"
}
