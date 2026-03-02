import { useEffect, useState } from 'react'
import { documentsApi } from '../../lib/api'
import type { DocumentOut } from '../../lib/types'
import { StatusBadge, SensitivityBadge } from '../ui/Badge'

interface Props {
  token: string
  selectedId?: string
  onSelect: (doc: DocumentOut) => void
  onDeleted?: (id: string) => void
  refreshKey?: number
}

export function DocumentList({ token, selectedId, onSelect, onDeleted, refreshKey }: Props) {
  const [docs, setDocs] = useState<DocumentOut[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Track which doc is pending delete confirmation
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  async function load() {
    setLoading(true)
    setError(null)
    try {
      const data = await documentsApi.list(token)
      setDocs(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load documents')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [token, refreshKey])

  async function handleDelete(e: React.MouseEvent, doc: DocumentOut) {
    e.stopPropagation()
    if (confirmId !== doc.id) {
      setConfirmId(doc.id)
      return
    }
    // Confirmed — delete
    setDeletingId(doc.id)
    setConfirmId(null)
    try {
      await documentsApi.delete(token, doc.id)
      setDocs(prev => prev.filter(d => d.id !== doc.id))
      onDeleted?.(doc.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete document')
    } finally {
      setDeletingId(null)
    }
  }

  function cancelConfirm(e: React.MouseEvent) {
    e.stopPropagation()
    setConfirmId(null)
  }

  function fmtDate(iso: string) {
    return new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  }

  return (
    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--border-default)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <div className="card-title">Documents</div>
          <div className="text-xs text-muted">{docs.length} total</div>
        </div>
        <button className="btn btn-ghost btn-sm" onClick={load} disabled={loading} title="Refresh">
          {loading ? <span className="spinner spinner-sm" /> : '↻'}
        </button>
      </div>

      {error && <div className="alert alert-error" style={{ margin: 12 }}><span>⚠</span> {error}</div>}

      {docs.length === 0 && !loading && (
        <div className="empty-state">
          <div className="empty-state-icon">⬚</div>
          <div className="empty-state-title">No documents yet</div>
          <div className="empty-state-desc">Upload your first document to begin processing</div>
        </div>
      )}

      <div style={{ overflowY: 'auto', maxHeight: 'calc(100vh - 220px)' }}>
        {docs.map(doc => (
          <div
            key={doc.id}
            onClick={() => { setConfirmId(null); onSelect(doc) }}
            style={{
              padding: '12px 16px',
              cursor: 'pointer',
              borderBottom: '1px solid var(--border-default)',
              background: selectedId === doc.id ? 'rgba(59,130,246,0.08)' : 'transparent',
              borderLeft: selectedId === doc.id ? '3px solid var(--blue-500)' : '3px solid transparent',
              transition: 'background 120ms',
              opacity: deletingId === doc.id ? 0.4 : 1,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <span style={{ fontSize: 16 }}>{fileIcon(doc.content_type)}</span>
              <span style={{ fontSize: '0.875rem', fontWeight: 600, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {doc.filename}
              </span>

              {/* Delete controls */}
              {confirmId === doc.id ? (
                <span style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }} onClick={e => e.stopPropagation()}>
                  <span style={{ fontSize: '0.6875rem', color: 'var(--text-muted)' }}>Delete?</span>
                  <button
                    className="btn btn-sm"
                    style={{ background: 'var(--red-500)', color: '#fff', border: 'none', padding: '2px 8px', fontSize: '0.6875rem' }}
                    onClick={e => handleDelete(e, doc)}
                    disabled={deletingId === doc.id}
                  >
                    Yes
                  </button>
                  <button
                    className="btn btn-ghost btn-sm"
                    style={{ padding: '2px 8px', fontSize: '0.6875rem' }}
                    onClick={cancelConfirm}
                  >
                    No
                  </button>
                </span>
              ) : (
                <button
                  className="btn btn-ghost btn-sm"
                  title="Delete document"
                  style={{ padding: '2px 6px', opacity: 0.5, flexShrink: 0 }}
                  onClick={e => handleDelete(e, doc)}
                  disabled={deletingId === doc.id}
                >
                  {deletingId === doc.id ? <span className="spinner spinner-sm" /> : '🗑'}
                </button>
              )}
            </div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              <StatusBadge status={doc.status} />
              {doc.doc_type && <span className="badge badge-info" style={{ fontSize: '0.6875rem' }}>{doc.doc_type}</span>}
              <SensitivityBadge sensitivity={doc.sensitivity} />
              <span style={{ marginLeft: 'auto', fontSize: '0.6875rem', color: 'var(--text-muted)' }}>{fmtDate(doc.created_at)}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function fileIcon(contentType: string): string {
  if (contentType.includes('pdf')) return '📄'
  if (contentType.startsWith('image/')) return '🖼'
  if (contentType.includes('word') || contentType.includes('docx')) return '📝'
  if (contentType.includes('text')) return '📃'
  return '📎'
}
