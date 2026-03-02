import type { AuthState } from '../../lib/types'


export type View =
  | 'documents' | 'upload' | 'review' | 'search' | 'analytics' | 'schemas'

interface NavItem {
  id: View
  label: string
  icon: string
  badge?: number
}

interface Props {
  auth: AuthState
  activeView: View
  onNavigate: (view: View) => void
  onLogout: () => void
  reviewCount?: number
  children: React.ReactNode
}

export function AppShell({ auth, activeView, onNavigate, onLogout, reviewCount, children }: Props) {
  const navItems: NavItem[] = [
    { id: 'documents', label: 'Documents', icon: '⬚' },
    { id: 'upload', label: 'Upload', icon: '↑' },
    { id: 'review', label: 'Review Queue', icon: '⚑', badge: reviewCount },
    { id: 'search', label: 'AI Search', icon: '⌕' },
    { id: 'analytics', label: 'Analytics', icon: '▦' },
    { id: 'schemas', label: 'Schemas', icon: '⬡' },
  ]

  const initials = (auth.tenantId.slice(0, 2)).toUpperCase()

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-logo">
          <div className="logo-mark">
            <div className="logo-icon">⬡</div>
            <div>
              <div className="logo-text">ContextFlow</div>
              <div className="logo-sub">Document Intelligence</div>
            </div>
          </div>
        </div>

        <nav className="sidebar-nav">
          <div className="nav-section-label">Workspace</div>
          {navItems.map(item => (
            <button
              key={item.id}
              className={`nav-item ${activeView === item.id ? 'active' : ''}`}
              onClick={() => onNavigate(item.id)}
            >
              <span className="nav-icon">{item.icon}</span>
              <span>{item.label}</span>
              {item.badge != null && item.badge > 0 && (
                <span className="nav-badge">{item.badge}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="tenant-pill" style={{ cursor: 'pointer' }} onClick={onLogout} title="Click to sign out">
            <div className="tenant-avatar">{initials}</div>
            <div className="tenant-info">
              <div className="tenant-name">{auth.tenantId.slice(0, 8)}…</div>
              <div className="tenant-role">{auth.role} · Sign out</div>
            </div>
          </div>
        </div>
      </aside>

      <main className="main-content">
        {children}
      </main>
    </div>
  )
}
