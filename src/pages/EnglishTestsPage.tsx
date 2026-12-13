import { useMemo, useState } from 'react'
import { BadgeCheck, Eye, Languages, Pencil, Plus, Trash2 } from 'lucide-react'
import type { EnglishTest, EnglishTestType, FileRecord } from '../../shared/types'
import { CET_PASS_SCORE, ENGLISH_TEST_TYPES } from '../../shared/constants'
import { validateDateValues } from '../../shared/date'
import { useArchive } from '../lib/archive'
import { useToast } from '../lib/toast'
import { formatDate, sortByDateDesc } from '../lib/format'
import { FileAttachment } from '../components/FileAttachment'
import { DateInput } from '../components/DateInput'
import { ExtraChips, ExtraFields, ExtraFilter, matchExtra, validateExtra } from '../components/ExtraFields'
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

function blankTest(): EnglishTest {
  return {
    id: '',
    type: 'CET-4',
    score: null,
    listening: null,
    reading: null,
    writing: null,
    examDate: '',
    ticketNumber: '',
    fileId: '',
    note: '',
    extra: {},
  }
}

const TYPE_LABEL: Record<EnglishTestType, string> = {
  'CET-4': 'CET-4 四级',
  'CET-6': 'CET-6 六级',
}

function parseScore(raw: string): number | null {
  if (!raw.trim()) return null
  const value = Number(raw)
  return Number.isFinite(value) ? value : null
}

function scoreText(value: number | null): string {
  return value === null ? '—' : String(value)
}

export default function EnglishTestsPage({ onOpenFile }: { onOpenFile: (file: FileRecord) => void }) {
  const { data, fileMap, saveItem, removeItem } = useArchive()
  const toast = useToast()
  const [editing, setEditing] = useState<EnglishTest | null>(null)
  const [deleting, setDeleting] = useState<EnglishTest | null>(null)
  const [typeFilter, setTypeFilter] = useState<'all' | EnglishTestType>('all')
  const [extraFilter, setExtraFilter] = useState('all')
  const fields = data.fieldDefs.englishTests

  const items = useMemo(() => {
    const sorted = sortByDateDesc(data.englishTests, (item) => item.examDate)
    return sorted
      .filter((item) => (typeFilter === 'all' ? true : item.type === typeFilter))
      .filter((item) => matchExtra(item.extra, extraFilter))
  }, [data.englishTests, typeFilter, extraFilter])

  const best = useMemo(() => {
    const result: Partial<Record<EnglishTestType, number>> = {}
    for (const test of data.englishTests) {
      if (test.score === null) continue
      const current = result[test.type]
      if (current === undefined || test.score > current) result[test.type] = test.score
    }
    return result
  }, [data.englishTests])

  const submit = async () => {
    if (!editing) return
    if (editing.score === null) {
      toast.fail(new Error('请填写总分'))
      return
    }
    const extraError = validateExtra(fields, editing.extra)
    if (extraError) {
      toast.fail(new Error(extraError))
      return
    }
    const dateError = validateDateValues([{ label: '考试时间', value: editing.examDate }])
    if (dateError) {
      toast.fail(new Error(dateError))
      return
    }
    try {
      await saveItem('englishTests', editing)
      toast.notify(editing.id ? '成绩已更新' : '成绩已添加')
      setEditing(null)
    } catch (error) {
      toast.fail(error)
    }
  }

  return (
    <>
      <PageHead
        title="四六级成绩"
        description="英语四六级历次成绩，附成绩报告单；425 分为通过线。"
        actions={
          <button className="btn btn-primary" onClick={() => setEditing(blankTest())}>
            <Plus size={15} /> 新增成绩
          </button>
        }
      />

      {data.englishTests.length ? (
        <div className="grid grid-2" style={{ marginBottom: 14 }}>
          {(['CET-4', 'CET-6'] as EnglishTestType[]).map((type) => (
            <div className="card kpi" key={type}>
              <span className="label">{TYPE_LABEL[type]} 最高分</span>
              <span className="value">{best[type] === undefined ? '—' : best[type]}</span>
              <span className="hint">
                {best[type] === undefined
                  ? '暂无记录'
                  : best[type]! >= CET_PASS_SCORE
                    ? '已达通过线'
                    : `距通过线还差 ${CET_PASS_SCORE - best[type]!} 分`}
              </span>
            </div>
          ))}
        </div>
      ) : null}

      <div className="filter-bar">
        <div className="segmented">
          <button className={typeFilter === 'all' ? 'active' : undefined} onClick={() => setTypeFilter('all')}>
            全部
          </button>
          {ENGLISH_TEST_TYPES.map((item) => (
            <button
              key={item.value}
              className={typeFilter === item.value ? 'active' : undefined}
              onClick={() => setTypeFilter(item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <ExtraFilter
          fields={fields}
          items={data.englishTests.map((item) => item.extra)}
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
            {items.map((test) => {
              const proof = test.fileId ? fileMap.get(test.fileId) : undefined
              const passed = test.score !== null && test.score >= CET_PASS_SCORE
              return (
                <div className="list-row" key={test.id}>
                  <div className="brand-mark" style={{ width: 38, height: 38, borderRadius: 10, fontSize: 0 }}>
                    <Languages size={17} style={{ width: 17, height: 17 }} />
                  </div>
                  <div className="grow">
                    <h3>
                      {TYPE_LABEL[test.type]}
                      <span style={{ marginLeft: 8, fontWeight: 650 }}>{scoreText(test.score)} 分</span>
                      {test.score !== null ? (
                        <span className={passed ? 'badge ok' : 'badge danger'} style={{ marginLeft: 8 }}>
                          {passed ? (
                            <>
                              <BadgeCheck size={11} /> 通过
                            </>
                          ) : (
                            '未通过'
                          )}
                        </span>
                      ) : null}
                    </h3>
                    <div className="meta">
                      {test.examDate ? <span>{formatDate(test.examDate)}</span> : null}
                      {test.listening !== null ? <span>听力 {test.listening}</span> : null}
                      {test.reading !== null ? <span>阅读 {test.reading}</span> : null}
                      {test.writing !== null ? <span>写作翻译 {test.writing}</span> : null}
                      {test.ticketNumber ? <span>准考证 {test.ticketNumber}</span> : null}
                      {proof ? <span className="tag">{proof.originalName}</span> : <span className="badge warn">缺证明</span>}
                    </div>
                    {test.note ? <p className="desc">{test.note}</p> : null}
                    <ExtraChips fields={fields} values={test.extra} onPreview={onOpenFile} />
                  </div>
                  <div className="row-actions">
                    {proof ? (
                      <button className="icon-btn" title="查看成绩单" onClick={() => onOpenFile(proof)}>
                        <Eye size={14} />
                      </button>
                    ) : null}
                    <button className="icon-btn" title="编辑" onClick={() => setEditing(test)}>
                      <Pencil size={14} />
                    </button>
                    <button className="icon-btn" title="删除" onClick={() => setDeleting(test)}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <EmptyState
            icon={<Languages size={24} />}
            title="还没有四六级成绩"
            hint="记录每次考试的总分与单项分，并附上成绩报告单截图或 PDF。"
            action={
              <button className="btn btn-sm btn-primary" onClick={() => setEditing(blankTest())}>
                添加第一条成绩
              </button>
            }
          />
        )}
      </div>

      {editing ? (
        <Modal
          title={editing.id ? '编辑四六级成绩' : '新增四六级成绩'}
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
            <Field label="考试类型">
              <Select
                value={editing.type}
                onChange={(value) => setEditing({ ...editing, type: value as EnglishTestType })}
                options={ENGLISH_TEST_TYPES.map((item) => ({ value: item.value, label: item.label }))}
              />
            </Field>
            <Field label="总分" hint={`${CET_PASS_SCORE} 分为通过线`}>
              <TextInput
                type="number"
                value={editing.score === null ? '' : String(editing.score)}
                onChange={(value) => setEditing({ ...editing, score: parseScore(value) })}
                placeholder="例如 520"
              />
            </Field>
            <Field label="考试时间">
              <DateInput
                value={editing.examDate}
                onChange={(value) => setEditing({ ...editing, examDate: value })}
              />
            </Field>
            <Field label="准考证号" hint="可选，仅保存在本机">
              <TextInput
                value={editing.ticketNumber}
                onChange={(value) => setEditing({ ...editing, ticketNumber: value })}
              />
            </Field>
            <Field label="听力">
              <TextInput
                type="number"
                value={editing.listening === null ? '' : String(editing.listening)}
                onChange={(value) => setEditing({ ...editing, listening: parseScore(value) })}
              />
            </Field>
            <Field label="阅读">
              <TextInput
                type="number"
                value={editing.reading === null ? '' : String(editing.reading)}
                onChange={(value) => setEditing({ ...editing, reading: parseScore(value) })}
              />
            </Field>
            <Field label="写作与翻译">
              <TextInput
                type="number"
                value={editing.writing === null ? '' : String(editing.writing)}
                onChange={(value) => setEditing({ ...editing, writing: parseScore(value) })}
              />
            </Field>
            <Field label="备注" full>
              <TextArea
                value={editing.note}
                onChange={(value) => setEditing({ ...editing, note: value })}
                rows={2}
                placeholder="例如：2025 年 12 月第 2 次考试"
              />
            </Field>
            <FileAttachment
              value={editing.fileId}
              onChange={(fileId) => setEditing({ ...editing, fileId })}
              onPreview={onOpenFile}
              category="证书"
              hint="建议上传成绩报告单截图或 PDF"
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
          title="删除四六级成绩"
          message={`确定删除这条 ${TYPE_LABEL[deleting.type]} 成绩吗？已附件的成绩单仍会保留在文件库中。`}
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            try {
              await removeItem('englishTests', deleting.id)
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
