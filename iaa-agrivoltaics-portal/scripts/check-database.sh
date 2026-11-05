#!/usr/bin/env bash
# Report whether this agent is using cloud DATABASE_URL, local Postgres, or neither.
#
# Usage:
#   bash scripts/check-database.sh           # current effective mode
#   bash scripts/check-database.sh --all     # show CLOUD + LOCAL + UNSET checks
#   bash scripts/check-database.sh --cloud   # cloud URL only (from .env / env)
#   bash scripts/check-database.sh --local   # local loopback Postgres only
#   bash scripts/check-database.sh --unset   # pretend DATABASE_URL is missing
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

load_dotenv() {
  if [[ -f .env ]]; then
    set -a
    # shellcheck disable=SC1091
    source .env
    set +a
  fi
}

print_mode() {
  local mode="$1"
  local detail="${2:-}"
  echo "Mode: ${mode}"
  [[ -n "$detail" ]] && echo "Meaning: ${detail}"
}

check_cloud() {
  echo "=== CLOUD check ==="
  load_dotenv
  if [[ -z "${DATABASE_URL:-}" ]]; then
    echo "DATABASE_URL is NOT set"
    print_mode "UNSET" "No cloud URL configured for this check"
    return 1
  fi
  local host
  host="$(python3 -c 'import os,urllib.parse; print(urllib.parse.urlparse(os.environ["DATABASE_URL"]).hostname or "")')"
  echo "DATABASE_URL is set"
  echo "Host: ${host}"
  if [[ "$host" == "127.0.0.1" || "$host" == "localhost" ]]; then
    print_mode "LOCAL (loopback)" "Only on that VM"
    psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "SELECT current_database() AS db, version();" || true
    return 2
  fi
  print_mode "CLOUD (remote host)" "Shared hosted Postgres"
  if [[ -n "${DATABASE_CLAIM_URL:-}" ]]; then
    echo "Claim URL: ${DATABASE_CLAIM_URL}"
  fi
  if [[ -n "${DATABASE_EXPIRES_AT:-}" ]]; then
    echo "Expires (UTC): ${DATABASE_EXPIRES_AT}"
  fi
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "SELECT current_database() AS db, version();"
  return 0
}

check_local() {
  echo "=== LOCAL check ==="
  if ! pg_isready -h 127.0.0.1 -q 2>/dev/null; then
    echo "Local Postgres: down"
    print_mode "LOCAL (loopback)" "Only on that VM — service not running"
    return 1
  fi
  echo "Local Postgres: up (127.0.0.1:5432)"
  print_mode "LOCAL (loopback)" "Only on that VM"
  if PGPASSWORD=iaa_dev_only psql -h 127.0.0.1 -U iaa -d iaa -v ON_ERROR_STOP=1 -c "SELECT current_database() AS db, version();"; then
    return 0
  fi
  # Peer/auth may differ; still report local is listening
  psql -h 127.0.0.1 -d postgres -c "SELECT 1" >/dev/null 2>&1 || true
  return 0
}

check_unset() {
  echo "=== UNSET check ==="
  # Intentionally ignore .env / existing DATABASE_URL
  local saved="${DATABASE_URL-}"
  unset DATABASE_URL || true
  if [[ -n "${DATABASE_URL:-}" ]]; then
    echo "Could not clear DATABASE_URL in this shell"
    return 1
  fi
  echo "DATABASE_URL is NOT set"
  print_mode "UNSET" "No cloud URL configured"
  if pg_isready -h 127.0.0.1 -q 2>/dev/null; then
    echo "Fallback available: local Postgres is up (start script can use it)"
  else
    echo "Fallback available: local Postgres is down"
  fi
  if [[ -n "$saved" ]]; then
    export DATABASE_URL="$saved"
  fi
  return 0
}

check_effective() {
  echo "=== Database environment check (effective) ==="
  load_dotenv
  if [[ -z "${DATABASE_URL:-}" ]]; then
    echo "DATABASE_URL is NOT set"
    print_mode "UNSET" "No cloud URL configured"
    if pg_isready -h 127.0.0.1 -q 2>/dev/null; then
      echo "Local Postgres: up — start script would fall back to LOCAL"
      PGPASSWORD=iaa_dev_only psql -h 127.0.0.1 -U iaa -d iaa -c "SELECT current_database() AS db, version();" || true
    else
      echo "Local Postgres: down"
    fi
    return 0
  fi
  local host
  host="$(python3 -c 'import os,urllib.parse; print(urllib.parse.urlparse(os.environ["DATABASE_URL"]).hostname or "")')"
  echo "DATABASE_URL is set"
  echo "Host: ${host}"
  if [[ "$host" == "127.0.0.1" || "$host" == "localhost" ]]; then
    print_mode "LOCAL (loopback)" "Only on that VM"
  else
    print_mode "CLOUD (remote host)" "Shared hosted Postgres"
    [[ -n "${DATABASE_CLAIM_URL:-}" ]] && echo "Claim URL: ${DATABASE_CLAIM_URL}"
    [[ -n "${DATABASE_EXPIRES_AT:-}" ]] && echo "Expires (UTC): ${DATABASE_EXPIRES_AT}"
  fi
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "SELECT current_database() AS db, version();"
}

case "${1:-}" in
  --all)
    check_cloud || true
    echo
    check_local || true
    echo
    check_unset || true
    echo
    echo "=== Summary ==="
    echo "CLOUD  = remote host (e.g. *.neon.tech)"
    echo "LOCAL  = 127.0.0.1 / localhost only on that VM"
    echo "UNSET  = DATABASE_URL is NOT set"
    ;;
  --cloud) check_cloud ;;
  --local) check_local ;;
  --unset) check_unset ;;
  ""|--effective) check_effective ;;
  -h|--help)
    sed -n '2,12p' "$0"
    ;;
  *)
    echo "Unknown option: $1" >&2
    echo "Use: --all | --cloud | --local | --unset | (default effective)" >&2
    exit 2
    ;;
esac
