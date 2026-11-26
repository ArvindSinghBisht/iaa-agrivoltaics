#!/usr/bin/env bash
# Per-boot Cloud Agent start: prefer shared cloud Postgres (DATABASE_URL), else local fallback; serve portal.
set -euo pipefail

export DEBIAN_FRONTEND=noninteractive

# Prefer shared cloud DATABASE_URL from repo .env when secret is not injected.
if [[ -z "${DATABASE_URL:-}" && -f .env ]]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

check_cloud_db() {
  if [[ -z "${DATABASE_URL:-}" ]]; then
    return 1
  fi
  # Hosted providers (Neon, etc.) require TLS; psql uses sslmode from the URL.
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "SELECT current_database() AS db, now() AS checked_at;" >/dev/null
  echo "cloud-agent-start: using CLOUD Postgres from DATABASE_URL"
  return 0
}

ensure_local_postgres() {
  if ! pg_isready -q 2>/dev/null; then
    sudo service postgresql start || sudo pg_ctlcluster 16 main start || true
  fi
  for _ in $(seq 1 60); do
    if pg_isready -q; then
      break
    fi
    sleep 1
  done
  pg_isready -q

  local role=iaa
  local db=iaa
  # Generated each boot and kept only in this process. Never write a password into the script.
  local pass
  pass="$(python3 -c 'import secrets; print(secrets.token_hex(24))')"

  sudo -u postgres psql -v ON_ERROR_STOP=1 <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${role}') THEN
    CREATE ROLE ${role} LOGIN PASSWORD '${pass}';
  ELSE
    ALTER ROLE ${role} WITH LOGIN PASSWORD '${pass}';
  END IF;
END
\$\$;
SELECT 'CREATE DATABASE ${db} OWNER ${role}'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = '${db}')\\gexec
GRANT ALL PRIVILEGES ON DATABASE ${db} TO ${role};
SQL

  local hba
  hba="$(sudo -u postgres psql -tA -c 'SHOW hba_file')"
  if ! sudo grep -qE "[[:space:]]${role}[[:space:]]" "$hba"; then
    echo "host all ${role} 127.0.0.1/32 scram-sha-256" | sudo tee -a "$hba" >/dev/null
    echo "host all ${role} ::1/128 scram-sha-256" | sudo tee -a "$hba" >/dev/null
    sudo service postgresql reload || sudo pg_ctlcluster 16 main reload || true
  fi

  export DATABASE_URL="postgresql://${role}:${pass}@127.0.0.1:5432/${db}"
  PGPASSWORD="${pass}" psql -h 127.0.0.1 -U "${role}" -d "${db}" -v ON_ERROR_STOP=1 -c 'SELECT 1 AS ok;' >/dev/null
  echo "cloud-agent-start: DATABASE_URL not set — using LOCAL Postgres on 127.0.0.1:5432/${db}"
}

if ! check_cloud_db; then
  ensure_local_postgres
fi

# Keep the portal available on the team port.
if ! curl -sf --max-time 2 http://127.0.0.1:43123/ >/dev/null 2>&1; then
  if [[ -z "${ADMIN_PASSWORD:-}" ]]; then
    echo "cloud-agent-start: ADMIN_PASSWORD is unset — admin sign-in will stay unavailable until it is set"
  fi
  exec npm run dev
fi
