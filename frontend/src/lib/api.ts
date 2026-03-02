// ────────────────────────────────────────────────
// ContextFlow — Typed API Client
// ────────────────────────────────────────────────

import type {
  AnalyticsSummary, DocumentDetailOut, DocumentOut,
  FieldOut, SchemaOut, SearchResponse, UploadResponse,
} from './types'

export const API_BASE = 'http://localhost:8000/api'

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
    this.name = 'ApiError'
  }
}

// Called automatically on any 401 response — register from App to trigger logout.
let _unauthorizedHandler: (() => void) | null = null
export function setUnauthorizedHandler(fn: () => void): void {
  _unauthorizedHandler = fn
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers = new Headers(options.headers)
  if (!(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json')
  }
  if (token) headers.set('Authorization', `Bearer ${token}`)

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers })
  if (!res.ok) {
    let msg = res.statusText
    try { const j = await res.json() as { detail?: string }; msg = j.detail ?? msg } catch { /* */ }
    if (res.status === 401) _unauthorizedHandler?.()
    throw new ApiError(res.status, msg)
  }
  if (res.status === 204) return undefined as T
  return res.json() as Promise<T>
}

async function requestForm<T>(
  path: string,
  body: FormData,
  token?: string | null,
): Promise<T> {
  const headers = new Headers()
  if (token) headers.set('Authorization', `Bearer ${token}`)
  const res = await fetch(`${API_BASE}${path}`, { method: 'POST', headers, body })
  if (!res.ok) {
    let msg = res.statusText
    try { const j = await res.json() as { detail?: string }; msg = j.detail ?? msg } catch { /* */ }
    if (res.status === 401) _unauthorizedHandler?.()
    throw new ApiError(res.status, msg)
  }
  return res.json() as Promise<T>
}

// ── Auth ──────────────────────────────────────────
export const authApi = {
  register: (body: { tenant_name: string; email: string; password: string }) =>
    request<{ access_token: string; token_type: string }>('/auth/register', {
      method: 'POST', body: JSON.stringify(body),
    }),

  login: (body: { email: string; password: string }) =>
    request<{ access_token: string; token_type: string }>('/auth/login', {
      method: 'POST', body: JSON.stringify(body),
    }),
}

// ── Documents ─────────────────────────────────────
export const documentsApi = {
  list: (token: string) =>
    request<DocumentOut[]>('/documents', {}, token),

  get: (token: string, id: string) =>
    request<DocumentDetailOut>(`/documents/${id}`, {}, token),

  upload: (token: string, file: File) => {
    const fd = new FormData(); fd.append('file', file)
    return requestForm<UploadResponse>('/documents/upload', fd, token)
  },

  delete: (token: string, id: string) =>
    request<void>(`/documents/${id}`, { method: 'DELETE' }, token),
}

// ── Review ────────────────────────────────────────
export const reviewApi = {
  getFields: (token: string, documentId: string) =>
    request<FieldOut[]>(`/review/documents/${documentId}/fields`, {}, token),

  correctField: (token: string, fieldId: string, correctedValue: string | null) =>
    request<{ status: string }>('/review/fields/correct', {
      method: 'POST',
      body: JSON.stringify({ field_id: fieldId, corrected_value: correctedValue }),
    }, token),
}

// ── Search ────────────────────────────────────────
export const searchApi = {
  query: (token: string, query: string, docType?: string, limit = 8, documentId?: string) =>
    request<SearchResponse>('/search', {
      method: 'POST',
      body: JSON.stringify({ query, doc_type: docType ?? null, limit, document_id: documentId ?? null }),
    }, token),
}

// ── Analytics ─────────────────────────────────────
export const analyticsApi = {
  summary: (token: string) =>
    request<AnalyticsSummary>('/analytics/summary', {}, token),
}

// ── Schemas ───────────────────────────────────────
export const schemasApi = {
  list: (token: string) =>
    request<SchemaOut[]>('/schemas', {}, token),

  propose: (token: string, docType: string, sampleText?: string) =>
    request<{ doc_type: string; proposed_schema: Record<string, unknown> }>('/schemas/propose', {
      method: 'POST',
      body: JSON.stringify({ doc_type: docType, sample_text: sampleText ?? null }),
    }, token),

  approve: (token: string, docType: string, jsonSchema: Record<string, unknown>) =>
    request<SchemaOut>('/schemas/approve', {
      method: 'POST',
      body: JSON.stringify({ doc_type: docType, json_schema: jsonSchema }),
    }, token),
}

// ── Health ────────────────────────────────────────
export const healthApi = {
  check: () => request<{ status: string; checks: Record<string, { status: string; latency_ms?: number }> }>('/healthz'),
}
