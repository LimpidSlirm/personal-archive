import { useState, type DragEvent } from 'react'
import { FilePlus2, FolderOpen, Trash2, UploadCloud } from 'lucide-react'
import type { FileCategory } from '../../shared/types'
import { useArchive } from '../lib/archive'
import { useToast } from '../lib/toast'
import { Modal, Field, Select, TextArea, TagsEditor } from './ui'

export function FilePickerModal({
  onClose,
  defaultCategory = '其他',
}: {
  onClose: () => void
  defaultCategory?: FileCategory
}) {
  const { addFiles, data } = useArchive()
  const toast = useToast()
  const categories = data.library.fileCategories
  const [paths, setPaths] = useState<string[]>([])
  const [category, setCategory] = useState<FileCategory>(
    categories.includes(defaultCategory) ? defaultCategory : categories[0] ?? '其他',
  )
  const [tags, setTags] = useState<string[]>([])
  const [note, setNote] = useState('')
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState(false)

  const pick = async () => {
    try {
      const selected = await window.api.pickFiles().then((result) => {
        if (!result.ok) throw new Error(result.error)
        return result.data
      })
      setPaths((current) => [...new Set([...current, ...selected])])
    } catch (error) {
      toast.fail(error)
    }
  }

  const drop = (event: DragEvent) => {
    event.preventDefault()
    setDragging(false)
    const dropped = Array.from(event.dataTransfer.files)
      .map((file) => {
        try {
          return window.api.getFilePath(file)
        } catch {
          return ''
        }
      })
      .filter(Boolean)
    if (dropped.length) setPaths((current) => [...new Set([...current, ...dropped])])
  }

  const submit = async () => {
    if (paths.length === 0) return
    setBusy(true)
    try {
      await addFiles(paths, { category, tags, note: note.trim() })
      toast.notify(`已加入 ${paths.length} 个文件`)
      onClose()
    } catch (error) {
      toast.fail(error)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title="添加文件到资料库"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            取消
          </button>
          <button className="btn btn-primary" disabled={busy || paths.length === 0} onClick={submit}>
            {busy ? '正在复制…' : `加入资料库${paths.length ? ` (${paths.length})` : ''}`}
          </button>
        </>
      }
    >
      <div
        className={dragging ? 'dropzone over' : 'dropzone'}
        onDragOver={(event) => {
          event.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={drop}
      >
        <UploadCloud size={26} style={{ marginBottom: 6 }} />
        <div>把文件拖到这里，或点击下面的按钮选择</div>
        <div className="small" style={{ marginTop: 2 }}>
          文件会被复制进资料库的 files 文件夹，原文件可随意移动或删除
        </div>
        <button className="btn" style={{ marginTop: 10 }} onClick={pick} type="button">
          <FolderOpen size={15} /> 选择文件
        </button>
      </div>

      {paths.length > 0 ? (
        <div className="card" style={{ marginTop: 14 }}>
          <div className="list">
            {paths.map((item) => (
              <div className="list-row" key={item}>
                <FilePlus2 size={16} style={{ marginTop: 3, color: 'var(--muted)' }} />
                <div className="grow">
                  <div style={{ fontSize: 13, wordBreak: 'break-all' }}>{item}</div>
                </div>
                <button
                  className="icon-btn"
                  title="移除"
                  onClick={() => setPaths((current) => current.filter((path) => path !== item))}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="form-grid" style={{ marginTop: 16 }}>
        <Field label="分类">
          <Select
            value={category}
            onChange={(value) => setCategory(value)}
            options={categories.map((value) => ({ value, label: value }))}
          />
        </Field>
        <Field label="标签">
          <TagsEditor tags={tags} onChange={setTags} />
        </Field>
        <Field label="备注" full>
          <TextArea value={note} onChange={setNote} rows={2} placeholder="例如：2024 年三好学生证书扫描件" />
        </Field>
      </div>
    </Modal>
  )
}
