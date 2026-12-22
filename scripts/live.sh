#!/usr/bin/env bash
set +e

printf 'HOST=%s\n' "$(hostname 2>/dev/null)"
printf 'UPTIME=%s\n' "$(uptime -p 2>/dev/null)"

PG_PORT="$(psql -d postgres -tAc 'SHOW port' 2>/dev/null)"
if [ -z "$PG_PORT" ]; then
  PG_PORT="$(awk '/^[[:space:]]*port[[:space:]]*=/{print $3}' /etc/postgresql/*/main/postgresql.conf 2>/dev/null | tail -n 1)"
fi
printf 'PG_PORT=%s\n' "$PG_PORT"
if [ -n "$PG_PORT" ]; then
  printf 'PG=%s\n' "$(pg_isready -p "$PG_PORT" 2>/dev/null)"
else
  printf 'PG=%s\n' "$(pg_isready 2>/dev/null)"
fi

printf '%s\n' '---PORTS---'
ss -tlnpH 2>/dev/null
