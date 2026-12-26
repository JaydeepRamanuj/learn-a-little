#!/usr/bin/env bash
# Prepares a fresh cloud container for work. Safe to run more than once.
set -euo pipefail
cd "$(dirname "$0")/.."

if ! docker info >/dev/null 2>&1; then
  echo "Starting Docker"
  nohup dockerd >/tmp/dockerd.log 2>&1 &
  for _ in $(seq 1 30); do docker info >/dev/null 2>&1 && break; sleep 1; done
  docker info >/dev/null 2>&1 || { echo "Docker did not start. See /tmp/dockerd.log" >&2; exit 1; }
fi

if [ -f package.json ]; then
  pnpm install --frozen-lockfile
fi

if [ -f supabase/config.jsonc ] || [ -f supabase/config.toml ]; then
  # The output holds local keys only, but keep it out of the log anyway.
  pnpm exec supabase start >/tmp/supabase-start.log 2>&1 || { tail -20 /tmp/supabase-start.log >&2; exit 1; }
  echo "Supabase is running at http://127.0.0.1:54321"
fi

for name in CLOUDINARY_CLOUD_NAME CLOUDINARY_API_KEY CLOUDINARY_API_SECRET GEMINI_API_KEY; do
  if [ -n "${!name:-}" ]; then echo "$name: set"; else echo "$name: missing"; fi
done
