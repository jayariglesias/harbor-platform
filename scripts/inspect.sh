#!/usr/bin/env bash
set +e

if [ -s "$HOME/.nvm/nvm.sh" ]; then
  # Login shells load nvm from bashrc. Harbor inspection is non-interactive.
  . "$HOME/.nvm/nvm.sh" >/dev/null 2>&1
fi

kv() {
  printf '%s=%s\n' "$1" "$2"
}

kv HOST "$(hostname 2>/dev/null)"
kv USER "$(whoami 2>/dev/null)"
kv HOME "$HOME"
if [ -f /etc/os-release ]; then
  . /etc/os-release
  kv OS "${PRETTY_NAME:-unknown}"
else
  kv OS "unknown"
fi

kv GIT_PATH "$(command -v git 2>/dev/null)"
kv GIT_VERSION "$(git --version 2>/dev/null)"
kv GIT_NAME "$(git config --global user.name 2>/dev/null)"
kv GIT_EMAIL "$(git config --global user.email 2>/dev/null)"
kv GIT_CREDENTIAL "$(git config --global credential.helper 2>/dev/null)"

kv NODE_PATH "$(command -v node 2>/dev/null)"
kv NODE_VERSION "$(node -v 2>/dev/null)"
kv NPM_PATH "$(command -v npm 2>/dev/null)"
kv NPM_VERSION "$(npm -v 2>/dev/null)"
kv PNPM_PATH "$(command -v pnpm 2>/dev/null)"
kv PNPM_VERSION "$(pnpm -v 2>/dev/null)"
kv NVM_VERSION "$(nvm --version 2>/dev/null)"

kv FIREBASE_PATH "$(command -v firebase 2>/dev/null)"
kv FIREBASE_VERSION "$(firebase --version 2>/dev/null)"
FIREBASE_LOGIN="$(timeout 8 firebase login:list 2>/dev/null | tr '\n' ' ' | sed 's/[[:space:]]\+/ /g')"
kv FIREBASE_LOGIN "$FIREBASE_LOGIN"

kv WRANGLER_PATH "$(command -v wrangler 2>/dev/null)"
kv WRANGLER_VERSION "$(wrangler --version 2>/dev/null)"
WRANGLER_LOGIN="$(timeout 8 wrangler whoami 2>/dev/null | tr '\n' ' ' | sed 's/[[:space:]]\+/ /g')"
kv WRANGLER_LOGIN "$WRANGLER_LOGIN"

kv PSQL_PATH "$(command -v psql 2>/dev/null)"
kv PSQL_VERSION "$(psql --version 2>/dev/null)"
PG_PORT="$(psql -d postgres -tAc 'SHOW port' 2>/dev/null)"
if [ -z "$PG_PORT" ]; then
  PG_PORT="$(awk '/^[[:space:]]*port[[:space:]]*=/{print $3}' /etc/postgresql/*/main/postgresql.conf 2>/dev/null | tail -n 1)"
fi
kv PG_PORT "$PG_PORT"
if [ -n "$PG_PORT" ]; then
  kv PG_READY "$(pg_isready -p "$PG_PORT" 2>/dev/null)"
else
  kv PG_READY "$(pg_isready 2>/dev/null)"
fi

kv DISK "$(df -h / 2>/dev/null | awk 'NR==2 {print $3 " used / " $2}')"
kv UPTIME "$(uptime -p 2>/dev/null)"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [ -f "$SCRIPT_DIR/facts.sh" ]; then
  . "$SCRIPT_DIR/facts.sh"
fi
