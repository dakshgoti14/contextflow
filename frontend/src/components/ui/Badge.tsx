import type { DocumentStatus } from '../../lib/types'

type BadgeVariant = DocumentStatus | 'success' | 'error' | 'warning' | 'info' | 'pii' | 'standard' | string

export function Badge({ label, variant }: { label: string; variant?: BadgeVariant }) {
  const cls = variant ? `badge badge-${variant.replace(/_/g, '_')}` : 'badge'
  return <span className={cls}>{label}</span>
}

export function StatusBadge({ status }: { status: DocumentStatus | string }) {
  const labels: Record<string, string> = {
    uploaded: 'Uploaded', queued: 'Queued', processing: 'Processing',
    needs_review: 'Needs Review', completed: 'Completed', failed: 'Failed',
  }
  return <Badge label={labels[status] ?? status} variant={status} />
}

export function SensitivityBadge({ sensitivity }: { sensitivity?: string | null }) {
  if (!sensitivity) return null
  return <Badge label={sensitivity.toUpperCase()} variant={sensitivity === 'pii' ? 'pii' : 'standard'} />
}
