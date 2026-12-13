import { useMemo, useState } from 'react'
import { GraduationCap, Pencil, Plus, Trash2 } from 'lucide-react'
import type { Education } from '../../shared/types'
import { useArchive } from '../lib/archive'
import { useToast } from '../lib/toast'
import { dateRange, sortByDateDesc } from '../lib/format'
import { validateDateValues } from '../../shared/date'
import { ConfirmDialog, EmptyState, Field, Modal, PageHead, TextArea, TextInput } from '../components/ui'
import { DateInput } from '../components/DateInput'
import { ExtraChips, ExtraFields, ExtraFilter, matchExtra, validateExtra } from '../components/ExtraFields'

function blankEducation(): Education {
  return {
    id: '',
    school: '',
    major: '',
    degree: '',
    startDate: '',
    endDate: '',
    description: '',
    extra: {},
  }
}

export default function EducationPage() {
  const { data, saveItem, removeItem } = useArchive()
  const toast = useToast()
  const [editing, setEditing] = useState<Education | null>(null)
  const [deleting, setDeleting] = useState<Education | null>(null)
  const [extraFilter, setExtraFilter] = useState('all')
  const fields = data.fieldDefs.educations

  const items = useMemo(
    () =>
      sortByDateDesc(data.educations, (item) => item.startDate).filter((item) =>
        matchExtra(item.extra, extraFilter),
      ),
    [data.educations, extraFilter],
  )

  const submit = async () => {
    if (!editing) return
    if (!editing.school.trim()) {
      toast.fail(new Error('请填写学校名称'))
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
      await saveItem('educations', editing)
      toast.notify(editing.id ? '教育经历已更新' : '教育经历已添加')
      setEditing(null)
    } catch (error) {
      toast.fail(error)
    }
  }

  return (
    <>
      <PageHead
        title="教育经历"
        description="学校、专业、学位与起止时间，可按时间线查看。"
        actions={
          <button className="btn btn-primary" onClick={() => setEditing(blankEducation())}>
            <Plus size={15} /> 新增教育经历
          </button>
        }
      />

      <div className="filter-bar">
        <ExtraFilter
          fields={fields}
          items={data.educations.map((item) => item.extra)}
          value={extraFilter}
          onChange={setExtraFilter}
        />
        <span className="muted small">共 {items.length} 条</span>
      </div>

      <div className="card">
        {items.length ? (
          <div className="list">
            {items.map((item) => (
              <div className="list-row" key={item.id}>
                <div className="brand-mark" style={{ width: 38, height: 38, borderRadius: 10, fontSize: 0 }}>
                  <GraduationCap size={18} style={{ width: 18, height: 18 }} />
                </div>
                <div className="grow">
                  <h3>{item.school}</h3>
                  <div className="meta">
                    {item.major ? <span>{item.major}</span> : null}
                    {item.degree ? <span className="badge">{item.degree}</span> : null}
                    <span>{dateRange(item.startDate, item.endDate)}</span>
                  </div>
                  {item.description ? <p className="desc">{item.description}</p> : null}
                  <ExtraChips fields={fields} values={item.extra} />
                </div>
                <div className="row-actions">
                  <button className="icon-btn" title="编辑" onClick={() => setEditing(item)}>
                    <Pencil size={14} />
                  </button>
                  <button className="icon-btn" title="删除" onClick={() => setDeleting(item)}>
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<GraduationCap size={24} />}
            title="还没有教育经历"
            hint="添加本科、研究生或交换学习等信息。"
            action={
              <button className="btn btn-sm btn-primary" onClick={() => setEditing(blankEducation())}>
                添加第一条
              </button>
            }
          />
        )}
      </div>

      {editing ? (
        <Modal
          title={editing.id ? '编辑教育经历' : '新增教育经历'}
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
            <Field label="学校" full>
              <TextInput
                value={editing.school}
                onChange={(value) => setEditing({ ...editing, school: value })}
                placeholder="某某大学"
              />
            </Field>
            <Field label="专业">
              <TextInput
                value={editing.major}
                onChange={(value) => setEditing({ ...editing, major: value })}
                placeholder="自动化"
              />
            </Field>
            <Field label="学位 / 学历">
              <TextInput
                value={editing.degree}
                onChange={(value) => setEditing({ ...editing, degree: value })}
                placeholder="本科 / 硕士 / 博士"
              />
            </Field>
            <Field label="开始时间">
              <DateInput
                value={editing.startDate}
                onChange={(value) => setEditing({ ...editing, startDate: value })}
              />
            </Field>
            <Field label="结束时间" hint="在读可留空">
              <DateInput
                value={editing.endDate}
                onChange={(value) => setEditing({ ...editing, endDate: value })}
              />
            </Field>
            <Field label="补充说明" full>
              <TextArea
                value={editing.description}
                onChange={(value) => setEditing({ ...editing, description: value })}
                placeholder="主修课程、GPA、研究方向、荣誉等"
              />
            </Field>
            <ExtraFields
              fields={fields}
              values={editing.extra}
              onChange={(extra) => setEditing({ ...editing, extra })}
            />
          </div>
        </Modal>
      ) : null}

      {deleting ? (
        <ConfirmDialog
          title="删除教育经历"
          message={`确定删除「${deleting.school}」这条记录吗？此操作不可撤销。`}
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            try {
              await removeItem('educations', deleting.id)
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
