import { useMemo, useState } from 'react'
import { Building2, Eye, Pencil, Plus, Trash2 } from 'lucide-react'
import type { FileRecord, StudentWork } from '../../shared/types'
import { validateDateValues } from '../../shared/date'
import { useArchive } from '../lib/archive'
import { useToast } from '../lib/toast'
import { dateRange, sortByDateDesc } from '../lib/format'
import { FileAttachment } from '../components/FileAttachment'
import { DateInput } from '../components/DateInput'
import { ExtraChips, ExtraFields, ExtraFilter, matchExtra, validateExtra } from '../components/ExtraFields'
import {
  ConfirmDialog,
  EmptyState,
  Field,
  Modal,
  PageHead,
  TextArea,
  TextInput,
} from '../components/ui'

function blankStudentWork(): StudentWork {
  return {
    id: '',
    org: '',
    role: '',
    startDate: '',
    endDate: '',
    description: '',
    fileId: '',
    extra: {},
  }
}

export default function StudentWorkPage({ onOpenFile }: { onOpenFile: (file: FileRecord) => void }) {
  const { data, fileMap, saveItem, removeItem } = useArchive()
  const toast = useToast()
  const [editing, setEditing] = useState<StudentWork | null>(null)
  const [deleting, setDeleting] = useState<StudentWork | null>(null)
  const [extraFilter, setExtraFilter] = useState('all')
  const fields = data.fieldDefs.studentWorks

  const items = useMemo(
    () =>
      sortByDateDesc(data.studentWorks, (item) => item.startDate).filter((item) =>
        matchExtra(item.extra, extraFilter),
      ),
    [data.studentWorks, extraFilter],
  )

  const submit = async () => {
    if (!editing) return
    if (!editing.org.trim()) {
      toast.fail(new Error('请填写组织或部门名称'))
      return
    }
    const extraError = validateExtra(fields, editing.extra)
    if (extraError) {
      toast.fail(new Error(extraError))
      return
    }
    const dateError = validateDateValues([
      { label: '开始时间', value: editing.startDate },
      { label: '结束时间', value: editing.endDate },
    ])
    if (dateError) {
      toast.fail(new Error(dateError))
      return
    }
    try {
      await saveItem('studentWorks', editing)
      toast.notify(editing.id ? '学生工作经历已更新' : '学生工作经历已添加')
      setEditing(null)
    } catch (error) {
      toast.fail(error)
    }
  }

  return (
    <>
      <PageHead
        title="学生工作经历"
        description="学生会、班委、社团、志愿服务等任职经历，可附加任职证明或聘书。"
        actions={
          <button className="btn btn-primary" onClick={() => setEditing(blankStudentWork())}>
            <Plus size={15} /> 新增经历
          </button>
        }
      />

      <div className="filter-bar">
        <ExtraFilter
          fields={fields}
          items={data.studentWorks.map((item) => item.extra)}
          value={extraFilter}
          onChange={setExtraFilter}
        />
        <span className="muted small" style={{ marginLeft: 'auto' }}>
          共 {items.length} 条
        </span>
      </div>

      <div className="card">
        {items.length ? (
          <div className="list">
            {items.map((item) => {
              const proof = item.fileId ? fileMap.get(item.fileId) : undefined
              return (
                <div className="list-row" key={item.id}>
                  <div className="brand-mark" style={{ width: 38, height: 38, borderRadius: 10, fontSize: 0 }}>
                    <Building2 size={17} style={{ width: 17, height: 17 }} />
                  </div>
                  <div className="grow">
                    <h3>
                      {item.org}
                      {item.role ? (
                        <span className="muted" style={{ fontWeight: 400 }}>
                          {' '}
                          · {item.role}
                        </span>
                      ) : null}
                    </h3>
                    <div className="meta">
                      <span>{dateRange(item.startDate, item.endDate)}</span>
                      {proof ? <span className="tag">{proof.originalName}</span> : <span className="badge warn">缺证明</span>}
                    </div>
                    {item.description ? <p className="desc">{item.description}</p> : null}
                    <ExtraChips fields={fields} values={item.extra} onPreview={onOpenFile} />
                  </div>
                  <div className="row-actions">
                    {proof ? (
                      <button className="icon-btn" title="查看证明" onClick={() => onOpenFile(proof)}>
                        <Eye size={14} />
                      </button>
                    ) : null}
                    <button className="icon-btn" title="编辑" onClick={() => setEditing(item)}>
                      <Pencil size={14} />
                    </button>
                    <button className="icon-btn" title="删除" onClick={() => setDeleting(item)}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <EmptyState
            icon={<Building2 size={24} />}
            title="还没有学生工作经历"
            hint="例如「校学生会 · 宣传部部长」，把聘书或任职证明拍照上传后附加在这里。"
            action={
              <button className="btn btn-sm btn-primary" onClick={() => setEditing(blankStudentWork())}>
                添加第一条
              </button>
            }
          />
        )}
      </div>

      {editing ? (
        <Modal
          title={editing.id ? '编辑学生工作经历' : '新增学生工作经历'}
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
            <Field label="组织 / 部门" full>
              <TextInput
                value={editing.org}
                onChange={(value) => setEditing({ ...editing, org: value })}
                placeholder="校学生会 / 学院团委 / 班级"
              />
            </Field>
            <Field label="职务">
              <TextInput
                value={editing.role}
                onChange={(value) => setEditing({ ...editing, role: value })}
                placeholder="部长 / 班长 / 志愿者"
              />
            </Field>
            <Field label="开始时间">
              <DateInput
                value={editing.startDate}
                onChange={(value) => setEditing({ ...editing, startDate: value })}
              />
            </Field>
            <Field label="结束时间" hint="仍在任可留空">
              <DateInput
                value={editing.endDate}
                onChange={(value) => setEditing({ ...editing, endDate: value })}
              />
            </Field>
            <Field label="主要工作与成果" full>
              <TextArea
                value={editing.description}
                onChange={(value) => setEditing({ ...editing, description: value })}
                rows={3}
                placeholder="负责什么、组织过哪些活动、取得什么结果"
              />
            </Field>
            <FileAttachment
              value={editing.fileId}
              onChange={(fileId) => setEditing({ ...editing, fileId })}
              onPreview={onOpenFile}
              category="证书"
              hint="建议上传聘书、任职证明或工作照片"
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
          title="删除学生工作经历"
          message={`确定删除「${deleting.org}」这条记录吗？已附件的证明文件仍会保留在文件库中。`}
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            try {
              await removeItem('studentWorks', deleting.id)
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
