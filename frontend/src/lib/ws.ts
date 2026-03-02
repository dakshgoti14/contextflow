// ────────────────────────────────────────────────
// ContextFlow — WebSocket Manager
// ────────────────────────────────────────────────

import type { ProgressEvent } from './types'

const WS_BASE = 'ws://localhost:8000'

export class ProgressSocket {
  #tenantId: string
  #documentId: string
  #onEvent: (ev: ProgressEvent) => void
  #onClose?: () => void
  #ws: WebSocket | null = null
  #reconnectTimer: ReturnType<typeof setTimeout> | null = null
  #closed = false

  constructor(
    tenantId: string,
    documentId: string,
    onEvent: (ev: ProgressEvent) => void,
    onClose?: () => void,
  ) {
    this.#tenantId = tenantId
    this.#documentId = documentId
    this.#onEvent = onEvent
    this.#onClose = onClose
  }

  connect(): void {
    this.#closed = false
    this.#open()
  }

  #open(): void {
    if (this.#closed) return
    const url = `${WS_BASE}/ws/progress/${this.#tenantId}/${this.#documentId}`
    const ws = new WebSocket(url)

    ws.onmessage = (msg) => {
      try {
        const ev = JSON.parse(msg.data as string) as ProgressEvent
        this.#onEvent(ev)
      } catch { /* ignore parse errors */ }
    }

    ws.onclose = () => {
      if (!this.#closed) {
        this.#reconnectTimer = setTimeout(() => this.#open(), 2000)
      }
      this.#onClose?.()
    }

    ws.onerror = () => ws.close()
    this.#ws = ws
  }

  close(): void {
    this.#closed = true
    if (this.#reconnectTimer) clearTimeout(this.#reconnectTimer)
    this.#ws?.close()
    this.#ws = null
  }
}
