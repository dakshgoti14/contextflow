#!/usr/bin/env bash
# ContextFlow — start all services
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND="$SCRIPT_DIR/backend"
FRONTEND="$SCRIPT_DIR/frontend"
INFRA="$SCRIPT_DIR/infra"
LOGS="$SCRIPT_DIR/.logs"
DOCKER="/Applications/Docker.app/Contents/Resources/bin/docker"
PYTHON="python3.13"

mkdir -p "$LOGS"
log() { echo "[$(date +%H:%M:%S)] $*"; }

# 1. Docker infra
log "Starting Docker infra..."
if ! "$DOCKER" info >/dev/null 2>&1; then
  log "Launching Docker Desktop..."
  open -a Docker
  for i in $(seq 1 30); do sleep 2; "$DOCKER" info >/dev/null 2>&1 && break; done
fi
cd "$INFRA" && "$DOCKER" compose up -d
for i in $(seq 1 30); do
  STATUS=$("$DOCKER" inspect --format='{{.State.Health.Status}}' infra-postgres-1 2>/dev/null || echo "")
  [ "$STATUS" = "healthy" ] && break
  sleep 2
done
log "Infra ready."

# 2. Kill stale processes
lsof -ti TCP:8000 -sTCP:LISTEN 2>/dev/null | xargs kill -9 2>/dev/null || true
lsof -ti TCP:5173 -sTCP:LISTEN 2>/dev/null | xargs kill -9 2>/dev/null || true
for pid in $(ps aux | grep "celery.*worker" | grep -v grep | awk '{print $2}'); do kill -9 "$pid" 2>/dev/null || true; done
sleep 1

# 3. Backend
log "Starting FastAPI backend on :8000..."
cd "$BACKEND"
nohup "$PYTHON" -m uvicorn app.main:app --host 0.0.0.0 --port 8000 > "$LOGS/backend.log" 2>&1 &
echo $! > "$LOGS/backend.pid"

# 4. Celery worker
log "Starting Celery worker..."
cd "$BACKEND"
nohup "$PYTHON" -m celery -A app.queue.celery_app.celery_app worker \
  --concurrency=2 --loglevel=info > "$LOGS/celery.log" 2>&1 &
echo $! > "$LOGS/celery.pid"

# 5. Frontend
log "Starting Vite frontend on :5173..."
cd "$FRONTEND"
nohup npm run dev > "$LOGS/frontend.log" 2>&1 &
echo $! > "$LOGS/frontend.pid"

# 6. Health check
log "Waiting for services to start..."
for i in $(seq 1 25); do
  sleep 2
  HEALTH=$("$PYTHON" -c "
import urllib.request, json
try:
    r = urllib.request.urlopen('http://localhost:8000/api/healthz', timeout=3)
    print(json.loads(r.read())['status'])
except: print('waiting')
" 2>/dev/null)
  [ "$HEALTH" = "ok" ] && break
done

CELERY_OK=$(grep -c "ready" "$LOGS/celery.log" 2>/dev/null && echo "1" || echo "0")
FRONTEND_OK=$(lsof -ti TCP:5173 -sTCP:LISTEN 2>/dev/null | wc -l | tr -d ' ')

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  ContextFlow is ready!"
echo "  App:      http://localhost:5173"
echo "  API docs: http://localhost:8000/docs"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
[ "$HEALTH" = "ok" ] && echo "  Backend:  OK" || echo "  Backend:  NOT READY"
grep -q "ready" "$LOGS/celery.log" 2>/dev/null && echo "  Celery:   OK" || echo "  Celery:   NOT READY"
[ "$FRONTEND_OK" -gt 0 ] && echo "  Frontend: OK" || echo "  Frontend: NOT READY"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

stop_all() {
  log "Stopping..."
  [ -f "$LOGS/backend.pid" ]  && kill "$(cat "$LOGS/backend.pid")"  2>/dev/null || true
  [ -f "$LOGS/celery.pid" ]   && kill "$(cat "$LOGS/celery.pid")"   2>/dev/null || true
  [ -f "$LOGS/frontend.pid" ] && kill "$(cat "$LOGS/frontend.pid")" 2>/dev/null || true
  cd "$INFRA" && "$DOCKER" compose stop
  exit 0
}
trap stop_all INT TERM
wait
