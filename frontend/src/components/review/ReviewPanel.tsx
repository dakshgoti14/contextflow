import { useEffect, useState } from 'react'
import { documentsApi, reviewApi } from '../../lib/api'
import type { DocumentOut, FieldOut } from '../../lib/types'

interface Props {
  token: string
}

export function ReviewPanel({ token }: Props) {
  const [docs, setDocs] = useState<DocumentOut[]>([])
  const [selectedDoc, setSelectedDoc] = useState<DocumentOut | null>(null)
  const [fields, setFields] = useState<FieldOut[]>([])
  const [corrections, setCorrections] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState<string | null>(null)
  const [saved, setSaved] = useState<Record<string, boolean>>({})
  const [loadingDocs, setLoadingDocs] = useState(false)
  const [loadingFields, setLoadingFields] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function loadDocs() {
    setLoadingDocs(true)
    try {
      const all = await documentsApi.list(token)
      const flagged = all.filter(d => d.status === 'needs_review' || d.status === 'completed')
      setDocs(flagged)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoadingDocs(false)
    }
  }

  async function loadFields(docId: string) {
    setLoadingFields(true); setFields([]); setSaved({})
    try {
      const f = await reviewApi.getFields(token, docId)
      setFields(f)
      const init: Record<string, string> = {}
      f.forEach(field => { init[field.id] = field.value ?? '' })
      setCorrections(init)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoadingFields(false)
    }
  }

  async function saveCorrection(field: FieldOut) {
    setSaving(field.id)
    try {
      const newVal = corrections[field.id] ?? null
      await reviewApi.correctField(token, field.id, newVal || null)
      setSaved(prev => ({ ...prev, [field.id]: true }))
      setFields(prev => prev.map(f => f.id === field.id ? { ...f, value: newVal || null, status: 'corrected' } : f))
    } catch (e: any) {
      setError(e.message)
    } finally {
      setSaving(null)
    }
  }

  useEffect(() => { loadDocs() }, [token])

  useEffect(() => {
    if (selectedDoc) loadFields(selectedDoc.id)
  }, [selectedDoc])

  const needsReviewDocs = docs.filter(d => d.status === 'needs_review')
  const completedWithFields = docs.filter(d => d.status === 'completed')
  const flaggedFields = fields.filter(f => f.confidence < 0.65 || f.status === 'flagged')
  const otherFields = fields.filter(f => f.confidence >= 0.65 && f.status !== 'flagged')

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '300px 1fr', gap: 16, alignItems: 'start' }}>
      {/* Document selector */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--border-default)' }}>
          <div className="card-title">Review Queue</div>
          <div className="text-xs text-muted mt-1">
            {needsReviewDocs.length} pending · {completedWithFields.length} completed
          </div>
        </div>

        {loadingDocs ? (
          <div style={{ padding: 24, display: 'flex', justifyContent: 'center' }}>
            <span className="spinner" />
          </div>
        ) : docs.length === 0 ? (
          <div className="empty-state" style={{ padding: 28 }}>
            <div className="empty-state-icon" style={{ fontSize: '1.5rem' }}>✓</div>
            <div className="empty-state-title">Queue empty</div>
            <div className="empty-state-desc">All documents reviewed</div>
          </div>
        ) : (
          <div style={{ overflowY: 'auto', maxHeight: 'calc(100vh - 220px)' }}>
            {needsReviewDocs.length > 0 && (
              <div style={{ padding: '8px 16px 4px', fontSize: '0.6875rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--amber-400)' }}>
                ⚑ Needs Review
              </div>
            )}
            {[...needsReviewDocs, ...completedWithFields].map(doc => (
              <div
                key={doc.id}
                onClick={() => setSelectedDoc(doc)}
                style={{
                  padding: '11px 16px',
                  cursor: 'pointer',
                  borderBottom: '1px solid var(--border-default)',
                  background: selectedDoc?.id === doc.id ? 'rgba(59,130,246,0.08)' : 'transparent',
                  borderLeft: selectedDoc?.id === doc.id ? '3px solid var(--blue-500)' : '3px solid transparent',
                }}
              >
                <div style={{ fontWeight: 600, fontSize: '0.875rem', marginBottom: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {doc.filename}
                </div>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <span className={`badge badge-${doc.status}`}>{doc.status.replace('_', ' ')}</span>
                  {doc.doc_type && <span className="badge badge-info" style={{ fontSize: '0.6875rem' }}>{doc.doc_type}</span>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Field editor */}
      <div className="card">
        {!selectedDoc ? (
          <div className="empty-state">
            <div className="empty-state-icon">⚑</div>
            <div className="empty-state-title">Select a document</div>
            <div className="empty-state-desc">Choose a document from the queue to review and correct its extracted fields</div>
          </div>
        ) : loadingFields ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}>
            <span className="spinner spinner-lg" />
          </div>
        ) : (
          <div>
            <div style={{ marginBottom: 20 }}>
              <h3 style={{ marginBottom: 6 }}>{selectedDoc.filename}</h3>
              <p style={{ fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
                Review extracted fields below. Correct any errors and click Save to store corrections as feedback.
              </p>
            </div>

            {error && (
              <div className="alert alert-error mb-4"><span>⚠</span> {error}
                <button onClick={() => setError(null)} style={{ marginLeft: 'auto', background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }}>✕</button>
              </div>
            )}

            {/* Flagged fields first */}
            {flaggedFields.length > 0 && (
              <div style={{ marginBottom: 24 }}>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--amber-400)', marginBottom: 12 }}>
                  ⚑ Low Confidence / Flagged ({flaggedFields.length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {flaggedFields.map(f => (
                    <FieldEditor
                      key={f.id}
                      field={f}
                      value={corrections[f.id] ?? ''}
                      onChange={v => setCorrections(p => ({ ...p, [f.id]: v }))}
                      onSave={() => saveCorrection(f)}
                      saving={saving === f.id}
                      saved={saved[f.id]}
                      highlight
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Other fields */}
            {otherFields.length > 0 && (
              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)', marginBottom: 12 }}>
                  All Fields ({otherFields.length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {otherFields.map(f => (
                    <FieldEditor
                      key={f.id}
                      field={f}
                      value={corrections[f.id] ?? ''}
                      onChange={v => setCorrections(p => ({ ...p, [f.id]: v }))}
                      onSave={() => saveCorrection(f)}
                      saving={saving === f.id}
                      saved={saved[f.id]}
                    />
                  ))}
                </div>
              </div>
            )}

            {fields.length === 0 && (
              <div className="empty-state">
                <div className="empty-state-icon">⬚</div>
                <div className="empty-state-title">No extracted fields</div>
                <div className="empty-state-desc">This document has no fields to review yet</div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

interface FieldEditorProps {
  field: FieldOut
  value: string
  onChange: (v: string) => void
  onSave: () => void
  saving: boolean
  saved: boolean
  highlight?: boolean
}

function FieldEditor({ field, value, onChange, onSave, saving, saved, highlight }: FieldEditorProps) {
  const conf = Math.round(field.confidence * 100)
  const confColor = field.confidence >= 0.8 ? 'var(--emerald-400)' : field.confidence >= 0.5 ? 'var(--amber-400)' : 'var(--rose-400)'
  const changed = value !== (field.value ?? '')

  return (
    <div style={{
      background: highlight ? 'rgba(245,158,11,0.05)' : 'var(--bg-elevated)',
      border: `1px solid ${highlight ? 'rgba(245,158,11,0.25)' : 'var(--border-default)'}`,
      borderRadius: 'var(--radius-md)', padding: '12px 14px',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
        <span style={{ fontWeight: 700, fontSize: '0.8125rem', color: 'var(--text-primary)', flex: 1 }}>{field.name}</span>
        <span style={{ fontSize: '0.75rem', fontWeight: 600, color: confColor }}>{conf}% confidence</span>
        <span className={`badge badge-${field.status === 'corrected' ? 'success' : field.status === 'flagged' ? 'warning' : 'info'}`}>{field.status}</span>
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <input
          className="input"
          style={{ fontFamily: 'monospace', fontSize: '0.8125rem' }}
          value={value}
          onChange={e => onChange(e.target.value)}
          placeholder="(empty)"
        />
        <button
          className={`btn btn-sm ${changed ? 'btn-primary' : 'btn-secondary'}`}
          onClick={onSave}
          disabled={saving || (!changed && !saved)}
          style={{ flexShrink: 0 }}
        >
          {saving ? <span className="spinner spinner-sm" /> : saved && !changed ? '✓ Saved' : 'Save'}
        </button>
      </div>
    </div>
  )
}
