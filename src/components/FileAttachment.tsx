import { useState } from 'react'
import { Eye, Paperclip, UploadCloud, X } from 'lucide-react'
import type { FileCategory, FileRecord } from '../../shared/types'
import { useArchive } from '../lib/archive'
import { unwrap } from '../lib/api'
import { formatBytes } from '../lib/format'
import { FilePickerModal } from './FilePickerModal'

export function FileAttachment({
  value,
  onChange,
  onPreview,
  category = '证书',
  hint,
}: {
  value: string
  onChange: (fileId: string) => void
  onPreview?: (file: FileRecord) => void
  category?: FileCategory
  hint?: string
}) {
  const { data, fileMap } = useArchive()
  const [uploading, setUploading] = useState(false)
  const record = value ? fileMap.get(value) : undefined

  const preview = (file: FileRecord) => {
    if (onPreview) onPreview(file)
    else unwrap(window.api.openFile(file.id)).catch(() => undefined)
  }

  return (
    <div className="field full">
      <label>附件</label>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <select
          value={value}
          onChange={(event) => onChange(event.target.value)}
          style={{ flex: 1, minWidth: 200 }}
        >
          <option value="">未附加文件</option>
          {data.files.map((file) => (
            <option key={file.id} value={file.id}>
              {file.originalName}（{file.category} · {formatBytes(file.size)}）
            </option>
          ))}
        </select>
        <button className="btn" type="button" onClick={() => setUploading(true)}>
          <UploadCloud size={15} /> 上传
        </button>
        {record ? (
          <>
            <button className="btn" type="button" onClick={() => preview(record)}>
              <Eye size={15} /> 预览
            </button>
            <button className="icon-btn" type="button" title="取消附加" onClick={() => onChange('')}>
              <X size={15} />
            </button>
          </>
        ) : null}
      </div>
      <span className="small muted">
        {hint ?? (record ? record.relPath : '可以从文件库选择，也可以直接上传新文件')}
      </span>
      {!record && data.files.length === 0 ? (
        <span className="small muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <Paperclip size={12} /> 文件库还是空的，点「上传」添加第一个
        </span>
      ) : null}

      {uploading ? (
        <FilePickerModal
          defaultCategory={category}
          singleFile
          onFilesAdded={(files) => {
            const file = files[0]
            if (file) onChange(file.id)
          }}
          onClose={() => setUploading(false)}
        />
      ) : null}
    </div>
  )
}
