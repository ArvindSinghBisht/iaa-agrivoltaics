#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ ! -f .env ]]; then
  echo ".env not found" >&2
  exit 1
fi
grep '^DATABASE_URL=' .env
