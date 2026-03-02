import { useRef, useState } from 'react'
import { documentsApi } from '../../lib/api'
import type { UploadResponse } from '../../lib/types'

interface Props {
  token: string
  onUploaded: (resp: UploadResponse) => void
}

const ACCEPTED = '.pdf,.png,.jpg,.jpeg,.tiff,.webp,.docx,.txt'
const MAX_MB = 50

export function UploadZone({ token, onUploaded }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  async function handleFile(file: File) {
    if (file.size > MAX_MB * 1024 * 1024) {
      setError(`File exceeds ${MAX_MB} MB limit`)
      return
    }
    setError(null)
    setSuccess(null)
    setUploading(true)
    setProgress(0)

    // Fake progress animation while uploading
    const interval = setInterval(() => setProgress(p => Math.min(p + 8, 88)), 120)
    try {
      const resp = await documentsApi.upload(token, file)
      clearInterval(interval)
      setProgress(100)
      setSuccess(`"${file.name}" uploaded. Processing pipeline started.`)
      onUploaded(resp)
      setTimeout(() => { setProgress(0); setSuccess(null) }, 4000)
    } catch (err) {
      clearInterval(interval)
      setError(err instanceof Error ? err.message : 'Upload failed')
      setProgress(0)
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault()
    setDragging(false)
    const file = e.dataTransfer.files?.[0]
    if (file) handleFile(file)
  }

  return (
    <div>
      <div
        className={`upload-zone ${dragging ? 'drag-over' : ''}`}
        onClick={() => !uploading && inputRef.current?.click()}
        onDragOver={e => { e.preventDefault(); setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED}
          onChange={e => { const f = e.target.files?.[0]; if (f) handleFile(f) }}
        />
        <div className="upload-icon">{uploading ? '⟳' : '⬆'}</div>
        <div className="upload-title">
          {uploading ? 'Uploading…' : 'Drop file here or click to browse'}
        </div>
        <div className="upload-hint">
          PDF, PNG, JPG, TIFF, DOCX, TXT · Max {MAX_MB} MB
        </div>
      </div>

      {progress > 0 && (
        <div style={{ marginTop: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
            <span className="text-xs text-muted">Uploading</span>
            <span className="text-xs text-muted">{progress}%</span>
          </div>
          <div className="progress-bar">
            <div className={`progress-fill ${progress === 100 ? 'success' : ''}`} style={{ width: `${progress}%` }} />
          </div>
        </div>
      )}

      {error && (
        <div className="alert alert-error mt-2">
          <span>⚠</span> {error}
        </div>
      )}

      {success && (
        <div className="alert alert-success mt-2">
          <span>✓</span> {success}
        </div>
      )}
    </div>
  )
}
