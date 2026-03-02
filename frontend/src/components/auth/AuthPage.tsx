import { useState } from 'react'
import { authApi } from '../../lib/api'
import { saveAuth } from '../../lib/auth'
import type { AuthState } from '../../lib/types'

interface Props {
  onAuth: (state: AuthState) => void
}

export function AuthPage({ onAuth }: Props) {
  const [tab, setTab] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [tenantName, setTenantName] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      let token: string
      if (tab === 'register') {
        const res = await authApi.register({ tenant_name: tenantName, email, password })
        token = res.access_token
      } else {
        const res = await authApi.login({ email, password })
        token = res.access_token
      }
      const state = saveAuth(token)
      onAuth(state)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Authentication failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-logo">
          <div className="logo-icon" style={{ margin: '0 auto 12px', width: 52, height: 52, fontSize: 26 }}>⬡</div>
          <h1>ContextFlow</h1>
          <p>Intelligent Document Processing Platform</p>
        </div>

        <div className="auth-tabs">
          <button className={`auth-tab ${tab === 'login' ? 'active' : ''}`} onClick={() => setTab('login')}>
            Sign In
          </button>
          <button className={`auth-tab ${tab === 'register' ? 'active' : ''}`} onClick={() => setTab('register')}>
            Create Account
          </button>
        </div>

        {error && (
          <div className="alert alert-error mb-4">
            <span>⚠</span> {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {tab === 'register' && (
            <div className="form-group">
              <label className="form-label">Organization Name</label>
              <input
                className="input"
                type="text"
                placeholder="Acme Corp"
                value={tenantName}
                onChange={e => setTenantName(e.target.value)}
                required
                minLength={2}
              />
            </div>
          )}
          <div className="form-group">
            <label className="form-label">Work Email</label>
            <input
              className="input"
              type="email"
              placeholder="you@company.com"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
            />
          </div>
          <div className="form-group">
            <label className="form-label">Password</label>
            <input
              className="input"
              type="password"
              placeholder={tab === 'register' ? 'Min 8 characters' : 'Your password'}
              value={password}
              onChange={e => setPassword(e.target.value)}
              required
              minLength={tab === 'register' ? 8 : 1}
            />
          </div>
          <button className="btn btn-primary btn-lg w-full" type="submit" disabled={loading} style={{ justifyContent: 'center', marginTop: 4 }}>
            {loading ? <><span className="spinner spinner-sm" /> {tab === 'register' ? 'Creating account…' : 'Signing in…'}</> : tab === 'register' ? 'Create Account & Start Free Trial' : 'Sign In'}
          </button>
        </form>

        {tab === 'login' && (
          <p style={{ textAlign: 'center', marginTop: 16, fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
            No account?{' '}
            <button className="btn-ghost" style={{ display: 'inline', background: 'none', border: 'none', color: 'var(--blue-400)', cursor: 'pointer', fontSize: 'inherit', padding: 0 }} onClick={() => setTab('register')}>
              Sign up for free
            </button>
          </p>
        )}
      </div>
    </div>
  )
}
