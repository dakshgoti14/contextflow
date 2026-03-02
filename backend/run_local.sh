#!/usr/bin/env bash
set -euo pipefail

# Load defaults from .env.example, then let .env override them
export $(grep -v '^#' .env.example | xargs) >/dev/null 2>&1 || true
[ -f .env ] && export $(grep -v '^#' .env | xargs) >/dev/null 2>&1 || true

python3 -m uvicorn app.main:app --host "${CONTEXTFLOW_API_HOST:-0.0.0.0}" --port "${CONTEXTFLOW_API_PORT:-8000}" --reload

