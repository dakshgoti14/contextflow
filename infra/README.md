# Local Infrastructure

Run dependencies (Postgres, Redis, MinIO):

```bash
docker compose up
```

Backend:

```bash
cd backend
./run_local.sh
```

Worker:

```bash
cd backend
export $(grep -v '^#' .env.example | xargs) >/dev/null 2>&1 || true
celery -A app.queue.celery_app.celery_app worker -l INFO
```

Frontend:

```bash
cd frontend
npm run dev
```

