import { useEffect, useState } from 'react'
import { documentsApi } from '../../lib/api'
import type { DocumentDetailOut } from '../../lib/types'
import { StatusBadge, SensitivityBadge } from '../ui/Badge'
import { ProcessingTimeline } from '../processing/ProcessingTimeline'

interface Props {
  token: string
  tenantId: string
  documentId: string
  onReview?: () => void
}

function ConfidencePill({ value }: { value: number }) {
  const pct = Math.round(value * 100)
  
  const color = value >= 0.8 ? 'var(--emerald-400)' : value >= 0.5 ? 'var(--amber-400)' : 'var(--rose-400)'
  return (
    <span style={{ fontSize: '0.75rem', fontWeight: 600, color }}>{pct}%</span>
  )
}

export function DocumentDetail({ token, tenantId, documentId, onReview }: Props) {
  const [doc, setDoc] = useState<DocumentDetailOut | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<'overview' | 'fields' | 'pipeline' | 'agents'>('overview')

  useEffect(() => {
    if (!documentId) return
    setLoading(true); setError(null); setDoc(null)
    documentsApi.get(token, documentId)
      .then(setDoc)
      .catch(e => setError(e.message))
      .finally(() => setLoading(false))
  }, [token, documentId])

  if (loading) return (
    <div style={{ display: 'flex', justifyContent: 'center', padding: 48 }}>
      <span className="spinner spinner-lg" />
    </div>
  )
  if (error) return <div className="alert alert-error"><span>⚠</span> {error}</div>
  if (!doc) return null

  const flaggedCount = doc.fields.filter(f => f.status === 'flagged' || f.confidence < 0.65).length
  const runDuration = doc.latest_run?.started_at && doc.latest_run?.finished_at
    ? ((new Date(doc.latest_run.finished_at).getTime() - new Date(doc.latest_run.started_at).getTime()) / 1000).toFixed(1)
    : null

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16, marginBottom: 20 }}>
        <div style={{ fontSize: 28 }}>{contentIcon(doc.content_type)}</div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h3 style={{ marginBottom: 6, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{doc.filename}</h3>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <StatusBadge status={doc.status} />
            {doc.doc_type && <span className="badge badge-info">{doc.doc_type}</span>}
            <SensitivityBadge sensitivity={doc.sensitivity} />
            {flaggedCount > 0 && (
              <span className="badge badge-warning">⚑ {flaggedCount} flagged</span>
            )}
          </div>
        </div>
        {doc.status === 'needs_review' && onReview && (
          <button className="btn btn-primary btn-sm" onClick={onReview}>Open Review</button>
        )}
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 4, borderBottom: '1px solid var(--border-default)', marginBottom: 20 }}>
        {(['overview', 'fields', 'pipeline', 'agents'] as const).map(t => (
          <button
            key={t}
            onClick={() => setTab(t)}
            style={{
              padding: '8px 16px', border: 'none', background: 'transparent',
              color: tab === t ? 'var(--blue-400)' : 'var(--text-muted)',
              borderBottom: tab === t ? '2px solid var(--blue-500)' : '2px solid transparent',
              fontWeight: tab === t ? 600 : 400, cursor: 'pointer', fontSize: '0.875rem',
              marginBottom: -1, textTransform: 'capitalize',
            }}
          >
            {t === 'overview' ? 'Overview' : t === 'fields' ? `Fields (${doc.fields.length})` : t === 'pipeline' ? 'Live Pipeline' : 'Agent Runs'}
          </button>
        ))}
      </div>

      {/* Overview */}
      {tab === 'overview' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 12 }}>
            <MetaStat label="Status" value={<StatusBadge status={doc.status} />} />
            <MetaStat label="Type" value={doc.doc_type ?? '—'} />
            <MetaStat label="Sensitivity" value={doc.sensitivity ?? 'standard'} />
            <MetaStat label="Fields Extracted" value={String(doc.fields.length)} />
            <MetaStat label="Pipeline Time" value={runDuration ? `${runDuration}s` : '—'} />
            <MetaStat label="Uploaded" value={new Date(doc.created_at).toLocaleString()} />
          </div>

          {doc.summary && (
            <div className="card" style={{ background: 'var(--bg-elevated)' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)', marginBottom: 10 }}>
                AI Summary
              </div>
              <p style={{ fontSize: '0.875rem', lineHeight: 1.7, color: 'var(--text-secondary)', whiteSpace: 'pre-wrap' }}>{doc.summary}</p>
            </div>
          )}

          {!doc.summary && (
            <div className="empty-state">
              <div className="empty-state-icon">📝</div>
              <div className="empty-state-title">No summary yet</div>
              <div className="empty-state-desc">Summary is generated during pipeline processing</div>
            </div>
          )}
        </div>
      )}

      {/* Fields */}
      {tab === 'fields' && (
        <div>
          {doc.fields.length === 0 ? (
            <div className="empty-state">
              <div className="empty-state-icon">⬚</div>
              <div className="empty-state-title">No fields extracted</div>
              <div className="empty-state-desc">Fields appear after vision extraction completes</div>
            </div>
          ) : (
            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>Field</th>
                    <th>Value</th>
                    <th>Confidence</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {doc.fields.map(f => (
                    <tr key={f.id}>
                      <td className="text-primary" style={{ fontWeight: 600 }}>{f.name}</td>
                      <td style={{ fontFamily: 'monospace', fontSize: '0.8125rem', maxWidth: 300, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {f.value ?? <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>null</span>}
                      </td>
                      <td>
                        <div>
                          <ConfidencePill value={f.confidence} />
                          <div className="confidence-bar" style={{ width: 60 }}>
                            <div
                              className={`confidence-fill ${f.confidence >= 0.8 ? 'high' : f.confidence >= 0.5 ? 'medium' : 'low'}`}
                              style={{ width: `${Math.round(f.confidence * 100)}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className={`badge badge-${f.status === 'corrected' ? 'success' : f.status === 'flagged' ? 'warning' : 'info'}`}>
                          {f.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Live Pipeline */}
      {tab === 'pipeline' && (
        <ProcessingTimeline
          tenantId={tenantId}
          documentId={documentId}
          runId={doc.latest_run?.id}
        />
      )}

      {/* Agent Runs */}
      {tab === 'agents' && (
        <div>
          {!doc.latest_run ? (
            <div className="empty-state">
              <div className="empty-state-icon">⚙</div>
              <div className="empty-state-title">No pipeline runs yet</div>
              <div className="empty-state-desc">Agent results appear after processing starts</div>
            </div>
          ) : (
            <div>
              <div style={{ marginBottom: 14, display: 'flex', gap: 10, alignItems: 'center' }}>
                <span className="text-xs text-muted">Run {doc.latest_run.id.slice(0, 8)}…</span>
                <span className={`badge badge-${doc.latest_run.status}`}>{doc.latest_run.status}</span>
                {doc.latest_run.pipeline_version && (
                  <span className="badge badge-info">{doc.latest_run.pipeline_version}</span>
                )}
              </div>
              <div className="table-wrapper">
                <table>
                  <thead>
                    <tr>
                      <th>Agent</th>
                      <th>Status</th>
                      <th>Latency</th>
                      <th>Cost</th>
                      <th>Error</th>
                    </tr>
                  </thead>
                  <tbody>
                    {doc.latest_run.agent_runs.map((ar, i) => (
                      <tr key={i}>
                        <td className="text-primary" style={{ fontWeight: 600, fontSize: '0.8125rem' }}>{ar.agent_name.replace(/_/g, ' ')}</td>
                        <td><span className={`badge badge-${ar.status}`}>{ar.status}</span></td>
                        <td style={{ fontFamily: 'monospace' }}>{ar.latency_ms != null ? `${ar.latency_ms}ms` : '—'}</td>
                        <td style={{ fontFamily: 'monospace' }}>{ar.cost_usd != null ? `$${ar.cost_usd.toFixed(4)}` : '—'}</td>
                        <td style={{ color: 'var(--rose-400)', fontSize: '0.75rem', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {ar.error ?? '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function MetaStat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div style={{ background: 'var(--bg-elevated)', borderRadius: 'var(--radius-md)', padding: '10px 14px' }}>
      <div style={{ fontSize: '0.6875rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)', marginBottom: 4 }}>{label}</div>
      <div style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-primary)' }}>{value}</div>
    </div>
  )
}

function contentIcon(ct: string): string {
  if (ct.includes('pdf')) return '📄'
  if (ct.startsWith('image/')) return '🖼'
  if (ct.includes('word')) return '📝'
  if (ct.includes('text')) return '📃'
  return '📎'
}
