import { useEffect, useState } from 'react'
import { Download, ExternalLink, FolderSearch } from 'lucide-react'
import type { FileRecord } from '../../shared/types'
import { unwrap } from '../lib/api'
import { useToast } from '../lib/toast'
import { Modal } from './ui'
import { formatBytes, formatDateTime } from '../lib/format'

export function FilePreviewModal({ record, onClose }: { record: FileRecord; onClose: () => void }) {
  const toast = useToast()
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const canInline = record.mime.startsWith('image/') || record.mime === 'application/pdf'

  useEffect(() => {
    if (!canInline) {
      setLoading(false)
      return
    }
    let alive = true
    unwrap(window.api.previewFile(record.id))
      .then((dataUrl) => alive && setUrl(dataUrl))
      .catch((err) => alive && setError(err instanceof Error ? err.message : String(err)))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [record.id, canInline])

  return (
    <Modal
      title={record.originalName}
      size="wide"
      onClose={onClose}
      footer={
        <>
          <button
            className="btn"
            onClick={() =>
              unwrap(window.api.revealFile(record.id)).catch((error) => toast.fail(error))
            }
          >
            <FolderSearch size={15} /> 在文件夹中显示
          </button>
          <button
            className="btn btn-primary"
            onClick={() =>
              unwrap(window.api.openFile(record.id)).catch((error) => toast.fail(error))
            }
          >
            <ExternalLink size={15} /> 用系统程序打开
          </button>
        </>
      }
    >
      <div className="preview-box">
        {loading ? (
          <span className="muted small">正在加载预览…</span>
        ) : error ? (
          <div className="empty">
            <strong>无法预览</strong>
            <p>{error}</p>
          </div>
        ) : url && record.mime.startsWith('image/') ? (
          <img src={url} alt={record.originalName} />
        ) : url && record.mime === 'application/pdf' ? (
          <iframe src={url} title={record.originalName} />
        ) : (
          <div className="empty">
            <strong>该类型暂不支持内嵌预览</strong>
            <p>可以点击下方按钮用系统默认程序打开。</p>
          </div>
        )}
      </div>

      <dl className="kv" style={{ marginTop: 16 }}>
        <dt>分类</dt>
        <dd>{record.category}</dd>
        <dt>大小</dt>
        <dd>{formatBytes(record.size)}</dd>
        <dt>加入时间</dt>
        <dd>{formatDateTime(record.createdAt)}</dd>
        <dt>存放位置</dt>
        <dd className="small" style={{ wordBreak: 'break-all' }}>
          {record.relPath}
        </dd>
        {record.tags.length ? (
          <>
            <dt>标签</dt>
            <dd>
              <span className="chips">
                {record.tags.map((tag) => (
                  <span className="chip" key={tag}>
                    {tag}
                  </span>
                ))}
              </span>
            </dd>
          </>
        ) : null}
        {record.note ? (
          <>
            <dt>备注</dt>
            <dd style={{ whiteSpace: 'pre-wrap' }}>{record.note}</dd>
          </>
        ) : null}
      </dl>

      {!canInline ? null : (
        <p className="small muted" style={{ marginBottom: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
          <Download size={13} /> 预览读取的是资料库内的副本
        </p>
      )}
    </Modal>
  )
}
