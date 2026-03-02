import { useEffect, useState } from 'react'
import { analyticsApi } from '../../lib/api'
import type { AnalyticsSummary } from '../../lib/types'

interface Props { token: string }

// Simple SVG bar chart
function BarChart({ data, color = 'var(--blue-500)' }: { data: { label: string; value: number }[]; color?: string }) {
  const max = Math.max(...data.map(d => d.value), 1)
  const h = 80
  const barW = Math.max(18, Math.min(40, 280 / Math.max(data.length, 1) - 6))

  if (data.length === 0) return <div className="empty-state" style={{ padding: 20 }}><div className="text-xs text-muted">No data</div></div>

  return (
    <svg viewBox={`0 0 ${data.length * (barW + 6)} ${h + 28}`} style={{ width: '100%', maxHeight: 120 }}>
      {data.map((d, i) => {
        const barH = Math.max(3, (d.value / max) * h)
        const x = i * (barW + 6)
        return (
          <g key={i}>
            <rect x={x} y={h - barH} width={barW} height={barH} rx={3} fill={color} opacity={0.85} className="chart-bar" />
            <text x={x + barW / 2} y={h + 14} textAnchor="middle" fontSize="9" fill="var(--text-muted)">{d.label}</text>
            <text x={x + barW / 2} y={h - barH - 4} textAnchor="middle" fontSize="9" fill="var(--text-secondary)">{d.value}</text>
          </g>
        )
      })}
    </svg>
  )
}

// Donut chart
function DonutChart({ segments }: { segments: { label: string; value: number; color: string }[] }) {
  const total = segments.reduce((a, s) => a + s.value, 0)
  if (total === 0) return <div className="text-xs text-muted text-center" style={{ padding: 20 }}>No data</div>
  const size = 100; const r = 36; const cx = size / 2; const cy = size / 2
  let angle = -90

  const slices = segments.filter(s => s.value > 0).map(seg => {
    const pct = seg.value / total
    const sweep = pct * 360
    const startAngle = angle
    angle += sweep
    return { ...seg, startAngle, sweep, pct }
  })

  function polarToCart(a: number, rad: number) {
    const r2 = (a * Math.PI) / 180
    return { x: cx + rad * Math.cos(r2), y: cy + rad * Math.sin(r2) }
  }

  function arcPath(startA: number, sweep: number) {
    const start = polarToCart(startA, r)
    const end = polarToCart(startA + sweep, r)
    const large = sweep > 180 ? 1 : 0
    return `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${large} 1 ${end.x} ${end.y} Z`
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
      <svg viewBox={`0 0 ${size} ${size}`} style={{ width: 100, flexShrink: 0 }}>
        <circle cx={cx} cy={cy} r={r} fill="var(--bg-overlay)" />
        {slices.map((s, i) => (
          <path key={i} d={arcPath(s.startAngle, s.sweep)} fill={s.color} opacity={0.85} />
        ))}
        <circle cx={cx} cy={cy} r={22} fill="var(--bg-surface)" />
        <text x={cx} y={cy + 4} textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--text-primary)">{total}</text>
      </svg>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
        {slices.map((s, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <div style={{ width: 10, height: 10, borderRadius: 2, background: s.color, flexShrink: 0 }} />
            <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{s.label}</span>
            <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-primary)', marginLeft: 'auto' }}>{s.value}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

const STATUS_COLORS: Record<string, string> = {
  completed: 'var(--emerald-500)',
  processing: 'var(--blue-500)',
  needs_review: 'var(--amber-500)',
  failed: 'var(--rose-500)',
  queued: 'var(--gray-500)',
  uploaded: 'var(--gray-500)',
}

export function AnalyticsDashboard({ token }: Props) {
  const [data, setData] = useState<AnalyticsSummary | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null)

  async function load() {
    setLoading(true); setError(null)
    try {
      const d = await analyticsApi.summary(token)
      setData(d); setLastRefresh(new Date())
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [token])

  if (loading && !data) return (
    <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}>
      <span className="spinner spinner-lg" />
    </div>
  )
  if (error) return <div className="alert alert-error"><span>⚠</span> {error}</div>
  if (!data) return null

  const throughputData = data.processing.throughput_7d.map(d => ({
    label: d.date.slice(5),
    value: d.count,
  }))

  const docTypeData = Object.entries(data.documents.by_doc_type).map(([k, v]) => ({
    label: k,
    value: v,
  }))

  const statusSegments = Object.entries(data.documents.by_status).map(([k, v]) => ({
    label: k.replace('_', ' '),
    value: v,
    color: STATUS_COLORS[k] ?? 'var(--gray-500)',
  }))

  const agentEntries = Object.entries(data.agents).sort((a, b) =>
    (b[1].avg_latency_ms ?? 0) - (a[1].avg_latency_ms ?? 0)
  )

  const totalAgentCalls = agentEntries.reduce((acc, [, a]) => acc + a.success + a.failed + a.skipped, 0)
  const totalFailed = agentEntries.reduce((acc, [, a]) => acc + a.failed, 0)
  const successRate = totalAgentCalls > 0 ? ((totalAgentCalls - totalFailed) / totalAgentCalls * 100).toFixed(1) : '—'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Top row: KPI cards */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <h3>Analytics Overview</h3>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {lastRefresh && <span className="text-xs text-muted">Updated {lastRefresh.toLocaleTimeString()}</span>}
          <button className="btn btn-ghost btn-sm" onClick={load} disabled={loading}>
            {loading ? <span className="spinner spinner-sm" /> : '↻ Refresh'}
          </button>
        </div>
      </div>

      <div className="stat-grid">
        <StatCard label="Total Documents" value={data.documents.total} icon="⬚" color="var(--blue-400)" />
        <StatCard label="Needs Review" value={data.documents.needs_review} icon="⚑" color="var(--amber-400)" />
        <StatCard label="Processing Runs" value={data.processing.total_runs} icon="⚙" color="var(--violet-400)" />
        <StatCard label="Avg Pipeline Time" value={data.processing.avg_latency_ms > 0 ? `${(data.processing.avg_latency_ms / 1000).toFixed(1)}s` : '—'} icon="⏱" color="var(--cyan-400)" />
        <StatCard label="Agent Success Rate" value={`${successRate}%`} icon="✓" color="var(--emerald-400)" />
        <StatCard label="Total AI Cost" value={`$${data.cost.total_usd.toFixed(4)}`} icon="$" color="var(--rose-400)" />
      </div>

      {/* Charts row */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        {/* Status distribution */}
        <div className="card">
          <div className="card-title" style={{ marginBottom: 14 }}>Document Status Distribution</div>
          <DonutChart segments={statusSegments} />
        </div>

        {/* 7-day throughput */}
        <div className="card">
          <div className="card-title" style={{ marginBottom: 14 }}>Upload Throughput — Last 7 Days</div>
          {throughputData.length > 0
            ? <BarChart data={throughputData} color="var(--blue-500)" />
            : <div className="text-xs text-muted">No uploads in last 7 days</div>
          }
        </div>
      </div>

      {/* Doc type distribution */}
      {docTypeData.length > 0 && (
        <div className="card">
          <div className="card-title" style={{ marginBottom: 14 }}>Document Types</div>
          <BarChart data={docTypeData} color="var(--violet-500)" />
        </div>
      )}

      {/* Agent performance table */}
      {agentEntries.length > 0 && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border-default)' }}>
            <div className="card-title">Agent Performance</div>
            <div className="text-xs text-muted mt-1">{totalAgentCalls} total runs · {agentEntries.length} agents</div>
          </div>
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>Agent</th>
                  <th>Success</th>
                  <th>Failed</th>
                  <th>Avg Latency</th>
                  <th>Total Cost</th>
                  <th>Success Rate</th>
                </tr>
              </thead>
              <tbody>
                {agentEntries.map(([name, stats]) => {
                  const total = stats.success + stats.failed + stats.skipped
                  const rate = total > 0 ? (stats.success / total * 100).toFixed(0) : '—'
                  return (
                    <tr key={name}>
                      <td className="text-primary" style={{ fontWeight: 600, fontSize: '0.8125rem' }}>{name.replace(/_/g, ' ')}</td>
                      <td><span className="badge badge-success">{stats.success}</span></td>
                      <td>{stats.failed > 0 ? <span className="badge badge-failed">{stats.failed}</span> : <span style={{ color: 'var(--text-muted)' }}>0</span>}</td>
                      <td style={{ fontFamily: 'monospace' }}>{stats.avg_latency_ms != null ? `${stats.avg_latency_ms}ms` : '—'}</td>
                      <td style={{ fontFamily: 'monospace' }}>{stats.cost_usd > 0 ? `$${stats.cost_usd.toFixed(4)}` : '—'}</td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div className="progress-bar" style={{ width: 60 }}>
                            <div className="progress-fill success" style={{ width: `${rate}%` }} />
                          </div>
                          <span style={{ fontSize: '0.75rem', fontFamily: 'monospace' }}>{rate}%</span>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

function StatCard({ label, value, icon, color }: { label: string; value: string | number; icon: string; color: string }) {
  return (
    <div className="card card-sm" style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
      <div style={{ width: 36, height: 36, borderRadius: 'var(--radius-md)', background: `${color}20`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, flexShrink: 0 }}>
        {icon}
      </div>
      <div>
        <div style={{ fontSize: '0.6875rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>{label}</div>
        <div style={{ fontSize: '1.375rem', fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--text-primary)', marginTop: 2 }}>{value}</div>
      </div>
    </div>
  )
}
