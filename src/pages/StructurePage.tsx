import { useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, Layers, Plus, Save, Trash2 } from 'lucide-react'
import type { BuiltinModuleKey, CustomModule, FieldDef, FieldType, Library } from '../../shared/types'
import { BUILTIN_MODULES, FIELD_TYPES, LIBRARY_LABELS } from '../../shared/constants'
import { newId } from '../lib/id'
import { useArchive } from '../lib/archive'
import { useToast } from '../lib/toast'
import { ConfirmDialog, Field, Modal, PageHead, Select, TextArea, TextInput } from '../components/ui'
import type { Route } from '../App'

type Tab = 'library' | 'fields' | 'modules'

function blankField(): FieldDef {
  return {
    id: newId(),
    name: '',
    type: 'text',
    required: false,
    showInList: false,
    showInTimeline: false,
  }
}

function FieldEditor({
  fields,
  onChange,
}: {
  fields: FieldDef[]
  onChange: (fields: FieldDef[]) => void
}) {
  const update = (index: number, patch: Partial<FieldDef>) => {
    onChange(fields.map((field, position) => (position === index ? { ...field, ...patch } : field)))
  }

  const move = (index: number, offset: number) => {
    const target = index + offset
    if (target < 0 || target >= fields.length) return
    const next = [...fields]
    const [item] = next.splice(index, 1)
    next.splice(target, 0, item)
    onChange(next)
  }

  return (
    <div className="list">
      {fields.map((field, index) => (
        <div className="list-row" key={field.id} style={{ alignItems: 'center', gap: 10 }}>
          <div style={{ width: 180 }}>
            <TextInput
              value={field.name}
              onChange={(value) => update(index, { name: value })}
              placeholder="字段名称"
            />
          </div>
          <div style={{ width: 120 }}>
            <Select
              value={field.type}
              onChange={(value) => update(index, { type: value as FieldType })}
              options={FIELD_TYPES.map((item) => ({ value: item.value, label: item.label }))}
            />
          </div>
          <label className="checkbox-row" style={{ fontSize: 12 }}>
            <input
              type="checkbox"
              checked={field.required}
              onChange={(event) => update(index, { required: event.target.checked })}
            />
            必填
          </label>
          <label className="checkbox-row" style={{ fontSize: 12 }}>
            <input
              type="checkbox"
              checked={field.showInList}
              onChange={(event) => update(index, { showInList: event.target.checked })}
            />
            列表显示
          </label>
          <label className="checkbox-row" style={{ fontSize: 12 }}>
            <input
              type="checkbox"
              checked={field.showInTimeline}
              onChange={(event) => update(index, { showInTimeline: event.target.checked })}
              disabled={field.type !== 'date'}
            />
            时间线
          </label>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 2 }}>
            <button className="icon-btn" title="上移" onClick={() => move(index, -1)}>
              <ArrowUp size={14} />
            </button>
            <button className="icon-btn" title="下移" onClick={() => move(index, 1)}>
              <ArrowDown size={14} />
            </button>
            <button
              className="icon-btn"
              title="删除字段"
              onClick={() => onChange(fields.filter((item) => item.id !== field.id))}
            >
              <Trash2 size={14} />
            </button>
          </div>
        </div>
      ))}
      <div className="list-row" style={{ paddingTop: 12 }}>
        <button className="btn" onClick={() => onChange([...fields, blankField()])}>
          <Plus size={15} /> 添加字段
        </button>
        <span className="small muted" style={{ marginLeft: 10 }}>
          日期字段勾选「时间线」后，会额外出现在时间线视图；勾选「列表显示」会在卡片上显示值。
        </span>
      </div>
    </div>
  )
}

export default function StructurePage({ navigate }: { navigate: (route: Route) => void }) {
  const { data, saveLibrary, saveFields, saveModule, removeModule } = useArchive()
  const toast = useToast()
  const [tab, setTab] = useState<Tab>('library')
  const [library, setLibrary] = useState<Library>(data.library)
  const [libraryDirty, setLibraryDirty] = useState(false)
  const [moduleKey, setModuleKey] = useState<BuiltinModuleKey>('educations')
  const [fields, setFields] = useState<FieldDef[]>(data.fieldDefs.educations)
  const [fieldsDirty, setFieldsDirty] = useState(false)
  const [editingModule, setEditingModule] = useState<CustomModule | null>(null)
  const [creating, setCreating] = useState(false)
  const [newModuleName, setNewModuleName] = useState('')
  const [deletingModule, setDeletingModule] = useState<CustomModule | null>(null)

  useEffect(() => {
    if (!libraryDirty) setLibrary(data.library)
  }, [data.library, libraryDirty])

  useEffect(() => {
    if (!fieldsDirty) setFields(data.fieldDefs[moduleKey])
  }, [data.fieldDefs, moduleKey, fieldsDirty])

  const recordCounts = useMemo(() => {
    const map = new Map<string, number>()
    for (const record of data.records) {
      map.set(record.moduleId, (map.get(record.moduleId) ?? 0) + 1)
    }
    return map
  }, [data.records])

  const addValue = (key: keyof Library) => {
    setLibrary((current) => ({ ...current, [key]: [...current[key], ''] }))
    setLibraryDirty(true)
  }

  const updateValue = (key: keyof Library, index: number, value: string) => {
    setLibrary((current) => ({
      ...current,
      [key]: current[key].map((item, position) => (position === index ? value : item)),
    }))
    setLibraryDirty(true)
  }

  const removeValue = (key: keyof Library, index: number) => {
    setLibrary((current) => ({
      ...current,
      [key]: current[key].filter((_, position) => position !== index),
    }))
    setLibraryDirty(true)
  }

  const saveLibraryDraft = async () => {
    try {
      await saveLibrary({
        ...library,
        fileCategories: library.fileCategories.filter((item) => item.trim()),
        documentTypes: library.documentTypes.filter((item) => item.trim()),
        skillCategories: library.skillCategories.filter((item) => item.trim()),
        awardLevels: library.awardLevels.filter((item) => item.trim()),
      })
      setLibraryDirty(false)
      toast.notify('分类已保存')
    } catch (error) {
      toast.fail(error)
    }
  }

  const saveFieldsDraft = async () => {
    try {
      await saveFields(moduleKey, fields)
      setFieldsDirty(false)
      toast.notify('字段已保存')
    } catch (error) {
      toast.fail(error)
    }
  }

  const saveModuleDraft = async (module: CustomModule) => {
    try {
      await saveModule(module)
      setEditingModule(null)
      toast.notify('自定义模块已保存')
    } catch (error) {
      toast.fail(error)
    }
  }

  return (
    <>
      <PageHead
        title="分类与字段"
        description="自定义分类选项、各模块的扩展字段，以及全新的资料模块。"
      />

      <div className="segmented" style={{ marginBottom: 18 }}>
        <button className={tab === 'library' ? 'active' : undefined} onClick={() => setTab('library')}>
          分类选项
        </button>
        <button className={tab === 'fields' ? 'active' : undefined} onClick={() => setTab('fields')}>
          内置模块字段
        </button>
        <button className={tab === 'modules' ? 'active' : undefined} onClick={() => setTab('modules')}>
          自定义模块
        </button>
      </div>

      {tab === 'library' ? (
        <>
          <div className="page-head">
            <div />
            <div className="actions">
              {libraryDirty ? <span className="badge warn">有未保存的修改</span> : null}
              <button className="btn btn-primary" disabled={!libraryDirty} onClick={saveLibraryDraft}>
                <Save size={15} /> 保存分类
              </button>
            </div>
          </div>
          <div className="grid grid-2">
            {(Object.keys(LIBRARY_LABELS) as Array<keyof Library>).map((key) => (
              <section className="card" key={key}>
                <div className="split-head" style={{ padding: '14px 16px 0' }}>
                  <h2>{LIBRARY_LABELS[key]}</h2>
                  <div className="right">
                    <button className="btn btn-sm" onClick={() => addValue(key)}>
                      <Plus size={13} /> 新增
                    </button>
                  </div>
                </div>
                <div className="list">
                  {library[key].map((value, index) => (
                    <div className="list-row" key={`${key}-${index}`} style={{ padding: '10px 16px', gap: 8 }}>
                      <div className="grow">
                        <TextInput
                          value={value}
                          onChange={(next) => updateValue(key, index, next)}
                          placeholder="选项名称"
                        />
                      </div>
                      <button className="icon-btn" title="删除选项" onClick={() => removeValue(key, index)}>
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                  {library[key].length === 0 ? (
                    <div className="empty" style={{ padding: '20px' }}>
                      <span className="small muted">还没有选项，保存时会恢复默认值</span>
                    </div>
                  ) : null}
                </div>
              </section>
            ))}
          </div>
          <p className="small muted" style={{ marginTop: 12 }}>
            删除选项不会修改已有记录中保存的值，但新建时不再可选；如果全部删除，保存时会恢复默认分类。
          </p>
        </>
      ) : null}

      {tab === 'fields' ? (
        <>
          <div className="filter-bar">
            <Select
              value={moduleKey}
              onChange={(value) => {
                if (fieldsDirty && !window.confirm('切换模块会丢失未保存的字段修改，确定继续吗？')) return
                setFieldsDirty(false)
                setModuleKey(value as BuiltinModuleKey)
              }}
              options={BUILTIN_MODULES.map((item) => ({ value: item.key, label: item.label }))}
            />
            <span className="muted small">为「{BUILTIN_MODULES.find((item) => item.key === moduleKey)?.label}」增加扩展字段</span>
            <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>
              {fieldsDirty ? <span className="badge warn">未保存</span> : null}
              <button className="btn btn-primary" disabled={!fieldsDirty} onClick={saveFieldsDraft}>
                <Save size={15} /> 保存字段
              </button>
            </div>
          </div>
          <div className="card">
            <FieldEditor
              fields={fields}
              onChange={(next) => {
                setFields(next)
                setFieldsDirty(true)
              }}
            />
          </div>
        </>
      ) : null}

      {tab === 'modules' ? (
        <>
          <div className="page-head">
            <div />
            <div className="actions">
              <button
                className="btn btn-primary"
                onClick={() => {
                  setNewModuleName('')
                  setCreating(true)
                }}
              >
                <Plus size={15} /> 新建模块
              </button>
            </div>
          </div>

          <div className="card">
            {data.modules.length ? (
              <div className="list">
                {data.modules.map((module) => (
                  <div className="list-row" key={module.id}>
                    <Layers size={17} style={{ marginTop: 4, color: 'var(--muted)' }} />
                    <div className="grow">
                      <h3>{module.name}</h3>
                      <div className="meta">
                        <span>{module.fields.length} 个字段</span>
                        <span>{recordCounts.get(module.id) ?? 0} 条记录</span>
                        {module.description ? <span>{module.description}</span> : null}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button className="btn btn-sm" onClick={() => navigate({ name: 'module', id: module.id })}>
                        打开
                      </button>
                      <button className="btn btn-sm" onClick={() => setEditingModule(module)}>
                        编辑字段
                      </button>
                      <button className="icon-btn" title="删除模块" onClick={() => setDeletingModule(module)}>
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty">
                <strong>还没有自定义模块</strong>
                <p>比如「论文」「专利」「作品集」「家庭信息」，定义字段后就能像内置模块一样使用。</p>
              </div>
            )}
          </div>
        </>
      ) : null}

      {creating ? (
        <Modal
          title="新建自定义模块"
          size="narrow"
          onClose={() => setCreating(false)}
          footer={
            <>
              <button className="btn" onClick={() => setCreating(false)}>
                取消
              </button>
              <button
                className="btn btn-primary"
                onClick={async () => {
                  if (!newModuleName.trim()) {
                    toast.fail(new Error('请填写模块名称'))
                    return
                  }
                  await saveModuleDraft({
                    id: newId(),
                    name: newModuleName.trim(),
                    description: '',
                    fields: [],
                  })
                  setCreating(false)
                }}
              >
                创建
              </button>
            </>
          }
        >
          <Field label="模块名称">
            <TextInput
              value={newModuleName}
              onChange={setNewModuleName}
              placeholder="例如：发表论文"
            />
          </Field>
          <p className="small muted">创建后可以在「编辑字段」里定义这个模块的字段。</p>
        </Modal>
      ) : null}

      {editingModule ? (
        <Modal
          title={`编辑模块：${editingModule.name}`}
          size="wide"
          onClose={() => setEditingModule(null)}
          footer={
            <>
              <button className="btn" onClick={() => setEditingModule(null)}>
                取消
              </button>
              <button className="btn" onClick={() => void saveModuleDraft(editingModule)}>
                <Save size={15} /> 保存
              </button>
            </>
          }
        >
          <div className="form-grid" style={{ marginBottom: 14 }}>
            <Field label="模块名称">
              <TextInput
                value={editingModule.name}
                onChange={(value) => setEditingModule({ ...editingModule, name: value })}
              />
            </Field>
            <Field label="说明">
              <TextInput
                value={editingModule.description}
                onChange={(value) => setEditingModule({ ...editingModule, description: value })}
                placeholder="这个模块用来记录什么"
              />
            </Field>
          </div>
          <div className="card">
            <FieldEditor
              fields={editingModule.fields}
              onChange={(next) => setEditingModule({ ...editingModule, fields: next })}
            />
          </div>
        </Modal>
      ) : null}

      {deletingModule ? (
        <ConfirmDialog
          title="删除自定义模块"
          message={`确定删除「${deletingModule.name}」吗？该模块下的 ${
            recordCounts.get(deletingModule.id) ?? 0
          } 条记录也会一并删除，此操作不可撤销。`}
          onClose={() => setDeletingModule(null)}
          onConfirm={async () => {
            try {
              await removeModule(deletingModule.id)
              toast.notify('模块已删除')
            } catch (error) {
              toast.fail(error)
            } finally {
              setDeletingModule(null)
            }
          }}
        />
      ) : null}
    </>
  )
}
