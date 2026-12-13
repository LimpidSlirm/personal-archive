import { useMemo, useState } from 'react'
import { Briefcase, ExternalLink, Pencil, Plus, Trash2 } from 'lucide-react'
import type { Experience, ExperienceKind } from '../../shared/types'
import { EXPERIENCE_KINDS } from '../../shared/constants'
import { useArchive } from '../lib/archive'
import { useToast } from '../lib/toast'
import { dateRange, sortByDateDesc, EXPERIENCE_LABEL } from '../lib/format'
import { validateDateValues } from '../../shared/date'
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

function blankExperience(): Experience {
  return {
    id: '',
    kind: 'project',
    org: '',
    role: '',
    startDate: '',
    endDate: '',
    description: '',
    tech: '',
    link: '',
    extra: {},
  }
}

export default function ExperiencePage() {
  const { data, saveItem, removeItem } = useArchive()
  const toast = useToast()
  const [editing, setEditing] = useState<Experience | null>(null)
  const [deleting, setDeleting] = useState<Experience | null>(null)
  const [filter, setFilter] = useState<'all' | ExperienceKind>('all')
  const [extraFilter, setExtraFilter] = useState('all')
  const fields = data.fieldDefs.experiences

  const items = useMemo(() => {
    const sorted = sortByDateDesc(data.experiences, (item) => item.startDate)
    return (filter === 'all' ? sorted : sorted.filter((item) => item.kind === filter)).filter((item) =>
      matchExtra(item.extra, extraFilter),
    )
  }, [data.experiences, filter, extraFilter])

  const submit = async () => {
    if (!editing) return
    if (!editing.org.trim()) {
      toast.fail(new Error('请填写单位或项目名称'))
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
      await saveItem('experiences', editing)
      toast.notify(editing.id ? '经历已更新' : '经历已添加')
      setEditing(null)
    } catch (error) {
      toast.fail(error)
    }
  }

  return (
    <>
      <PageHead
        title="工作与项目"
        description="工作、实习与项目经历，技术栈和成果也一并记录。"
        actions={
          <button className="btn btn-primary" onClick={() => setEditing(blankExperience())}>
            <Plus size={15} /> 新增经历
          </button>
        }
      />

      <div className="filter-bar">
        <div className="segmented">
          {(['all', 'work', 'internship', 'project'] as const).map((value) => (
            <button
              key={value}
              className={filter === value ? 'active' : undefined}
              onClick={() => setFilter(value)}
            >
              {value === 'all' ? '全部' : EXPERIENCE_LABEL[value]}
            </button>
          ))}
        </div>
        <span className="muted small">共 {items.length} 条</span>
        <ExtraFilter
          fields={fields}
          items={data.experiences.map((item) => item.extra)}
          value={extraFilter}
          onChange={setExtraFilter}
        />
      </div>

      <div className="card">
        {items.length ? (
          <div className="list">
            {items.map((item) => (
              <div className="list-row" key={item.id}>
                <div className="brand-mark" style={{ width: 38, height: 38, borderRadius: 10, fontSize: 0 }}>
                  <Briefcase size={17} style={{ width: 17, height: 17 }} />
                </div>
                <div className="grow">
                  <h3>
                    {item.org}
                    {item.role ? <span className="muted" style={{ fontWeight: 400 }}> · {item.role}</span> : null}
                  </h3>
                  <div className="meta">
                    <span className="badge">{EXPERIENCE_LABEL[item.kind]}</span>
                    <span>{dateRange(item.startDate, item.endDate)}</span>
                    {item.link ? (
                      <button
                        className="icon-btn"
                        title="打开链接"
                        style={{ width: 20, height: 20 }}
                        onClick={() =>
                          item.link
                            ? window.api
                                .openExternal(item.link)
                                .then((result) => (result.ok ? undefined : toast.fail(result.error)))
                            : undefined
                        }
                      >
                        <ExternalLink size={12} />
                      </button>
                    ) : null}
                  </div>
                  {item.tech ? (
                    <div className="chips" style={{ marginTop: 6 }}>
                      {item.tech
                        .split(/[,，、;；]/)
                        .map((tech) => tech.trim())
                        .filter(Boolean)
                        .map((tech) => (
                          <span className="chip" key={tech}>
                            {tech}
                          </span>
                        ))}
                    </div>
                  ) : null}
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
            icon={<Briefcase size={24} />}
            title="还没有经历记录"
            hint="可以记录实习、竞赛项目、科研项目或正式工作。"
            action={
              <button className="btn btn-sm btn-primary" onClick={() => setEditing(blankExperience())}>
                添加第一条
              </button>
            }
          />
        )}
      </div>

      {editing ? (
        <Modal
          title={editing.id ? '编辑经历' : '新增经历'}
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
            <Field label="类型">
              <Select
                value={editing.kind}
                onChange={(value) => setEditing({ ...editing, kind: value as ExperienceKind })}
                options={EXPERIENCE_KINDS.map((item) => ({ value: item.value, label: item.label }))}
              />
            </Field>
            <Field label="单位 / 项目名称">
              <TextInput
                value={editing.org}
                onChange={(value) => setEditing({ ...editing, org: value })}
                placeholder="某某科技有限公司 / 智能小车项目"
              />
            </Field>
            <Field label="角色 / 职位">
              <TextInput
                value={editing.role}
                onChange={(value) => setEditing({ ...editing, role: value })}
                placeholder="嵌入式软件工程师 / 队长"
              />
            </Field>
            <Field label="开始时间">
              <DateInput
                value={editing.startDate}
                onChange={(value) => setEditing({ ...editing, startDate: value })}
              />
            </Field>
            <Field label="结束时间" hint="仍在进行可留空">
              <DateInput
                value={editing.endDate}
                onChange={(value) => setEditing({ ...editing, endDate: value })}
              />
            </Field>
            <Field label="技术栈" hint="用逗号分隔，例如 C、Python、FreeRTOS">
              <TextInput
                value={editing.tech}
                onChange={(value) => setEditing({ ...editing, tech: value })}
              />
            </Field>
            <Field label="相关链接">
              <TextInput
                type="url"
                value={editing.link}
                onChange={(value) => setEditing({ ...editing, link: value })}
                placeholder="https://…"
              />
            </Field>
            <Field label="工作内容与成果" full>
              <TextArea
                value={editing.description}
                onChange={(value) => setEditing({ ...editing, description: value })}
                rows={4}
                placeholder="负责什么、用了什么方法、取得了什么结果"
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
          title="删除经历"
          message={`确定删除「${deleting.org}」这条记录吗？此操作不可撤销。`}
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            try {
              await removeItem('experiences', deleting.id)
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
