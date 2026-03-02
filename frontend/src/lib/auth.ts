// ────────────────────────────────────────────────
// ContextFlow — Auth Helpers
// ────────────────────────────────────────────────

import type { AuthState, Role, TokenPayload } from './types'

const LS_TOKEN = 'cf_token'

export function saveAuth(token: string): AuthState {
  localStorage.setItem(LS_TOKEN, token)
  return parseAuth(token)!
}

export function loadAuth(): AuthState | null {
  const token = localStorage.getItem(LS_TOKEN)
  if (!token) return null
  return parseAuth(token)
}

export function clearAuth(): void {
  localStorage.removeItem(LS_TOKEN)
}

export function parseAuth(token: string): AuthState | null {
  try {
    const payload = JSON.parse(atob(token.split('.')[1])) as TokenPayload
    if (payload.exp * 1000 < Date.now()) { clearAuth(); return null }
    return { token, userId: payload.sub, tenantId: payload.tid, role: payload.role as Role }
  } catch {
    return null
  }
}
