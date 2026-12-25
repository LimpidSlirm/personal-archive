import { useMemo, useState, type DragEvent } from 'react'
import {
  Eye,
  FolderOpen,
  FolderSearch,
  Pencil,
  Plus,
  Search,
  Trash2,
  UploadCloud,
} from 'lucide-react'
import type { FileCategory, FileRecord } from '../../shared/types'
import { useArchive } from '../lib/archive'
import { useToast } from '../lib/toast'
import { formatBytes, formatDateTime } from '../lib/format'
import { unwrap } from '../lib/api'
import { FilePickerModal } from '../components/FilePickerModal'
import { FileThumb, invalidatePreview } from '../components/FileThumb'
import {
  ConfirmDialog,
  EmptyState,
  Field,
  Modal,
  PageHead,
  Select,
  TextArea,
  TagsEditor,
} from '../components/ui'
import { ExtraChips, ExtraFields, ExtraFilter, matchExtra, validateExtra } from '../components/ExtraFields'

export default function FilesPage({
  initialCategory,
  onOpenFile,
}: {
  initialCategory?: FileCategory
  onOpenFile: (file: FileRecord) => void
}) {
  const { data, updateFile, removeFile, addFiles } = useArchive()
  const toast = useToast()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<'all' | FileCategory>(initialCategory ?? 'all')
  const [tagFilter, setTagFilter] = useState('all')
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<FileRecord | null>(null)
  const [deleting, setDeleting] = useState<FileRecord | null>(null)
  const [dragging, setDragging] = useState(false)
  const [extraFilter, setExtraFilter] = useState('all')
  const fields = data.fieldDefs.files
  const categories = data.library.fileCategories

  const tags = useMemo(
    () => [...new Set(data.files.flatMap((file) => file.tags))].sort((a, b) => a.localeCompare(b, 'zh-CN')),
    [data.files],
  )

  const items = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return data.files
      .filter((file) => (category === 'all' ? true : file.category === category))
      .filter((file) => (tagFilter === 'all' ? true : file.tags.includes(tagFilter)))
      .filter((file) => matchExtra(file.extra, extraFilter))
      .filter((file) =>
        needle
          ? `${file.originalName} ${file.note} ${file.tags.join(' ')}`.toLowerCase().includes(needle)
          : true,
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }, [data.files, category, tagFilter, extraFilter, query])

  const totalSize = useMemo(() => items.reduce((sum, file) => sum + file.size, 0), [items])

  const handleDrop = async (event: DragEvent) => {
    event.preventDefault()
    setDragging(false)
    const paths = Array.from(event.dataTransfer.files)
      .map((file) => {
        try {
          return window.api.getFilePath(file)
        } catch {
          return ''
        }
      })
      .filter(Boolean)
    if (!paths.length) return
    try {
      const result = await addFiles(paths, { category: category === 'all' ? '其他' : category })
      if (result.duplicates.length > 0) {
        toast.notify(
          `已加入 ${result.files.length} 个文件，跳过 ${result.duplicates.length} 个重复文件`,
        )
      } else {
        toast.notify(`已加入 ${result.files.length} 个文件`)
      }
    } catch (error) {
      toast.fail(error)
    }
  }

  const openNative = (file: FileRecord) =>
    unwrap(window.api.openFile(file.id)).catch((error) => toast.fail(error))

  return (
    <div
      onDragOver={(event) => {
        event.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(event) => {
        if (event.currentTarget === event.target) setDragging(false)
      }}
      onDrop={handleDrop}
    >
      <PageHead
        title="文件库"
        description="证件照、证书、简历、照片等所有资料文件，统一存放在资料库文件夹中。"
        actions={
          <button className="btn btn-primary" onClick={() => setAdding(true)}>
            <Plus size={15} /> 添加文件
          </button>
        }
      />

      <div className="filter-bar">
        <input
          type="search"
          placeholder="搜索文件名、标签或备注…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <select value={category} onChange={(event) => setCategory(event.target.value as typeof category)}>
          <option value="all">全部分类（{data.files.length}）</option>
          {categories.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
        <ExtraFilter
          fields={fields}
          items={data.files.map((file) => file.extra)}
          value={extraFilter}
          onChange={setExtraFilter}
        />
        {tags.length ? (
          <select value={tagFilter} onChange={(event) => setTagFilter(event.target.value)}>
            <option value="all">全部标签</option>
            {tags.map((tag) => (
              <option key={tag} value={tag}>
                {tag}
              </option>
            ))}
          </select>
        ) : null}
        <span className="muted small" style={{ marginLeft: 'auto' }}>
          {items.length} 个文件 · {formatBytes(totalSize)}
        </span>
      </div>

      {dragging ? (
        <div className="dropzone over" style={{ marginBottom: 14 }}>
          <UploadCloud size={24} />
          <div>松手即可加入资料库</div>
        </div>
      ) : null}

      {items.length ? (
        <div className="file-grid">
          {items.map((file) => (
            <div className="file-card" key={file.id}>
              <div onClick={() => onOpenFile(file)}>
                <FileThumb record={file} />
              </div>
              <div className="file-body">
                <span className="file-name" title={file.originalName}>
                  {file.originalName}
                </span>
                <div className="file-meta">
                  <span>{file.category}</span>
                  <span>{formatBytes(file.size)}</span>
                </div>
                <div className="file-meta">
                  <span>{formatDateTime(file.createdAt)}</span>
                </div>
                {file.tags.length ? (
                  <div className="chips">
                    {file.tags.slice(0, 3).map((tag) => (
                      <span className="chip" key={tag}>
                        {tag}
                      </span>
                    ))}
                  </div>
                ) : null}
                <ExtraChips fields={fields} values={file.extra} onPreview={onOpenFile} />
              </div>
              <div className="row-actions">
                <button className="icon-btn" title="预览" onClick={() => onOpenFile(file)}>
                  <Eye size={14} />
                </button>
                <button className="icon-btn" title="用系统程序打开" onClick={() => openNative(file)}>
                  <FolderOpen size={14} />
                </button>
                <button
                  className="icon-btn"
                  title="在文件夹中显示"
                  onClick={() =>
                    unwrap(window.api.revealFile(file.id)).catch((error) => toast.fail(error))
                  }
                >
                  <FolderSearch size={14} />
                </button>
                <button className="icon-btn" title="编辑信息" onClick={() => setEditing(file)}>
                  <Pencil size={14} />
                </button>
                <button className="icon-btn" title="删除" onClick={() => setDeleting(file)}>
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="card">
          <EmptyState
            icon={<Search size={24} />}
            title={data.files.length ? '没有符合条件的文件' : '文件库还是空的'}
            hint={
              data.files.length
                ? '换个关键词、分类或标签试试。'
                : '把文件拖进这个页面，或点击右上角「添加文件」。文件会被复制到资料库文件夹中保存。'
            }
            action={
              <button className="btn btn-sm btn-primary" onClick={() => setAdding(true)}>
                添加文件
              </button>
            }
          />
        </div>
      )}

      {adding ? (
        <FilePickerModal
          defaultCategory={category === 'all' ? '其他' : category}
          onClose={() => setAdding(false)}
        />
      ) : null}

      {editing ? (
        <EditFileModal
          record={editing}
          onClose={() => setEditing(null)}
          onSave={async (input) => {
            try {
              await updateFile(input)
              invalidatePreview(editing.id)
              toast.notify('文件信息已更新')
              setEditing(null)
            } catch (error) {
              toast.fail(error)
            }
          }}
        />
      ) : null}

      {deleting ? (
        <ConfirmDialog
          title="删除文件"
          message={`确定从资料库删除「${deleting.originalName}」吗？资料库内的副本会被删除，关联的证件与荣誉附件会解除绑定。`}
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            try {
              await removeFile(deleting.id)
              invalidatePreview(deleting.id)
              toast.notify('文件已删除')
            } catch (error) {
              toast.fail(error)
            } finally {
              setDeleting(null)
            }
          }}
        />
      ) : null}
    </div>
  )
}

function EditFileModal({
  record,
  onClose,
  onSave,
}: {
  record: FileRecord
  onClose: () => void
  onSave: (input: {
    id: string
    category: FileCategory
    tags: string[]
    note: string
    extra: Record<string, string>
  }) => void
}) {
  const { data } = useArchive()
  const toast = useToast()
  const fields = data.fieldDefs.files
  const [category, setCategory] = useState<FileCategory>(record.category)
  const [tags, setTags] = useState<string[]>(record.tags)
  const [note, setNote] = useState(record.note)
  const [extra, setExtra] = useState(record.extra)

  return (
    <Modal
      title="编辑文件信息"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            取消
          </button>
          <button
            className="btn btn-primary"
            onClick={() => {
              const error = validateExtra(fields, extra)
              if (error) {
                toast.fail(new Error(error))
                return
              }
              onSave({ id: record.id, category, tags, note, extra })
            }}
          >
            保存
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="文件名" full>
          <div className="small muted" style={{ wordBreak: 'break-all' }}>
            {record.originalName}
          </div>
        </Field>
        <Field label="分类">
          <Select
            value={category}
            onChange={(value) => setCategory(value)}
            options={[
              ...data.library.fileCategories.map((value) => ({ value, label: value })),
              ...(data.library.fileCategories.includes(category) ? [] : [{ value: category, label: `${category}（已移除）` }]),
            ]}
          />
        </Field>
        <Field label="标签" full>
          <TagsEditor tags={tags} onChange={setTags} />
        </Field>
        <Field label="备注" full>
          <TextArea value={note} onChange={setNote} rows={3} />
        </Field>
        <ExtraFields fields={fields} values={extra} onChange={setExtra} />
      </div>
    </Modal>
  )
}
