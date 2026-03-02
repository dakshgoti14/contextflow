import { useEffect, useRef, useState } from 'react'
import { documentsApi, searchApi } from '../../lib/api'
import type { Citation, DocumentOut } from '../../lib/types'

interface Message {
  role: 'user' | 'assistant'
  text: string
  citations?: Citation[]
}

interface Props {
  token: string
}

const WELCOME_ALL = 'Hello! I can answer questions across all your processed documents using semantic search. Ask me anything about your document corpus.'

export function SearchChat({ token }: Props) {
  const [messages, setMessages] = useState<Message[]>([{ role: 'assistant', text: WELCOME_ALL }])
  const [query, setQuery] = useState('')
  const [docType, setDocType] = useState('')
  const [loading, setLoading] = useState(false)
  const [documents, setDocuments] = useState<DocumentOut[]>([])
  const [selectedDocId, setSelectedDocId] = useState('')
  const [docsPending, setDocsPending] = useState(true)

  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    documentsApi.list(token)
      .then(docs => {
        const ready = docs.filter(d => d.status === 'completed' || d.status === 'needs_review')
        setDocuments(ready)
      })
      .catch(() => {})
      .finally(() => setDocsPending(false))
  }, [token])

  function handleDocSelect(docId: string) {
    setSelectedDocId(docId)
    setDocType('')
    const doc = documents.find(d => d.id === docId)
    if (doc) {
      setMessages([{
        role: 'assistant',
        text: `I'll answer questions specifically from "${doc.filename}". Ask me anything about this document.`,
      }])
    } else {
      setMessages([{ role: 'assistant', text: WELCOME_ALL }])
    }
  }

  async function sendMessage() {
    const q = query.trim()
    if (!q || loading) return
    setQuery('')

    setMessages(prev => [...prev, { role: 'user', text: q }])
    setLoading(true)

    try {
      const resp = await searchApi.query(token, q, docType || undefined, 8, selectedDocId || undefined)
      setMessages(prev => [
        ...prev,
        { role: 'assistant', text: resp.answer, citations: resp.citations },
      ])
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Search failed'
      setMessages(prev => [...prev, { role: 'assistant', text: `⚠ Error: ${msg}` }])
    } finally {
      setLoading(false)
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50)
    }
  }

  function handleKey(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage() }
  }

  const selectedDoc = documents.find(d => d.id === selectedDocId)

  // ── Document selection screen (shown when 2+ docs and none selected yet) ──
  const showDocPicker = !docsPending && documents.length >= 2 && !selectedDocId

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 130px)', background: 'var(--bg-surface)', border: '1px solid var(--border-default)', borderRadius: 'var(--radius-lg)', overflow: 'hidden' }}>

      {/* Header */}
      <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border-default)', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontWeight: 600, fontSize: '0.9375rem' }}>AI Document Search</div>
          <div className="text-xs text-muted">
            {selectedDoc
              ? `Scoped to: ${selectedDoc.filename}`
              : 'RAG-powered semantic search across all indexed documents'}
          </div>
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {documents.length > 0 && (
            <>
              <label className="text-xs text-muted">Document:</label>
              <select
                className="input"
                style={{ width: 210, padding: '5px 10px', fontSize: '0.8125rem' }}
                value={selectedDocId}
                onChange={e => handleDocSelect(e.target.value)}
              >
                <option value="">All documents</option>
                {documents.map(doc => (
                  <option key={doc.id} value={doc.id}>
                    {doc.filename.length > 32 ? doc.filename.slice(0, 29) + '…' : doc.filename}
                    {doc.doc_type ? ` (${doc.doc_type})` : ''}
                  </option>
                ))}
              </select>
            </>
          )}
          {!selectedDocId && (
            <>
              <label className="text-xs text-muted">Filter by type:</label>
              <input
                className="input"
                style={{ width: 130, padding: '5px 10px', fontSize: '0.8125rem' }}
                value={docType}
                onChange={e => setDocType(e.target.value)}
                placeholder="e.g. invoice"
              />
            </>
          )}
        </div>
      </div>

      {/* Scoped-document banner */}
      {selectedDoc && (
        <div style={{ padding: '8px 20px', background: 'var(--bg-elevated)', borderBottom: '1px solid var(--border-default)', display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: '0.75rem', color: 'var(--color-primary)', fontWeight: 600 }}>⌕ Scoped</span>
          <span style={{ fontSize: '0.8125rem', fontWeight: 500 }}>{selectedDoc.filename}</span>
          {selectedDoc.doc_type && (
            <span className="badge" style={{ fontSize: '0.7rem' }}>{selectedDoc.doc_type}</span>
          )}
          <button
            className="btn btn-secondary btn-sm"
            style={{ marginLeft: 'auto', fontSize: '0.75rem', padding: '2px 10px' }}
            onClick={() => handleDocSelect('')}
          >
            × All documents
          </button>
        </div>
      )}

      {/* ── Document selection prompt (2+ docs, none chosen yet) ── */}
      {showDocPicker ? (
        <div style={{ flex: 1, overflowY: 'auto', padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ textAlign: 'center', marginBottom: 8 }}>
            <div style={{ fontSize: '1rem', fontWeight: 600, marginBottom: 6 }}>Which document do you want to chat about?</div>
            <div className="text-sm text-muted">Select a document to scope the conversation, or search across all.</div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 }}>
            {documents.map(doc => (
              <button
                key={doc.id}
                onClick={() => handleDocSelect(doc.id)}
                style={{
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border-default)',
                  borderRadius: 'var(--radius-md)',
                  padding: '14px 16px',
                  textAlign: 'left',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  transition: 'border-color 0.15s',
                }}
                onMouseEnter={e => (e.currentTarget.style.borderColor = 'var(--color-primary)')}
                onMouseLeave={e => (e.currentTarget.style.borderColor = 'var(--border-default)')}
              >
                <div style={{ fontSize: '1.25rem' }}>
                  {doc.doc_type === 'resume' ? '📄' : doc.doc_type === 'invoice' ? '🧾' : doc.doc_type === 'contract' ? '📝' : doc.doc_type === 'certificate' ? '🏅' : '📁'}
                </div>
                <div style={{ fontWeight: 600, fontSize: '0.875rem', wordBreak: 'break-word', color: 'var(--text-primary)' }}>{doc.filename}</div>
                {doc.doc_type && <span className="badge" style={{ fontSize: '0.7rem', width: 'fit-content', color: 'var(--text-primary)' }}>{doc.doc_type}</span>}
              </button>
            ))}
          </div>
          <div style={{ textAlign: 'center', marginTop: 4 }}>
            <button
              className="btn btn-secondary"
              onClick={() => { setSelectedDocId(''); setMessages([{ role: 'assistant', text: WELCOME_ALL }]); setDocsPending(false) }}
              style={{ fontSize: '0.8125rem' }}
            >
              Search across all {documents.length} documents
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Messages */}
          <div className="chat-messages" style={{ flex: 1, overflowY: 'auto', padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
            {messages.map((msg, i) => (
              <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: msg.role === 'user' ? 'flex-end' : 'flex-start', gap: 8 }}>
                <div className={`chat-msg ${msg.role}`} style={{ maxWidth: '82%' }}>
                  <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.65 }}>{msg.text}</div>
                </div>
                {msg.citations && msg.citations.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxWidth: '82%' }}>
                    <div className="text-xs text-muted">Sources:</div>
                    {msg.citations.map((c, ci) => (
                      <div key={ci} className="chat-citation">
                        <strong>[{ci + 1}]</strong> doc:{c.document_id.slice(0, 8)}…
                        {c.page != null && ` · page ${c.page}`}
                        {c.chunk_id && ` · ${c.chunk_id}`}
                        <div style={{ marginTop: 4, color: 'var(--text-secondary)', fontStyle: 'italic' }}>
                          "{c.snippet.slice(0, 160)}{c.snippet.length > 160 ? '…' : ''}"
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {loading && (
              <div style={{ display: 'flex', alignItems: 'flex-start' }}>
                <div className="chat-thinking">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="spinner spinner-sm" />
                    <span>Searching {selectedDoc ? `"${selectedDoc.filename}"` : 'documents'} and generating answer…</span>
                  </div>
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Suggested queries */}
          {messages.length === 1 && (
            <div style={{ padding: '0 20px 12px' }}>
              <div className="text-xs text-muted" style={{ marginBottom: 8 }}>Suggested queries:</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {(selectedDoc
                  ? ['Summarize this document', 'What are the key dates?', 'Who are the parties involved?', 'What are the main terms?']
                  : ['What invoices are over $10,000?', 'Summarize all contracts', 'Find documents with missing signatures', 'Show compliance risks']
                ).map(q => (
                  <button key={q} className="btn btn-secondary btn-sm" onClick={() => setQuery(q)} style={{ fontSize: '0.75rem' }}>
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Input */}
          <div style={{ padding: '12px 20px', borderTop: '1px solid var(--border-default)', display: 'flex', gap: 8, background: 'var(--bg-surface)' }}>
            <textarea
              className="input"
              style={{ resize: 'none', minHeight: 44, maxHeight: 120, lineHeight: 1.5, padding: '10px 12px' }}
              value={query}
              onChange={e => setQuery(e.target.value)}
              onKeyDown={handleKey}
              placeholder={selectedDoc
                ? `Ask about "${selectedDoc.filename}"… (Enter to send)`
                : 'Ask a question about your documents… (Enter to send)'}
              rows={1}
              disabled={loading}
            />
            <button
              className="btn btn-primary"
              onClick={sendMessage}
              disabled={loading || !query.trim()}
              style={{ flexShrink: 0, alignSelf: 'flex-end', height: 44 }}
            >
              {loading ? <span className="spinner spinner-sm" /> : '↑ Ask'}
            </button>
          </div>
        </>
      )}
    </div>
  )
}
