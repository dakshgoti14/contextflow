import { useEffect, useState } from 'react'
import './index.css'

import { loadAuth, clearAuth } from './lib/auth'
import { analyticsApi, setUnauthorizedHandler } from './lib/api'
import type { AuthState, DocumentOut, UploadResponse } from './lib/types'

import { AuthPage } from './components/auth/AuthPage'
import { AppShell, type View } from './components/layout/AppShell'
import { DocumentList } from './components/documents/DocumentList'
import { DocumentDetail } from './components/documents/DocumentDetail'
import { UploadZone } from './components/documents/UploadZone'
import { ProcessingTimeline } from './components/processing/ProcessingTimeline'
import { ReviewPanel } from './components/review/ReviewPanel'
import { SearchChat } from './components/search/SearchChat'
import { AnalyticsDashboard } from './components/analytics/Dashboard'
import { SchemaManager } from './components/schemas/SchemaManager'

export default function App() {
  const [auth, setAuth] = useState<AuthState | null>(() => loadAuth())
  const [view, setView] = useState<View>('documents')
  const [selectedDoc, setSelectedDoc] = useState<DocumentOut | null>(null)
  const [uploadResp, setUploadResp] = useState<UploadResponse | null>(null)
  const [docRefreshKey, setDocRefreshKey] = useState(0)
  const [reviewCount, setReviewCount] = useState(0)

  // Auto-logout on expired/invalid token
  useEffect(() => { setUnauthorizedHandler(handleLogout) }, [])

  // Poll review count periodically
  useEffect(() => {
    if (!auth) return
    const fetchCount = () =>
      analyticsApi.summary(auth.token)
        .then(d => setReviewCount(d.documents.needs_review))
        .catch(() => {})
    fetchCount()
    const t = setInterval(fetchCount, 30_000)
    return () => clearInterval(t)
  }, [auth])

  function handleAuth(state: AuthState) { setAuth(state) }

  function handleLogout() {
    clearAuth()
    setAuth(null)
    setSelectedDoc(null)
    setUploadResp(null)
    setView('documents')
  }

  function handleUploaded(resp: UploadResponse) {
    setUploadResp(resp)
    setDocRefreshKey(k => k + 1)
    // Auto-navigate to document detail after upload
    setSelectedDoc(resp.document)
    setView('documents')
  }

  function handleSelectDoc(doc: DocumentOut) {
    setSelectedDoc(doc)
    setUploadResp(null)
  }

  function handleNavigate(v: View) {
    setView(v)
    if (v !== 'documents') setSelectedDoc(null)
  }

  if (!auth) return <AuthPage onAuth={handleAuth} />

  return (
    <AppShell
      auth={auth}
      activeView={view}
      onNavigate={handleNavigate}
      onLogout={handleLogout}
      reviewCount={reviewCount}
    >
      {/* ── Documents ── */}
      {view === 'documents' && (
        <div>
          <div className="page-header">
            <div>
              <div className="page-title">Documents</div>
              <div className="page-subtitle">Browse, process and inspect your document corpus</div>
            </div>
            <button className="btn btn-primary" onClick={() => setView('upload')}>
              ↑ Upload Document
            </button>
          </div>
          <div className="page-body">
            <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: 16, alignItems: 'start' }}>
              <DocumentList
                token={auth.token}
                selectedId={selectedDoc?.id}
                onSelect={handleSelectDoc}
                onDeleted={id => { if (selectedDoc?.id === id) setSelectedDoc(null) }}
                refreshKey={docRefreshKey}
              />
              <div className="card">
                {selectedDoc ? (
                  <DocumentDetail
                    token={auth.token}
                    tenantId={auth.tenantId}
                    documentId={selectedDoc.id}
                    onReview={() => setView('review')}
                  />
                ) : (
                  <div className="empty-state">
                    <div className="empty-state-icon">⬚</div>
                    <div className="empty-state-title">Select a document</div>
                    <div className="empty-state-desc">
                      Choose a document from the list to view details, extracted fields, and pipeline status
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Upload ── */}
      {view === 'upload' && (
        <div>
          <div className="page-header">
            <div>
              <div className="page-title">Upload Document</div>
              <div className="page-subtitle">Upload a file to start the AI processing pipeline</div>
            </div>
          </div>
          <div className="page-body">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, alignItems: 'start' }}>
              <div>
                <UploadZone token={auth.token} onUploaded={handleUploaded} />

                <div className="card" style={{ marginTop: 16, background: 'var(--bg-elevated)' }}>
                  <div style={{ fontWeight: 600, marginBottom: 12, fontSize: '0.9375rem' }}>Pipeline Overview</div>
                  {[
                    { step: 'Classification', desc: 'Detects document type and sensitivity level', icon: '⬡' },
                    { step: 'Vision Extraction', desc: 'Extracts structured fields using GPT-4 Vision', icon: '⊙' },
                    { step: 'Validation', desc: 'Validates field values and confidence scores', icon: '✓' },
                    { step: 'PII Detection', desc: 'Identifies and masks sensitive personal data', icon: '⚑' },
                    { step: 'Compliance', desc: 'Checks for required clauses and policy signals', icon: '⬚' },
                    { step: 'Summarization', desc: 'Generates concise AI summary of the document', icon: '≡' },
                    { step: 'RAG Indexing', desc: 'Embeds and indexes text for semantic search', icon: '⌕' },
                  ].map((s, i) => (
                    <div key={i} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: '8px 0', borderBottom: i < 6 ? '1px solid var(--border-default)' : 'none' }}>
                      <div style={{ width: 28, height: 28, borderRadius: 'var(--radius-md)', background: 'var(--bg-overlay)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, flexShrink: 0 }}>{s.icon}</div>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '0.875rem' }}>{s.step}</div>
                        <div style={{ fontSize: '0.8125rem', color: 'var(--text-muted)', marginTop: 1 }}>{s.desc}</div>
                      </div>
                      <div style={{ marginLeft: 'auto', fontSize: '0.75rem', color: 'var(--text-muted)', flexShrink: 0 }}>Step {i + 1}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Live timeline for latest upload */}
              <div className="card">
                <div style={{ fontWeight: 600, marginBottom: 16, fontSize: '0.9375rem' }}>Live Processing Status</div>
                {uploadResp ? (
                  <ProcessingTimeline
                    tenantId={auth.tenantId}
                    documentId={uploadResp.document.id}
                    runId={uploadResp.run_id}
                  />
                ) : (
                  <div className="empty-state" style={{ padding: '32px 0' }}>
                    <div className="empty-state-icon">⏱</div>
                    <div className="empty-state-title">No active upload</div>
                    <div className="empty-state-desc">Upload a document to see real-time pipeline events here</div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Review Queue ── */}
      {view === 'review' && (
        <div>
          <div className="page-header">
            <div>
              <div className="page-title">Review Queue</div>
              <div className="page-subtitle">Correct AI-extracted fields and provide human feedback</div>
            </div>
            {reviewCount > 0 && (
              <div className="badge badge-warning" style={{ fontSize: '0.875rem', padding: '6px 14px' }}>
                ⚑ {reviewCount} document{reviewCount !== 1 ? 's' : ''} need review
              </div>
            )}
          </div>
          <div className="page-body">
            <ReviewPanel token={auth.token} />
          </div>
        </div>
      )}

      {/* ── AI Search ── */}
      {view === 'search' && (
        <div style={{ display: 'flex', flexDirection: 'column', height: '100vh' }}>
          <div className="page-header" style={{ flexShrink: 0 }}>
            <div>
              <div className="page-title">AI Document Search</div>
              <div className="page-subtitle">Semantic RAG search with citations across all indexed documents</div>
            </div>
          </div>
          <div className="page-body" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
            <SearchChat token={auth.token} />
          </div>
        </div>
      )}

      {/* ── Analytics ── */}
      {view === 'analytics' && (
        <div>
          <div className="page-header">
            <div>
              <div className="page-title">Analytics & Observability</div>
              <div className="page-subtitle">Pipeline performance, agent metrics, and cost tracking</div>
            </div>
          </div>
          <div className="page-body">
            <AnalyticsDashboard token={auth.token} />
          </div>
        </div>
      )}

      {/* ── Schemas ── */}
      {view === 'schemas' && (
        <div>
          <div className="page-header">
            <div>
              <div className="page-title">Schema Management</div>
              <div className="page-subtitle">Propose, review and approve document extraction schemas with AI</div>
            </div>
          </div>
          <div className="page-body">
            <SchemaManager token={auth.token} />
          </div>
        </div>
      )}
    </AppShell>
  )
}
