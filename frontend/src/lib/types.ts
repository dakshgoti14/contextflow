// ────────────────────────────────────────────────
// ContextFlow — Shared TypeScript Types
// ────────────────────────────────────────────────

export type DocumentStatus =
  | 'uploaded' | 'queued' | 'processing'
  | 'needs_review' | 'completed' | 'failed'

export type AgentStatus = 'success' | 'failed' | 'skipped'
export type Role = 'admin' | 'reviewer' | 'analyst' | 'user'

export interface TokenPayload {
  sub: string   // user_id
  tid: string   // tenant_id
  role: Role
  exp: number
}

export interface DocumentOut {
  id: string
  filename: string
  content_type: string
  status: DocumentStatus
  created_at: string
  doc_type?: string | null
  sensitivity?: string | null
}

export interface UploadResponse {
  document: DocumentOut
  run_id: string
}

export interface FieldOut {
  id: string
  name: string
  value: string | null
  confidence: number
  status: string   // extracted | flagged | corrected
  provenance: Record<string, unknown>
}

export interface AgentRunOut {
  agent_name: string
  status: AgentStatus
  latency_ms: number | null
  cost_usd: number | null
  error: string | null
  created_at: string
}

export interface ProcessingRunSummary {
  id: string
  status: DocumentStatus
  pipeline_version: string
  started_at: string | null
  finished_at: string | null
  agent_runs: AgentRunOut[]
}

export interface DocumentDetailOut extends DocumentOut {
  updated_at: string
  fields: FieldOut[]
  latest_run: ProcessingRunSummary | null
  summary: string | null
}

export interface Citation {
  document_id: string
  page: number | null
  chunk_id: string | null
  snippet: string
}

export interface SearchResponse {
  answer: string
  citations: Citation[]
}

export interface SchemaOut {
  id: string
  doc_type: string
  version: number
  json_schema: Record<string, unknown>
  is_active: boolean
}

// Analytics
export interface AnalyticsSummary {
  documents: {
    total: number
    by_status: Partial<Record<DocumentStatus, number>>
    by_doc_type: Record<string, number>
    needs_review: number
  }
  processing: {
    total_runs: number
    avg_latency_ms: number
    throughput_7d: { date: string; count: number }[]
  }
  agents: Record<string, {
    success: number
    failed: number
    skipped: number
    avg_latency_ms: number | null
    cost_usd: number
  }>
  cost: { total_usd: number }
}

// WebSocket events
export interface ProgressEvent {
  tenant_id: string
  document_id: string
  run_id: string
  step: string
  status: string
  message?: string | null
  progress?: number | null
  timestamp: string
  meta: Record<string, unknown>
}

// App-level auth state
export interface AuthState {
  token: string
  userId: string
  tenantId: string
  role: Role
}
