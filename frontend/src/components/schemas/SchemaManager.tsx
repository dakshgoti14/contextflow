import { useEffect, useState } from 'react'
import { schemasApi } from '../../lib/api'
import type { SchemaOut } from '../../lib/types'

interface Props { token: string }

export function SchemaManager({ token }: Props) {
  const [schemas, setSchemas] = useState<SchemaOut[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<SchemaOut | null>(null)

  // Propose form
  const [docType, setDocType] = useState('')
  const [sampleText, setSampleText] = useState('')
  const [proposing, setProposing] = useState(false)
  const [proposed, setProposed] = useState<{ doc_type: string; proposed_schema: Record<string, unknown> } | null>(null)
  const [approving, setApproving] = useState(false)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  async function loadSchemas() {
    setLoading(true); setError(null)
    try { setSchemas(await schemasApi.list(token)) }
    catch (e: any) { setError(e.message) }
    finally { setLoading(false) }
  }

  async function propose() {
    if (!docType.trim()) return
    setProposing(true); setProposed(null); setError(null)
    try { setProposed(await schemasApi.propose(token, docType.trim(), sampleText || undefined)) }
    catch (e: any) { setError(e.message) }
    finally { setProposing(false) }
  }

  async function approve() {
    if (!proposed) return
    setApproving(true); setError(null)
    try {
      const s = await schemasApi.approve(token, proposed.doc_type, proposed.proposed_schema)
      setSuccessMsg(`Schema "${s.doc_type}" v${s.version} approved and saved.`)
      setProposed(null); setDocType(''); setSampleText('')
      await loadSchemas()
    } catch (e: any) { setError(e.message) }
    finally { setApproving(false) }
  }

  useEffect(() => { loadSchemas() }, [token])

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '280px 1fr', gap: 16, alignItems: 'start' }}>
      {/* Schema list */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--border-default)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div className="card-title">Active Schemas</div>
          <button className="btn btn-ghost btn-sm" onClick={loadSchemas} disabled={loading}>
            {loading ? <span className="spinner spinner-sm" /> : '↻'}
          </button>
        </div>
        {schemas.length === 0 && !loading ? (
          <div className="empty-state" style={{ padding: 28 }}>
            <div className="empty-state-icon" style={{ fontSize: '1.5rem' }}>⬡</div>
            <div className="empty-state-title">No schemas yet</div>
            <div className="empty-state-desc">Propose a schema to get started</div>
          </div>
        ) : (
          <div>
            {schemas.map(s => (
              <div
                key={s.id}
                onClick={() => setSelected(s)}
                style={{
                  padding: '12px 16px', cursor: 'pointer',
                  borderBottom: '1px solid var(--border-default)',
                  background: selected?.id === s.id ? 'rgba(59,130,246,0.08)' : 'transparent',
                  borderLeft: selected?.id === s.id ? '3px solid var(--blue-500)' : '3px solid transparent',
                }}
              >
                <div style={{ fontWeight: 600, fontSize: '0.875rem', marginBottom: 4 }}>{s.doc_type}</div>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <span className="badge badge-info">v{s.version}</span>
                  {s.is_active && <span className="badge badge-success">active</span>}
                  <span className="text-xs text-muted" style={{ marginLeft: 'auto' }}>
                    {Object.keys((s.json_schema as any).properties ?? {}).length} fields
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Right panel */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* Propose form */}
        <div className="card">
          <h3 style={{ marginBottom: 4 }}>Propose New Schema</h3>
          <p style={{ fontSize: '0.8125rem', color: 'var(--text-muted)', marginBottom: 20 }}>
            The AI will analyze your document type and optional sample text to propose a structured JSON Schema. You can review and approve it before it goes live.
          </p>

          {error && (
            <div className="alert alert-error mb-4">
              <span>⚠</span> {error}
              <button onClick={() => setError(null)} style={{ marginLeft: 'auto', background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }}>✕</button>
            </div>
          )}
          {successMsg && (
            <div className="alert alert-success mb-4">
              <span>✓</span> {successMsg}
              <button onClick={() => setSuccessMsg(null)} style={{ marginLeft: 'auto', background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }}>✕</button>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="form-group">
              <label className="form-label">Document Type *</label>
              <input
                className="input"
                value={docType}
                onChange={e => setDocType(e.target.value)}
                placeholder="e.g. invoice, contract, purchase_order"
              />
            </div>
            <div className="form-group">
              <label className="form-label">Sample Document Text (optional)</label>
              <textarea
                className="textarea"
                value={sampleText}
                onChange={e => setSampleText(e.target.value)}
                placeholder="Paste a sample of the document text to help the AI understand its structure…"
                style={{ minHeight: 100 }}
              />
            </div>
            <div>
              <button
                className="btn btn-primary"
                onClick={propose}
                disabled={proposing || !docType.trim()}
              >
                {proposing ? <><span className="spinner spinner-sm" /> Proposing schema…</> : '⬡ Generate Schema with AI'}
              </button>
            </div>
          </div>

          {/* Proposed schema preview */}
          {proposed && (
            <div style={{ marginTop: 20, borderTop: '1px solid var(--border-default)', paddingTop: 20 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <div>
                  <div style={{ fontWeight: 600 }}>Proposed Schema — {proposed.doc_type}</div>
                  <div className="text-xs text-muted mt-1">
                    Review the AI-generated schema below and approve to save it.
                  </div>
                </div>
                <button
                  className="btn btn-primary"
                  onClick={approve}
                  disabled={approving}
                >
                  {approving ? <><span className="spinner spinner-sm" /> Saving…</> : '✓ Approve & Save'}
                </button>
              </div>
              <pre style={{
                background: 'var(--bg-overlay)', borderRadius: 'var(--radius-md)',
                padding: 16, overflowX: 'auto', fontSize: '0.8125rem',
                fontFamily: 'monospace', color: 'var(--text-secondary)',
                maxHeight: 400, overflowY: 'auto', border: '1px solid var(--border-default)',
              }}>
                {JSON.stringify(proposed.proposed_schema, null, 2)}
              </pre>
            </div>
          )}
        </div>

        {/* Selected schema detail */}
        {selected && (
          <div className="card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
              <h3 style={{ flex: 1 }}>{selected.doc_type}</h3>
              <span className="badge badge-info">v{selected.version}</span>
              <span className="badge badge-success">active</span>
            </div>
            <div style={{ marginBottom: 12 }}>
              <div className="text-xs text-muted" style={{ marginBottom: 8, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                Fields ({Object.keys((selected.json_schema as any).properties ?? {}).length})
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {Object.entries((selected.json_schema as any).properties ?? {}).map(([key, def]: [string, any]) => (
                  <div key={key} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '8px 12px', background: 'var(--bg-elevated)', borderRadius: 'var(--radius-md)' }}>
                    <span style={{ fontWeight: 700, fontFamily: 'monospace', fontSize: '0.8125rem', color: 'var(--blue-400)', minWidth: 140 }}>{key}</span>
                    <span className="badge badge-info" style={{ fontSize: '0.6875rem', flexShrink: 0 }}>{def.type ?? 'any'}</span>
                    <span style={{ fontSize: '0.8125rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>{def.description ?? ''}</span>
                  </div>
                ))}
              </div>
            </div>
            <details>
              <summary className="text-xs text-muted" style={{ cursor: 'pointer' }}>Raw JSON Schema</summary>
              <pre style={{ marginTop: 10, background: 'var(--bg-overlay)', borderRadius: 'var(--radius-md)', padding: 14, fontSize: '0.75rem', fontFamily: 'monospace', color: 'var(--text-secondary)', overflowX: 'auto', maxHeight: 300, overflowY: 'auto' }}>
                {JSON.stringify(selected.json_schema, null, 2)}
              </pre>
            </details>
          </div>
        )}
      </div>
    </div>
  )
}
