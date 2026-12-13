import { useEffect, useState } from 'react'
import { FileText, ImageOff, Loader2 } from 'lucide-react'
import type { FileRecord } from '../../shared/types'
import { unwrap } from '../lib/api'

const previewCache = new Map<string, string>()

export function useFilePreview(record: FileRecord | undefined, enabled: boolean): string | null {
  const [url, setUrl] = useState<string | null>(() => (record ? previewCache.get(record.id) ?? null : null))

  useEffect(() => {
    if (!record || !enabled || record.size > 24 * 1024 * 1024) return
    const cached = previewCache.get(record.id)
    if (cached) {
      setUrl(cached)
      return
    }
    let alive = true
    unwrap(window.api.previewFile(record.id))
      .then((dataUrl) => {
        previewCache.set(record.id, dataUrl)
        if (alive) setUrl(dataUrl)
      })
      .catch(() => {
        if (alive) setUrl(null)
      })
    return () => {
      alive = false
    }
  }, [record, enabled])

  return url
}

export function invalidatePreview(fileId: string): void {
  previewCache.delete(fileId)
}

export function FileThumb({ record }: { record: FileRecord }) {
  const isImage = record.mime.startsWith('image/')
  const url = useFilePreview(record, isImage)

  if (!isImage) {
    return (
      <div className="file-thumb">
        <div style={{ display: 'grid', justifyItems: 'center', gap: 6 }}>
          <FileText size={26} />
          <span className="ext">{(record.ext || 'file').replace('.', '')}</span>
        </div>
      </div>
    )
  }

  if (url) {
    return (
      <div className="file-thumb">
        <img src={url} alt={record.originalName} loading="lazy" />
      </div>
    )
  }

  return (
    <div className="file-thumb">
      {record.size > 24 * 1024 * 1024 ? <ImageOff size={24} /> : <Loader2 size={20} className="spin" />}
    </div>
  )
}
