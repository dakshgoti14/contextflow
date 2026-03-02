#!/usr/bin/env bash
set -euo pipefail

# Load defaults from .env.example, then let .env override them
export $(grep -v '^#' .env.example | xargs) >/dev/null 2>&1 || true
[ -f .env ] && export $(grep -v '^#' .env | xargs) >/dev/null 2>&1 || true

python3 -m celery -A app.queue.celery_app worker --loglevel=info
