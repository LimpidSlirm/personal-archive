import { useMemo, useState } from 'react'
import { Layers, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import type { CustomRecord, FileRecord } from '../../shared/types'
import { useArchive } from '../lib/archive'
import { useToast } from '../lib/toast'
import { formatDate } from '../lib/format'
import { validateDateValues } from '../../shared/date'
import { newId } from '../lib/id'
import { DateInput } from '../components/DateInput'
import {
  ConfirmDialog,
  EmptyState,
  Field,
  Modal,
  PageHead,
  TextArea,
  TextInput,
} from '../components/ui'
import { ExtraChips, ExtraFields, ExtraFilter, matchExtra, validateExtra } from '../components/ExtraFields'
import type { Route } from '../App'

function blankRecord(moduleId: string): CustomRecord {
  return {
    id: '',
    moduleId,
    title: '',
    date: '',
    description: '',
    extra: {},
    createdAt: '',
    updatedAt: '',
  }
}

export default function CustomModulePage({
  moduleId,
  onOpenFile,
  navigate,
}: {
  moduleId: string
  onOpenFile: (file: FileRecord) => void
  navigate: (route: Route) => void
}) {
  const { data, saveRecord, removeRecord } = useArchive()
  const toast = useToast()
  const module = data.modules.find((item) => item.id === moduleId)
  const [editing, setEditing] = useState<CustomRecord | null>(null)
  const [deleting, setDeleting] = useState<CustomRecord | null>(null)
  const [query, setQuery] = useState('')
  const [extraFilter, setExtraFilter] = useState('all')

  const records = useMemo(() => {
    if (!module) return []
    const needle = query.trim().toLowerCase()
    return data.records
      .filter((record) => record.moduleId === module.id)
      .filter((record) => matchExtra(record.extra, extraFilter))
      .filter((record) =>
        needle
          ? `${record.title} ${record.description} ${Object.values(record.extra).join(' ')}`
              .toLowerCase()
              .includes(needle)
          : true,
      )
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.createdAt.localeCompare(a.createdAt))
  }, [data.records, module, query, extraFilter])

  if (!module) {
    return (
      <div className="card">
        <EmptyState
          icon={<Layers size={24} />}
          title="这个模块不存在"
          hint="可能已经被删除，可以在「分类与字段」里重新创建。"
          action={
            <button className="btn btn-primary btn-sm" onClick={() => navigate({ name: 'structure' })}>
              前往分类与字段
            </button>
          }
        />
      </div>
    )
  }

  const submit = async () => {
    if (!editing) return
    if (!editing.title.trim()) {
      toast.fail(new Error('请填写标题'))
      return
    }
    const extraError = validateExtra(module.fields, editing.extra)
    if (extraError) {
      toast.fail(new Error(extraError))
      return
    }
    const dateError = validateDateValues([{ label: '日期', value: editing.date }])
    if (dateError) {
      toast.fail(new Error(dateError))
      return
    }
    try {
      await saveRecord({
        ...editing,
        title: editing.title.trim(),
        id: editing.id || newId(),
        updatedAt: new Date().toISOString(),
      })
      toast.notify(editing.id ? '记录已更新' : '记录已添加')
      setEditing(null)
    } catch (error) {
      toast.fail(error)
    }
  }

  return (
    <>
      <PageHead
        title={module.name}
        description={module.description || '自定义模块记录，字段可在「分类与字段」中调整。'}
        actions={
          <>
            <button className="btn" onClick={() => navigate({ name: 'structure' })}>
              编辑字段
            </button>
            <button className="btn btn-primary" onClick={() => setEditing(blankRecord(module.id))}>
              <Plus size={15} /> 新增记录
            </button>
          </>
        }
      />

      <div className="filter-bar">
        <input
          type="search"
          placeholder="搜索标题、说明或字段值…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <ExtraFilter
          fields={module.fields}
          items={data.records.filter((record) => record.moduleId === module.id).map((record) => record.extra)}
          value={extraFilter}
          onChange={setExtraFilter}
        />
        <span className="muted small" style={{ marginLeft: 'auto' }}>
          共 {records.length} 条
        </span>
      </div>

      <div className="card">
        {records.length ? (
          <div className="list">
            {records.map((record) => (
              <div className="list-row" key={record.id}>
                <div className="brand-mark" style={{ width: 38, height: 38, borderRadius: 10, fontSize: 0 }}>
                  <Layers size={17} style={{ width: 17, height: 17 }} />
                </div>
                <div className="grow">
                  <h3>{record.title}</h3>
                  <div className="meta">
                    {record.date ? <span>{formatDate(record.date)}</span> : null}
                    <span className="badge">{module.name}</span>
                  </div>
                  {record.description ? <p className="desc">{record.description}</p> : null}
                  <ExtraChips fields={module.fields} values={record.extra} onPreview={onOpenFile} />
                </div>
                <div className="row-actions">
                  <button className="icon-btn" title="编辑" onClick={() => setEditing(record)}>
                    <Pencil size={14} />
                  </button>
                  <button className="icon-btn" title="删除" onClick={() => setDeleting(record)}>
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={query || extraFilter !== 'all' ? <Search size={24} /> : <Layers size={24} />}
            title={data.records.some((record) => record.moduleId === module.id) ? '没有符合条件的记录' : '还没有记录'}
            hint={
              module.fields.length
                ? '点击「新增记录」开始填写。'
                : '这个模块还没有字段，可以先到「编辑字段」里定义需要的字段。'
            }
            action={
              <button className="btn btn-sm btn-primary" onClick={() => setEditing(blankRecord(module.id))}>
                新增记录
              </button>
            }
          />
        )}
      </div>

      {editing ? (
        <Modal
          title={editing.id ? '编辑记录' : `新增${module.name}记录`}
          onClose={() => setEditing(null)}
          footer={
            <>
              <button className="btn" onClick={() => setEditing(null)}>
                取消
              </button>
              <button className="btn btn-primary" onClick={submit}>
                保存
              </button>
            </>
          }
        >
          <div className="form-grid">
            <Field label="标题" full>
              <TextInput
                value={editing.title}
                onChange={(value) => setEditing({ ...editing, title: value })}
                placeholder="这条记录的名称"
              />
            </Field>
            <Field label="日期">
              <DateInput
                value={editing.date}
                onChange={(value) => setEditing({ ...editing, date: value })}
              />
            </Field>
            <Field label="说明" full>
              <TextArea
                value={editing.description}
                onChange={(value) => setEditing({ ...editing, description: value })}
                rows={4}
                placeholder="详细描述、备注或成果"
              />
            </Field>
            <ExtraFields
              fields={module.fields}
              values={editing.extra}
              onChange={(extra) => setEditing({ ...editing, extra })}
              onPreview={onOpenFile}
            />
          </div>
        </Modal>
      ) : null}

      {deleting ? (
        <ConfirmDialog
          title="删除记录"
          message={`确定删除「${deleting.title}」吗？此操作不可撤销。`}
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            try {
              await removeRecord(deleting.id)
              toast.notify('已删除')
            } catch (error) {
              toast.fail(error)
            } finally {
              setDeleting(null)
            }
          }}
        />
      ) : null}
    </>
  )
}
