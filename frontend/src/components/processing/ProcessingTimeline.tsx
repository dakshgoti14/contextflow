import { useEffect, useRef, useState } from 'react'
import { ProgressSocket } from '../../lib/ws'
import type { ProgressEvent } from '../../lib/types'

interface Props {
  tenantId: string
  documentId: string
  runId?: string
}

const AGENT_LABELS: Record<string, string> = {
  document_classification: 'Classification',
  vision_extraction: 'Vision Extraction',
  validation: 'Validation',
  pii_detection_masking: 'PII Detection',
  compliance_analysis: 'Compliance',
  summarization: 'Summarization',
  rag_index: 'RAG Indexing',
  pipeline: 'Pipeline',
}

export function ProcessingTimeline({ tenantId, documentId, runId }: Props) {
  const [events, setEvents] = useState<ProgressEvent[]>([])
  const [connected, setConnected] = useState(false)
  const socketRef = useRef<ProgressSocket | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!tenantId || !documentId) return
    setEvents([])

    const sock = new ProgressSocket(
      tenantId,
      documentId,
      (ev) => setEvents(prev => [...prev.slice(-300), ev]),
      () => setConnected(false),
    )
    sock.connect()
    setConnected(true)
    socketRef.current = sock

    return () => { sock.close(); socketRef.current = null }
  }, [tenantId, documentId])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [events.length])

  const latestByStep: Record<string, ProgressEvent> = {}
  for (const ev of events) { latestByStep[ev.step] = ev }

  const steps = Object.keys(latestByStep).filter(s => s !== 'pipeline')
  const pipelineEv = latestByStep['pipeline']
  const overallProgress = pipelineEv?.progress ?? (events.length > 0 ? (Object.values(latestByStep).filter(e => e.status === 'completed').length / Math.max(1, steps.length)) : 0)
  const pipelineDone = pipelineEv?.status === 'completed'
  const pipelineFailed = pipelineEv?.status === 'failed' || Object.values(latestByStep).some(e => e.status === 'failed')

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
        <div style={{ fontWeight: 600, fontSize: '0.9375rem' }}>Processing Timeline</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: 'auto' }}>
          {connected && <><div className="pulse-dot blue" /><span className="text-xs text-muted">Live</span></>}
          {runId && <span className="text-xs text-muted">Run {runId.slice(0, 8)}…</span>}
        </div>
      </div>

      {/* Overall progress */}
      {events.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
            <span className="text-xs text-muted">
              {pipelineDone ? 'Pipeline complete' : pipelineFailed ? 'Pipeline failed' : 'Processing…'}
            </span>
            <span className="text-xs text-muted">{Math.round(overallProgress * 100)}%</span>
          </div>
          <div className="progress-bar">
            <div
              className={`progress-fill ${pipelineDone ? 'success' : pipelineFailed ? 'error' : ''}`}
              style={{ width: `${Math.round(overallProgress * 100)}%` }}
            />
          </div>
        </div>
      )}

      {/* Agent steps */}
      {steps.length > 0 && (
        <div className="timeline">
          {steps.map(step => {
            const ev = latestByStep[step]
            const dotClass = ev.status === 'completed' ? 'completed' : ev.status === 'failed' ? 'failed' : ev.status === 'started' ? 'started' : 'pending'
            return (
              <div key={step} className="timeline-item">
                <div className={`timeline-dot ${dotClass}`}>
                  {ev.status === 'completed' ? '✓' : ev.status === 'failed' ? '✕' : ev.status === 'started' ? '⟳' : '·'}
                </div>
                <div className="timeline-content">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="timeline-title">{AGENT_LABELS[step] ?? step}</span>
                    <span className={`badge badge-${ev.status === 'completed' ? 'completed' : ev.status === 'failed' ? 'failed' : ev.status === 'started' ? 'processing' : 'queued'}`} style={{ fontSize: '0.6875rem' }}>
                      {ev.status}
                    </span>
                    {typeof ev.progress === 'number' && ev.status !== 'completed' && (
                      <span className="text-xs text-muted">{Math.round(ev.progress * 100)}%</span>
                    )}
                    {ev.meta?.latency_ms != null && (
                      <span className="text-xs text-muted" style={{ marginLeft: 'auto' }}>{ev.meta.latency_ms as number}ms</span>
                    )}
                  </div>
                  {ev.message && <div className="timeline-message">{ev.message}</div>}
                  <div className="timeline-meta">{new Date(ev.timestamp).toLocaleTimeString()}</div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Raw events log */}
      {events.length > 0 && (
        <details style={{ marginTop: 16 }}>
          <summary className="text-xs text-muted" style={{ cursor: 'pointer', userSelect: 'none' }}>
            Raw event log ({events.length} events)
          </summary>
          <div style={{ marginTop: 8, maxHeight: 200, overflowY: 'auto', background: 'var(--bg-overlay)', borderRadius: 'var(--radius-md)', padding: 10 }}>
            {events.map((ev, i) => (
              <div key={i} style={{ fontSize: '0.6875rem', fontFamily: 'monospace', padding: '2px 0', borderBottom: '1px solid var(--border-default)', color: 'var(--text-muted)' }}>
                <span style={{ color: 'var(--gray-500)' }}>{new Date(ev.timestamp).toLocaleTimeString()}</span>{' '}
                <span style={{ color: 'var(--blue-400)', fontWeight: 600 }}>{ev.step}</span>{' '}
                <span style={{ color: ev.status === 'failed' ? 'var(--rose-400)' : ev.status === 'completed' ? 'var(--emerald-400)' : 'var(--text-secondary)' }}>{ev.status}</span>
                {ev.message && <span style={{ color: 'var(--rose-400)' }}> · {ev.message}</span>}
              </div>
            ))}
            <div ref={bottomRef} />
          </div>
        </details>
      )}

      {events.length === 0 && (
        <div className="empty-state" style={{ padding: '28px 0' }}>
          <div className="empty-state-icon" style={{ fontSize: '1.5rem' }}>⏱</div>
          <div className="empty-state-title">Waiting for events</div>
          <div className="empty-state-desc">Upload a document to see the real-time pipeline</div>
        </div>
      )}
    </div>
  )
}
