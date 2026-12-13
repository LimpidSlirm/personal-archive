import { useMemo, useState } from 'react'
import { AlertTriangle, Eye, IdCard, Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react'
import type { DocumentItem, FileRecord } from '../../shared/types'
import { useArchive } from '../lib/archive'
import { useToast } from '../lib/toast'
import { daysUntil, formatDate, sortByDateDesc } from '../lib/format'
import { validateDateValues } from '../../shared/date'
import { FileAttachment } from '../components/FileAttachment'
import { DateInput } from '../components/DateInput'
import {
  ConfirmDialog,
  EmptyState,
  Field,
  Modal,
  PageHead,
  Select,
  TextArea,
  TextInput,
} from '../components/ui'
import { ExtraChips, ExtraFields, ExtraFilter, matchExtra, validateExtra } from '../components/ExtraFields'

function blankDocument(type = '其他证件'): DocumentItem {
  return {
    id: '',
    title: '',
    type,
    fileId: '',
    number: '',
    issueDate: '',
    expiryDate: '',
    issuer: '',
    note: '',
    extra: {},
  }
}

function expiryBadge(document: DocumentItem) {
  if (!document.expiryDate) return <span className="badge ok">长期有效</span>
  const days = daysUntil(document.expiryDate)
  if (days === null) return null
  if (days < 0) return <span className="badge danger">已过期 {-days} 天</span>
  if (days <= 30) return <span className="badge danger">{days} 天后到期</span>
  if (days <= 120) return <span className="badge warn">{days} 天后到期</span>
  return <span className="badge ok">有效期至 {formatDate(document.expiryDate)}</span>
}

export default function DocumentsPage({ onOpenFile }: { onOpenFile: (file: FileRecord) => void }) {
  const { data, fileMap, saveItem, removeItem } = useArchive()
  const toast = useToast()
  const [editing, setEditing] = useState<DocumentItem | null>(null)
  const [deleting, setDeleting] = useState<DocumentItem | null>(null)
  const [typeFilter, setTypeFilter] = useState('all')
  const [extraFilter, setExtraFilter] = useState('all')
  const fields = data.fieldDefs.documents
  const types = data.library.documentTypes
  const blank = () => blankDocument(types[0] ?? '其他证件')

  const items = useMemo(() => {
    const sorted = sortByDateDesc(data.documents, (item) => item.issueDate)
    return sorted
      .filter((item) => (typeFilter === 'all' ? true : item.type === typeFilter))
      .filter((item) => matchExtra(item.extra, extraFilter))
  }, [data.documents, typeFilter, extraFilter])

  const submit = async () => {
    if (!editing) return
    if (!editing.title.trim()) {
      toast.fail(new Error('请填写证件名称'))
      return
    }
    const extraError = validateExtra(fields, editing.extra)
    if (extraError) {
      toast.fail(new Error(extraError))
      return
    }
    const dateError = validateDateValues([
      { label: '签发日期', value: editing.issueDate },
      { label: '有效期至', value: editing.expiryDate },
    ])
    if (dateError) {
      toast.fail(new Error(dateError))
      return
    }
    try {
      await saveItem('documents', editing)
      toast.notify(editing.id ? '证件信息已更新' : '证件已添加')
      setEditing(null)
    } catch (error) {
      toast.fail(error)
    }
  }

  return (
    <>
      <PageHead
        title="证件管理"
        description="证件照、身份证、学生证、各类证书的登记与有效期提醒。"
        actions={
          <button className="btn btn-primary" onClick={() => setEditing(blank())}>
            <Plus size={15} /> 登记证件
          </button>
        }
      />

      <div className="filter-bar">
        <div className="segmented">
          <button className={typeFilter === 'all' ? 'active' : undefined} onClick={() => setTypeFilter('all')}>
            全部
          </button>
          {types.map((type) => (
            <button
              key={type}
              className={typeFilter === type ? 'active' : undefined}
              onClick={() => setTypeFilter(type)}
            >
              {type}
            </button>
          ))}
        </div>
        <ExtraFilter
          fields={fields}
          items={data.documents.map((item) => item.extra)}
          value={extraFilter}
          onChange={setExtraFilter}
        />
      </div>

      <div className="card">
        {items.length ? (
          <div className="list">
            {items.map((document) => {
              const file = document.fileId ? fileMap.get(document.fileId) : undefined
              const days = daysUntil(document.expiryDate)
              return (
                <div className="list-row" key={document.id}>
                  {days !== null && days <= 120 ? (
                    <AlertTriangle size={17} style={{ marginTop: 4, color: days <= 30 ? 'var(--danger)' : 'var(--warning)' }} />
                  ) : (
                    <ShieldCheck size={17} style={{ marginTop: 4, color: 'var(--success)' }} />
                  )}
                  <div className="grow">
                    <h3>{document.title}</h3>
                    <div className="meta">
                      <span className="tag">{document.type}</span>
                      {expiryBadge(document)}
                      {document.issuer ? <span>{document.issuer}</span> : null}
                      {document.number ? <span>编号 {document.number}</span> : null}
                      {file ? <span className="tag">{file.originalName}</span> : null}
                    </div>
                    {document.note ? <p className="desc">{document.note}</p> : null}
                    <ExtraChips fields={fields} values={document.extra} onPreview={onOpenFile} />
                  </div>
                  <div className="row-actions">
                    {file ? (
                      <button className="icon-btn" title="查看文件" onClick={() => onOpenFile(file)}>
                        <Eye size={14} />
                      </button>
                    ) : null}
                    <button className="icon-btn" title="编辑" onClick={() => setEditing(document)}>
                      <Pencil size={14} />
                    </button>
                    <button className="icon-btn" title="删除" onClick={() => setDeleting(document)}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <EmptyState
            icon={<IdCard size={24} />}
            title="还没有证件记录"
            hint="登记证件信息并附上正反面照片，到期前会在概览页提醒。"
            action={
              <button className="btn btn-sm btn-primary" onClick={() => setEditing(blank())}>
                登记第一个证件
              </button>
            }
          />
        )}
      </div>

      {editing ? (
        <Modal
          title={editing.id ? '编辑证件信息' : '登记证件'}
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
            <Field label="证件名称" full>
              <TextInput
                value={editing.title}
                onChange={(value) => setEditing({ ...editing, title: value })}
                placeholder="居民身份证 / 学生证 / CET-4 成绩报告单"
              />
            </Field>
            <Field label="类型">
              <Select
                value={editing.type}
                onChange={(value) => setEditing({ ...editing, type: value })}
                options={types.map((value) => ({ value, label: value }))}
              />
            </Field>
            <Field label="证件编号" hint="仅保存在本机，可留空">
              <TextInput
                value={editing.number}
                onChange={(value) => setEditing({ ...editing, number: value })}
              />
            </Field>
            <Field label="签发单位">
              <TextInput
                value={editing.issuer}
                onChange={(value) => setEditing({ ...editing, issuer: value })}
              />
            </Field>
            <Field label="签发日期">
              <DateInput
                value={editing.issueDate}
                onChange={(value) => setEditing({ ...editing, issueDate: value })}
              />
            </Field>
            <Field label="有效期至" hint="长期有效可留空，用于到期提醒">
              <DateInput
                value={editing.expiryDate}
                onChange={(value) => setEditing({ ...editing, expiryDate: value })}
              />
            </Field>
            <Field label="备注" full>
              <TextArea
                value={editing.note}
                onChange={(value) => setEditing({ ...editing, note: value })}
                rows={2}
                placeholder="存放位置、用途等"
              />
            </Field>
            <FileAttachment
              value={editing.fileId}
              onChange={(fileId) => setEditing({ ...editing, fileId })}
              onPreview={onOpenFile}
              category="证件照"
              hint="建议上传证件照片或扫描件，敏感文件只保存在本机资料库"
            />
            <ExtraFields
              fields={fields}
              values={editing.extra}
              onChange={(extra) => setEditing({ ...editing, extra })}
              onPreview={onOpenFile}
            />
          </div>
        </Modal>
      ) : null}

      {deleting ? (
        <ConfirmDialog
          title="删除证件记录"
          message={`确定删除「${deleting.title}」吗？已附加的文件仍会保留在文件库中。`}
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            try {
              await removeItem('documents', deleting.id)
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
