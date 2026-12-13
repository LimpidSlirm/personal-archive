import { useMemo, useState } from 'react'
import { Eye, Pencil, Plus, Trash2, Trophy } from 'lucide-react'
import type { Award, FileRecord } from '../../shared/types'
import { useArchive } from '../lib/archive'
import { useToast } from '../lib/toast'
import { formatDate, sortByDateDesc } from '../lib/format'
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

function blankAward(): Award {
  return { id: '', title: '', issuer: '', date: '', level: '', description: '', fileId: '', extra: {} }
}

export default function AwardsPage({ onOpenFile }: { onOpenFile: (file: FileRecord) => void }) {
  const { data, fileMap, saveItem, removeItem } = useArchive()
  const toast = useToast()
  const [editing, setEditing] = useState<Award | null>(null)
  const [deleting, setDeleting] = useState<Award | null>(null)
  const [levelFilter, setLevelFilter] = useState('all')
  const [extraFilter, setExtraFilter] = useState('all')
  const fields = data.fieldDefs.awards

  const items = useMemo(() => {
    const sorted = sortByDateDesc(data.awards, (award) => award.date)
    return sorted
      .filter((award) => (levelFilter === 'all' ? true : award.level === levelFilter))
      .filter((award) => matchExtra(award.extra, extraFilter))
  }, [data.awards, levelFilter, extraFilter])

  const levels = useMemo(
    () => [...new Set([...data.library.awardLevels, ...data.awards.map((award) => award.level)])].filter(Boolean),
    [data.awards, data.library.awardLevels],
  )

  const submit = async () => {
    if (!editing) return
    if (!editing.title.trim()) {
      toast.fail(new Error('请填写奖项名称'))
      return
    }
    const extraError = validateExtra(fields, editing.extra)
    if (extraError) {
      toast.fail(new Error(extraError))
      return
    }
    const dateError = validateDateValues([{ label: '获奖时间', value: editing.date }])
    if (dateError) {
      toast.fail(new Error(dateError))
      return
    }
    try {
      await saveItem('awards', editing)
      toast.notify(editing.id ? '荣誉已更新' : '荣誉已添加')
      setEditing(null)
    } catch (error) {
      toast.fail(error)
    }
  }

  return (
    <>
      <PageHead
        title="荣誉奖项"
        description="竞赛、奖学金、荣誉称号等，可附加证书扫描件。"
        actions={
          <button className="btn btn-primary" onClick={() => setEditing(blankAward())}>
            <Plus size={15} /> 新增荣誉
          </button>
        }
      />

      {levels.length ? (
        <div className="filter-bar">
          <select value={levelFilter} onChange={(event) => setLevelFilter(event.target.value)}>
            <option value="all">全部级别（{data.awards.length}）</option>
            {levels.map((level) => (
              <option key={level} value={level}>
                {level}
              </option>
            ))}
          </select>
          <ExtraFilter
            fields={fields}
            items={data.awards.map((award) => award.extra)}
            value={extraFilter}
            onChange={setExtraFilter}
          />
        </div>
      ) : null}

      <div className="card">
        {items.length ? (
          <div className="list">
            {items.map((award) => {
              const file = award.fileId ? fileMap.get(award.fileId) : undefined
              return (
                <div className="list-row" key={award.id}>
                  <Trophy size={17} style={{ marginTop: 4, color: 'var(--warning)', flex: '0 0 auto' }} />
                  <div className="grow">
                    <h3>{award.title}</h3>
                    <div className="meta">
                      {award.issuer ? <span>{award.issuer}</span> : null}
                      {award.level ? <span className="badge">{award.level}</span> : null}
                      {award.date ? <span>{formatDate(award.date)}</span> : null}
                      {file ? (
                        <span className="tag" style={{ maxWidth: 220 }}>
                          {file.originalName}
                        </span>
                      ) : null}
                    </div>
                    {award.description ? <p className="desc">{award.description}</p> : null}
                    <ExtraChips fields={fields} values={award.extra} onPreview={onOpenFile} />
                  </div>
                  <div className="row-actions">
                    {file ? (
                      <button className="icon-btn" title="查看证书" onClick={() => onOpenFile(file)}>
                        <Eye size={14} />
                      </button>
                    ) : null}
                    <button className="icon-btn" title="编辑" onClick={() => setEditing(award)}>
                      <Pencil size={14} />
                    </button>
                    <button className="icon-btn" title="删除" onClick={() => setDeleting(award)}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <EmptyState
            icon={<Trophy size={24} />}
            title="还没有荣誉记录"
            hint="把获奖证书扫描件上传后，在记录里附加即可随时查看。"
            action={
              <button className="btn btn-sm btn-primary" onClick={() => setEditing(blankAward())}>
                添加第一项荣誉
              </button>
            }
          />
        )}
      </div>

      {editing ? (
        <Modal
          title={editing.id ? '编辑荣誉' : '新增荣誉'}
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
            <Field label="奖项名称" full>
              <TextInput
                value={editing.title}
                onChange={(value) => setEditing({ ...editing, title: value })}
                placeholder="全国大学生智能汽车竞赛 全国二等奖"
              />
            </Field>
            <Field label="颁发单位">
              <TextInput
                value={editing.issuer}
                onChange={(value) => setEditing({ ...editing, issuer: value })}
                placeholder="中国自动化学会"
              />
            </Field>
            <Field label="级别">
              <Select
                value={editing.level}
                onChange={(value) => setEditing({ ...editing, level: value })}
                options={[
                  { value: '', label: '不指定' },
                  ...data.library.awardLevels.map((value) => ({ value, label: value })),
                ]}
              />
            </Field>
            <Field label="获奖时间">
              <DateInput
                value={editing.date}
                onChange={(value) => setEditing({ ...editing, date: value })}
              />
            </Field>
            <Field label="说明" full>
              <TextArea
                value={editing.description}
                onChange={(value) => setEditing({ ...editing, description: value })}
                placeholder="排名、参赛项目、颁奖背景等"
              />
            </Field>
            <FileAttachment
              value={editing.fileId}
              onChange={(fileId) => setEditing({ ...editing, fileId })}
              onPreview={onOpenFile}
              category="证书"
              hint="建议上传证书扫描件或获奖照片"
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
          title="删除荣誉"
          message={`确定删除「${deleting.title}」吗？已附件的文件仍会留在文件库中。`}
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            try {
              await removeItem('awards', deleting.id)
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
