#!/usr/bin/env bash
# Idempotent Cloud Agent install: PostgreSQL client/server packages for the team environment.
set -euo pipefail

export DEBIAN_FRONTEND=noninteractive

if ! command -v psql >/dev/null 2>&1 || ! dpkg -s postgresql >/dev/null 2>&1; then
  sudo apt-get update -y
  sudo apt-get install -y --no-install-recommends postgresql postgresql-contrib
fi

# Ensure the default cluster exists (package install creates 16/main on Ubuntu 24.04).
if ! pg_lsclusters 2>/dev/null | awk 'NR>1 {print}' | grep -q .; then
  sudo pg_createcluster --start 16 main || true
fi

echo "cloud-agent-install: PostgreSQL packages ready ($(psql --version | head -1))"
