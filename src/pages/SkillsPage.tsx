import { useMemo, useState } from 'react'
import { Pencil, Plus, Sparkles, Trash2 } from 'lucide-react'
import type { Skill } from '../../shared/types'
import { useArchive } from '../lib/archive'
import { useToast } from '../lib/toast'
import {
  ConfirmDialog,
  EmptyState,
  Field,
  LevelDots,
  Modal,
  PageHead,
  Select,
  TextArea,
  TextInput,
} from '../components/ui'
import { ExtraChips, ExtraFields, ExtraFilter, matchExtra, validateExtra } from '../components/ExtraFields'

function blankSkill(category = '其他'): Skill {
  return { id: '', name: '', category, level: 3, note: '', extra: {} }
}

const LEVEL_TEXT = ['未入门', '了解', '入门', '熟练', '精通', '专家']

export default function SkillsPage() {
  const { data, saveItem, removeItem } = useArchive()
  const toast = useToast()
  const [editing, setEditing] = useState<Skill | null>(null)
  const [deleting, setDeleting] = useState<Skill | null>(null)
  const [extraFilter, setExtraFilter] = useState('all')
  const fields = data.fieldDefs.skills
  const categories = data.library.skillCategories
  const blank = () => blankSkill(categories[0] ?? '其他')

  const grouped = useMemo(() => {
    const groups = new Map<string, Skill[]>()
    for (const skill of data.skills) {
      if (!matchExtra(skill.extra, extraFilter)) continue
      const key = skill.category || '其他'
      groups.set(key, [...(groups.get(key) ?? []), skill])
    }
    return [...groups.entries()]
      .map(([category, skills]) => ({
        category,
        skills: skills.sort((a, b) => b.level - a.level || a.name.localeCompare(b.name)),
      }))
      .sort((a, b) => a.category.localeCompare(b.category, 'zh-CN'))
  }, [data.skills, extraFilter])

  const submit = async () => {
    if (!editing) return
    if (!editing.name.trim()) {
      toast.fail(new Error('请填写技能名称'))
      return
    }
    const extraError = validateExtra(fields, editing.extra)
    if (extraError) {
      toast.fail(new Error(extraError))
      return
    }
    try {
      await saveItem('skills', editing)
      toast.notify(editing.id ? '技能已更新' : '技能已添加')
      setEditing(null)
    } catch (error) {
      toast.fail(error)
    }
  }

  return (
    <>
      <PageHead
        title="技能"
        description="按类别整理技能与熟练度，方便快速回顾和对外展示。"
        actions={
          <button className="btn btn-primary" onClick={() => setEditing(blank())}>
            <Plus size={15} /> 新增技能
          </button>
        }
      />

      <div className="filter-bar">
        <ExtraFilter
          fields={fields}
          items={data.skills.map((item) => item.extra)}
          value={extraFilter}
          onChange={setExtraFilter}
        />
        <span className="muted small">共 {data.skills.length} 项</span>
      </div>

      {grouped.length ? (
        <div className="grid grid-2">
          {grouped.map((group) => (
            <section className="card" key={group.category}>
              <div className="split-head" style={{ padding: '14px 16px 0' }}>
                <h2>{group.category}</h2>
                <div className="right">
                  <span className="muted small">{group.skills.length} 项</span>
                </div>
              </div>
              <div className="list">
                {group.skills.map((skill) => (
                  <div className="list-row" key={skill.id} style={{ padding: '12px 16px' }}>
                    <div className="grow">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <strong style={{ fontSize: 13.5 }}>{skill.name}</strong>
                        <LevelDots level={skill.level} />
                        <span className="muted small" style={{ marginLeft: 'auto' }}>
                          {LEVEL_TEXT[skill.level]}
                        </span>
                      </div>
                      <div className="skill-bar" style={{ marginTop: 7 }}>
                        <span style={{ width: `${skill.level * 20}%` }} />
                      </div>
                      {skill.note ? <p className="desc" style={{ fontSize: 12.5 }}>{skill.note}</p> : null}
                      <ExtraChips fields={fields} values={skill.extra} />
                    </div>
                    <div className="row-actions">
                      <button className="icon-btn" title="编辑" onClick={() => setEditing(skill)}>
                        <Pencil size={14} />
                      </button>
                      <button className="icon-btn" title="删除" onClick={() => setDeleting(skill)}>
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="card">
          <EmptyState
            icon={<Sparkles size={24} />}
            title="还没有技能记录"
            hint="例如 C / Python、嵌入式调试、PID 控制、SolidWorks 等。"
            action={
              <button className="btn btn-sm btn-primary" onClick={() => setEditing(blank())}>
                添加第一项技能
              </button>
            }
          />
        </div>
      )}

      {editing ? (
        <Modal
          title={editing.id ? '编辑技能' : '新增技能'}
          size="narrow"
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
            <Field label="技能名称" full>
              <TextInput
                value={editing.name}
                onChange={(value) => setEditing({ ...editing, name: value })}
                placeholder="例如 FreeRTOS"
              />
            </Field>
            <Field label="类别">
              <Select
                value={editing.category}
                onChange={(value) => setEditing({ ...editing, category: value })}
                options={categories.map((value) => ({ value, label: value }))}
              />
            </Field>
            <Field label={`熟练度：${LEVEL_TEXT[editing.level]}（${editing.level}/5）`}>
              <input
                type="range"
                min={0}
                max={5}
                value={editing.level}
                onChange={(event) => setEditing({ ...editing, level: Number(event.target.value) })}
              />
            </Field>
            <Field label="备注" full hint="使用经历、掌握的具体内容等">
              <TextArea
                value={editing.note}
                onChange={(value) => setEditing({ ...editing, note: value })}
                rows={3}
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
          title="删除技能"
          message={`确定删除「${deleting.name}」吗？`}
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            try {
              await removeItem('skills', deleting.id)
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
