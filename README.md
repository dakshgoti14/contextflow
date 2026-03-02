# CONTEXTFLOW — Intelligent Document Processing Agent Platform

ContextFlow is a production-grade Intelligent Document Processing (IDP) platform that converts unstructured documents (PDFs, images, scans) into structured, searchable, and actionable knowledge using a multi-agent AI architecture.

## Architecture (high level)

**Client UI (React)**
→ **FastAPI Gateway** (auth/RBAC, upload, query, review, analytics, WebSockets)
→ **Agent Orchestrator** (pipeline state machine + retries)
→ **Specialized AI Agents** (classification, vision extraction, validation, RAG, compliance, summarization, PII)
→ **Storage + Metadata DB + Vector DB**

### Component diagram

```
┌──────────────────┐        HTTPS         ┌───────────────────────────┐
│ React Dashboard   │  ─────────────────→  │ FastAPI API Gateway       │
│  - Upload         │                     │  - Auth/RBAC              │
│  - Timeline       │   WebSocket (WS)     │  - Upload/Query/Review    │
│  - Review         │  ←─────────────────  │  - WS status fanout       │
│  - Search/Chat    │                     └───────────┬───────────────┘
└──────────────────┘                                 │
                                                     │ enqueue job + persist
                                                     ▼
                                            ┌───────────────────────────┐
                                            │ Async Task Queue          │
                                            │  - Redis broker           │
                                            │  - Celery workers         │
                                            └───────────┬───────────────┘
                                                        │
                                                        ▼
                                            ┌───────────────────────────┐
                                            │ Agent Orchestrator        │
                                            │  - step runner            │
                                            │  - retries / backoff      │
                                            │  - emits progress events  │
                                            └───────┬─────────┬─────────┘
                                                    │         │
                                                    ▼         ▼
                                        ┌────────────────┐  ┌────────────────┐
                                        │ AI Agents       │  │ Knowledge/RAG   │
                                        │ - classify      │  │ - embeddings    │
                                        │ - vision extract│  │ - vector store  │
                                        │ - validate      │  │ - retrieval     │
                                        │ - PII mask      │  │ - citations     │
                                        │ - compliance    │  └────────────────┘
                                        │ - summarize     │
                                        └────────────────┘
                                                    │
                                                    ▼
                     ┌───────────────────────┐  ┌───────────────────────┐  ┌───────────────────────┐
                     │ Object Storage        │  │ Metadata DB           │  │ Vector Store          │
                     │ - S3/MinIO (or local) │  │ - Postgres            │  │ - FAISS (local)       │
                     │ - encrypted-at-rest   │  │ - docs, fields, audit │  │ - Pinecone optional   │
                     └───────────────────────┘  └───────────────────────┘  └───────────────────────┘
```

## Multi-agent system (mandatory)

Agents communicate through the **Orchestrator** which:
- Runs a deterministic pipeline (a state machine) per document.
- Calls agents with a shared `DocumentContext` object and writes outputs to the database.
- Emits progress events used for real-time UI updates.
- Applies retries with exponential backoff for transient model/API failures.

### Required agents
- **Document Classification Agent**: predicts document type, sensitivity, and selects extraction schema.
- **Vision Extraction Agent**: performs multimodal extraction (PDF pages / images) into structured fields with per-field confidence.
- **Validation Agent**: validates extracted fields (rules + LLM) and flags low-confidence/invalid values.
- **Knowledge/RAG Agent**: creates embeddings, stores them with metadata, and serves semantic retrieval for query/chat.
- **Compliance Analysis Agent**: detects policy/contract issues, required clauses, and risk signals.
- **Summarization Agent**: generates executive summaries and per-section summaries.
- **PII Detection & Masking Agent (security)**: detects PII, stores masked renderings, and produces redaction metadata.

## Document processing pipeline

Upload → Classification → Multimodal Extraction → Validation → PII Masking → Compliance → Summarization → Embeddings → Vector Storage → Knowledge Indexing

Each step:
- Persists step status + timestamps
- Emits progress events
- Retries transient failures
- Captures cost/latency per agent call

## RAG knowledge system

Embedding strategy:
- Chunk content by semantic sections (per page + heading heuristics; fall back to token/window chunking)
- Store embeddings with metadata: `document_id`, `page`, `chunk_id`, `doc_type`, `created_at`, `pii_masked`, `tenant_id`
- Retrieval supports metadata filtering (e.g., tenant, doc_type, date range)
- Answers include **citations** (document/page/chunk) and traceable evidence

## Human-in-the-loop (HITL) validation

Workflow:
- Each extracted field includes confidence + provenance (page + bounding box when available).
- Low confidence or validation failures are flagged for review.
- Review UI enables correction; corrections are stored as feedback events.
- Feedback loop:
  - Updates schema constraints (when approved)
  - Adds few-shot examples for future extraction prompts
  - Re-indexes corrected text to improve retrieval quality

## Smart schema learning (unknown documents)

If a schema is unknown:
AI proposes a JSON Schema + field descriptions → user approves/edits → schema version saved per tenant/document type → orchestrator uses latest schema version for future documents.

## Real-time processing

- Workers emit progress events to Redis pub/sub.
- FastAPI WS endpoint subscribes and pushes events to connected clients.
- UI renders live pipeline timeline and per-agent outputs.

## Observability & analytics

- Prometheus metrics (latency histograms, success/error counters, queue depth)
- Per-agent cost tracking (tokens, USD estimate)
- Audit logs for document access and changes
- Analytics UI aggregates performance and accuracy signals

## Security (enterprise concepts)

- JWT auth + RBAC (Admin/Reviewer/Analyst/User)
- Audit logging (who did what and when)
- Document encryption at rest concept (envelope encryption with KMS)
- PII detection + redaction metadata + masked views

## Repository layout (created by this project)

```
backend/   FastAPI gateway + workers + agents + RAG + DB
frontend/  React dashboard
infra/     docker-compose + local dev dependencies
```

## Local development (after scaffolding)

You will be able to run:
- `docker compose up` in `infra/`
- backend API at `http://localhost:8000`
- frontend at `http://localhost:5173`

