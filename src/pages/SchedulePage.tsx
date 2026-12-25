import { Fragment, useEffect, useMemo, useState } from 'react'
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  FileUp,
  GraduationCap,
  MapPin,
  Pencil,
  Plus,
  Search,
  Settings2,
  Trash2,
  Upload,
  UserRound,
} from 'lucide-react'
import type {
  ScheduleEntry,
  SchedulePeriod,
  ScheduleSemester,
  ScheduleWeekMode,
} from '../../shared/types'
import { isValidPartialDate, normalizeDateInput } from '../../shared/date'
import {
  SCHEDULE_COLORS,
  SCHEDULE_WEEKDAYS,
  SCHEDULE_WEEK_MODES,
  activeScheduleSemester,
  formatWeekRule,
  formatYmd,
  groupScheduleEntries,
  nextScheduleOccurrence,
  occurrencesOnDate,
  parseCustomWeeks,
  periodRangeLabel,
  resolveEntryWeeks,
  scheduleColorFor,
  scheduleWeekDate,
  scheduleWeekRange,
  semesterWeekOn,
  weekdayLabel,
  weekdayOfDate,
} from '../../shared/schedule'
import { newId } from '../lib/id'
import { useArchive } from '../lib/archive'
import { useToast } from '../lib/toast'
import { XmuImportModal } from '../components/XmuImportModal'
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

type View = 'week' | 'today' | 'list'

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/

function mondayOfCurrentWeek(): string {
  const now = new Date()
  const day = now.getDay()
  const diff = day === 0 ? -6 : 1 - day
  return formatYmd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff))
}

function blankSemester(): ScheduleSemester {
  return {
    id: newId(),
    name: '',
    startDate: mondayOfCurrentWeek(),
    totalWeeks: 16,
    createdAt: new Date().toISOString(),
  }
}

function blankEntry(semesterId: string, totalWeeks: number): ScheduleEntry {
  return {
    id: newId(),
    semesterId,
    name: '',
    teacher: '',
    location: '',
    weekday: 1,
    startPeriod: 1,
    endPeriod: 2,
    startWeek: 1,
    endWeek: totalWeeks,
    weekMode: 'all',
    customWeeks: '',
    color: scheduleColorFor(''),
    note: '',
    createdAt: new Date().toISOString(),
  }
}

function SemesterModal({
  initial,
  isNew,
  onClose,
  onSave,
}: {
  initial: ScheduleSemester
  isNew: boolean
  onClose: () => void
  onSave: (semester: ScheduleSemester) => Promise<void>
}) {
  const toast = useToast()
  const [draft, setDraft] = useState(initial)
  const [saving, setSaving] = useState(false)

  const submit = async () => {
    const name = draft.name.trim()
    if (!name) {
      toast.fail(new Error('请填写学期名称'))
      return
    }
    const startDate = normalizeDateInput(draft.startDate)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !isValidPartialDate(startDate)) {
      toast.fail(new Error('请填写完整开学日期，例如 2026-09-07'))
      return
    }
    if (!Number.isInteger(draft.totalWeeks) || draft.totalWeeks < 1 || draft.totalWeeks > 52) {
      toast.fail(new Error('总周数需要在 1–52 之间'))
      return
    }
    setSaving(true)
    try {
      await onSave({ ...draft, name, startDate, totalWeeks: draft.totalWeeks })
    } catch {
      // 错误提示由页面统一处理，弹窗保持打开以便继续修改
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      title={isNew ? '新建学期' : '学期设置'}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            取消
          </button>
          <button className="btn btn-primary" disabled={saving} onClick={() => void submit()}>
            {saving ? '正在保存…' : '保存'}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="学期名称" full>
          <TextInput
            value={draft.name}
            onChange={(name) => setDraft({ ...draft, name })}
            placeholder="例如：2026-2027 学年第一学期"
          />
        </Field>
        <Field label="开学日期" hint="填写第 1 周周一，例如 2026-09-07">
          <TextInput
            value={draft.startDate}
            onChange={(startDate) => setDraft({ ...draft, startDate })}
            placeholder="2026-09-07"
          />
        </Field>
        <Field label="总周数">
          <input
            type="number"
            min={1}
            max={52}
            value={draft.totalWeeks}
            onChange={(event) => setDraft({ ...draft, totalWeeks: Number(event.target.value) })}
          />
        </Field>
      </div>
    </Modal>
  )
}

function EntryModal({
  initial,
  semester,
  onClose,
  onSave,
}: {
  initial: ScheduleEntry
  semester: ScheduleSemester
  onClose: () => void
  onSave: (entry: ScheduleEntry) => Promise<void>
}) {
  const toast = useToast()
  const [draft, setDraft] = useState(initial)
  const [colorTouched, setColorTouched] = useState(Boolean(initial.name && initial.color))
  const [saving, setSaving] = useState(false)
  const periodOptions = Array.from({ length: 11 }, (_, index) => index + 1)

  const setName = (name: string) => {
    setDraft((current) => ({
      ...current,
      name,
      color: colorTouched ? current.color : scheduleColorFor(name),
    }))
  }

  const submit = async () => {
    const name = draft.name.trim()
    if (!name) {
      toast.fail(new Error('请填写课程名称'))
      return
    }
    if (draft.weekday < 1 || draft.weekday > 7) {
      toast.fail(new Error('请选择星期'))
      return
    }
    if (draft.startPeriod < 1 || draft.endPeriod > 11 || draft.startPeriod > draft.endPeriod) {
      toast.fail(new Error('节次范围不正确'))
      return
    }
    if (draft.weekMode === 'custom') {
      if (parseCustomWeeks(draft.customWeeks, semester.totalWeeks).length === 0) {
        toast.fail(new Error('指定周格式不正确，例如 1-8,10-16'))
        return
      }
    } else if (
      draft.startWeek < 1 ||
      draft.endWeek > semester.totalWeeks ||
      draft.startWeek > draft.endWeek
    ) {
      toast.fail(new Error(`周次范围需要在 1–${semester.totalWeeks} 之间`))
      return
    }
    setSaving(true)
    try {
      await onSave({
        ...draft,
        name,
        teacher: draft.teacher.trim(),
        location: draft.location.trim(),
        note: draft.note.trim(),
        customWeeks: draft.customWeeks.trim(),
      })
    } catch {
      // 错误提示由页面统一处理，弹窗保持打开以便继续修改
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      title={initial.name ? '编辑课程' : '添加课程'}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            取消
          </button>
          <button className="btn btn-primary" disabled={saving} onClick={() => void submit()}>
            {saving ? '正在保存…' : '保存'}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="课程名称" full>
          <TextInput value={draft.name} onChange={setName} placeholder="例如：高等数学" />
        </Field>
        <Field label="教师">
          <TextInput
            value={draft.teacher}
            onChange={(teacher) => setDraft({ ...draft, teacher })}
            placeholder="选填"
          />
        </Field>
        <Field label="教室">
          <TextInput
            value={draft.location}
            onChange={(location) => setDraft({ ...draft, location })}
            placeholder="例如：翔安校区 1 号楼 101"
          />
        </Field>
        <Field label="星期">
          <Select
            value={String(draft.weekday)}
            onChange={(value) => setDraft({ ...draft, weekday: Number(value) })}
            options={SCHEDULE_WEEKDAYS.map((item) => ({ value: String(item.value), label: item.label }))}
          />
        </Field>
        <Field label="节次">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Select
              value={String(draft.startPeriod)}
              onChange={(value) => {
                const startPeriod = Number(value)
                setDraft({
                  ...draft,
                  startPeriod,
                  endPeriod: Math.max(startPeriod, draft.endPeriod),
                })
              }}
              options={periodOptions.map((period) => ({ value: String(period), label: `第 ${period} 节` }))}
            />
            <span className="muted">至</span>
            <Select
              value={String(draft.endPeriod)}
              onChange={(value) => {
                const endPeriod = Number(value)
                setDraft({
                  ...draft,
                  endPeriod,
                  startPeriod: Math.min(draft.startPeriod, endPeriod),
                })
              }}
              options={periodOptions.map((period) => ({ value: String(period), label: `第 ${period} 节` }))}
            />
          </div>
        </Field>
        <Field label="周次类型">
          <Select
            value={draft.weekMode}
            onChange={(value) => setDraft({ ...draft, weekMode: value as ScheduleWeekMode })}
            options={SCHEDULE_WEEK_MODES.map((item) => ({ value: item.value, label: item.label }))}
          />
        </Field>
        {draft.weekMode === 'custom' ? (
          <Field label="指定周" hint={`在 1–${semester.totalWeeks} 范围内，例如 1-8,10-16`}>
            <TextInput
              value={draft.customWeeks}
              onChange={(customWeeks) => setDraft({ ...draft, customWeeks })}
              placeholder="1-8,10-16"
            />
          </Field>
        ) : (
          <>
            <Field label="起始周">
              <input
                type="number"
                min={1}
                max={semester.totalWeeks}
                value={draft.startWeek}
                onChange={(event) => setDraft({ ...draft, startWeek: Number(event.target.value) })}
              />
            </Field>
            <Field label="结束周">
              <input
                type="number"
                min={1}
                max={semester.totalWeeks}
                value={draft.endWeek}
                onChange={(event) => setDraft({ ...draft, endWeek: Number(event.target.value) })}
              />
            </Field>
          </>
        )}
        <Field label="课程颜色" hint="按课程名称自动分配，也可以点击更换">
          <div className="color-swatches">
            {SCHEDULE_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                className={draft.color === color ? 'color-swatch active' : 'color-swatch'}
                style={{ background: color }}
                title={color}
                onClick={() => {
                  setColorTouched(true)
                  setDraft({ ...draft, color })
                }}
              />
            ))}
          </div>
        </Field>
        <Field label="备注" full>
          <TextArea
            value={draft.note}
            onChange={(note) => setDraft({ ...draft, note })}
            rows={2}
            placeholder="例如：实验课、考试安排等"
          />
        </Field>
      </div>
    </Modal>
  )
}

function PeriodsModal({
  periods,
  onClose,
  onSave,
}: {
  periods: SchedulePeriod[]
  onClose: () => void
  onSave: (periods: SchedulePeriod[]) => Promise<void>
}) {
  const toast = useToast()
  const [draft, setDraft] = useState(periods.map((item) => ({ ...item })))
  const [saving, setSaving] = useState(false)

  const update = (period: number, patch: Partial<SchedulePeriod>) => {
    setDraft((current) =>
      current.map((item) => (item.period === period ? { ...item, ...patch } : item)),
    )
  }

  const submit = async () => {
    for (const item of draft) {
      if (!TIME_PATTERN.test(item.start) || !TIME_PATTERN.test(item.end)) {
        toast.fail(new Error(`第 ${item.period} 节时间格式不正确，请使用 HH:mm`))
        return
      }
      if (item.start >= item.end) {
        toast.fail(new Error(`第 ${item.period} 节结束时间必须晚于开始时间`))
        return
      }
    }
    setSaving(true)
    try {
      await onSave(draft)
    } catch {
      // 错误提示由页面统一处理，弹窗保持打开以便继续修改
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      title="节次时间设置"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            取消
          </button>
          <button className="btn btn-primary" disabled={saving} onClick={() => void submit()}>
            {saving ? '正在保存…' : '保存'}
          </button>
        </>
      }
    >
      <p className="small muted" style={{ marginTop: 0 }}>
        默认采用厦门大学作息时间（第 1–11 节），格式为 HH:mm，可按个人课表调整。
      </p>
      <div className="period-grid">
        {draft.map((item) => (
          <div className="period-row" key={item.period}>
            <strong>第 {item.period} 节</strong>
            <TextInput
              value={item.start}
              onChange={(start) => update(item.period, { start })}
              placeholder="08:00"
            />
            <span className="muted">至</span>
            <TextInput
              value={item.end}
              onChange={(end) => update(item.period, { end })}
              placeholder="08:45"
            />
          </div>
        ))}
      </div>
    </Modal>
  )
}

export default function SchedulePage() {
  const {
    data,
    saveScheduleSemester,
    removeScheduleSemester,
    setActiveScheduleSemester,
    saveScheduleEntry,
    removeScheduleEntry,
    saveSchedulePeriods,
    importScheduleCsv,
    importScheduleJson,
    exportScheduleJson,
  } = useArchive()
  const toast = useToast()
  const schedule = data.schedule
  const semester = activeScheduleSemester(schedule)
  const [view, setView] = useState<View>('week')
  const [week, setWeek] = useState(1)
  const [editingSemester, setEditingSemester] = useState<ScheduleSemester | null>(null)
  const [deletingSemester, setDeletingSemester] = useState<ScheduleSemester | null>(null)
  const [editingEntry, setEditingEntry] = useState<ScheduleEntry | null>(null)
  const [deletingEntry, setDeletingEntry] = useState<ScheduleEntry | null>(null)
  const [periodsOpen, setPeriodsOpen] = useState(false)
  const [xmuOpen, setXmuOpen] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [listQuery, setListQuery] = useState('')
  const [listWeekday, setListWeekday] = useState('all')

  const currentWeek = semester ? semesterWeekOn(semester) : null
  useEffect(() => {
    setWeek(currentWeek && currentWeek >= 1 ? currentWeek : 1)
  }, [semester?.id])

  const semesterEntries = useMemo(
    () => (semester ? schedule.entries.filter((entry) => entry.semesterId === semester.id) : []),
    [schedule.entries, semester],
  )
  const todayOccurrences = useMemo(() => occurrencesOnDate(schedule), [schedule])
  const nextOccurrence = useMemo(() => nextScheduleOccurrence(schedule), [schedule])
  const selectedWeek = semester ? Math.min(Math.max(week, 1), semester.totalWeeks) : 1
  const weekEntries = useMemo(
    () =>
      semester
        ? semesterEntries.filter((entry) =>
            resolveEntryWeeks(entry, semester.totalWeeks).includes(selectedWeek),
          )
        : [],
    [semester, semesterEntries, selectedWeek],
  )
  const sortedEntries = useMemo(
    () =>
      [...semesterEntries].sort(
        (a, b) =>
          a.weekday - b.weekday ||
          a.startPeriod - b.startPeriod ||
          a.name.localeCompare(b.name, 'zh-CN'),
      ),
    [semesterEntries],
  )
  const filteredListEntries = useMemo(() => {
    const needle = listQuery.trim().toLowerCase()
    return sortedEntries.filter((entry) => {
      if (listWeekday !== 'all' && entry.weekday !== Number(listWeekday)) return false
      if (!needle) return true
      return [entry.name, entry.teacher, entry.location, entry.note, formatWeekRule(entry)]
        .join(' ')
        .toLowerCase()
        .includes(needle)
    })
  }, [sortedEntries, listQuery, listWeekday])
  const groupedListEntries = useMemo(() => groupScheduleEntries(filteredListEntries), [filteredListEntries])

  const run = async (key: string, task: () => Promise<void>) => {
    setBusy(key)
    try {
      await task()
    } catch (error) {
      toast.fail(error)
    } finally {
      setBusy(null)
    }
  }

  const doImportCsv = () =>
    run('import-csv', async () => {
      const summary = await importScheduleCsv()
      if (!summary) return
      toast.notify(`CSV 导入完成：新增 ${summary.added}，更新 ${summary.updated}，跳过 ${summary.skipped}`)
    })

  const doImportJson = () =>
    run('import-json', async () => {
      const summary = await importScheduleJson()
      if (!summary) return
      toast.notify(
        `JSON 导入完成：新增 ${summary.added} 门课程，更新 ${summary.updated}，跳过 ${summary.skipped}${
          summary.semestersAdded ? `，新增 ${summary.semestersAdded} 个学期` : ''
        }`,
      )
    })

  const doExportJson = () =>
    run('export-json', async () => {
      const file = await exportScheduleJson()
      if (file) toast.notify(`已导出：${file}`)
    })

  const doOpenXmu = () => setXmuOpen(true)

  const weekRange = semester ? scheduleWeekRange(semester, selectedWeek) : { start: '', end: '' }
  const today = new Date()
  const periodList = schedule.periods

  return (
    <>
      <PageHead
        title="课程表"
        description="按学期管理每周课程，支持单双周、指定周、节次时间和导入导出。"
        actions={
          <>
            <button className="btn" disabled={busy !== null} onClick={() => void doOpenXmu()}>
              <GraduationCap size={15} /> 厦大教务导入
            </button>
            <button className="btn" disabled={busy !== null} onClick={() => void doImportCsv()}>
              <Upload size={15} /> {busy === 'import-csv' ? '导入中…' : '导入 CSV'}
            </button>
            <button className="btn" disabled={busy !== null} onClick={() => void doImportJson()}>
              <FileUp size={15} /> {busy === 'import-json' ? '导入中…' : '导入 JSON'}
            </button>
            <button
              className="btn"
              disabled={busy !== null || schedule.semesters.length === 0}
              onClick={() => void doExportJson()}
            >
              <Download size={15} /> 导出 JSON
            </button>
            <button
              className="btn btn-primary"
              disabled={!semester}
              onClick={() => semester && setEditingEntry(blankEntry(semester.id, semester.totalWeeks))}
            >
              <Plus size={15} /> 添加课程
            </button>
          </>
        }
      />

      {!semester ? (
        <div className="card">
          <EmptyState
            icon={<CalendarDays size={26} />}
            title="还没有课程表"
            hint="先创建一个学期并填写第 1 周周一的日期，之后就可以添加课程、导入 CSV 或 JSON。"
            action={
              <button className="btn btn-primary btn-sm" onClick={() => setEditingSemester(blankSemester())}>
                新建第一个学期
              </button>
            }
          />
        </div>
      ) : (
        <>
          <div className="filter-bar">
            <div className="segmented">
              <button className={view === 'week' ? 'active' : undefined} onClick={() => setView('week')}>
                周课表
              </button>
              <button className={view === 'today' ? 'active' : undefined} onClick={() => setView('today')}>
                今日课程
              </button>
              <button className={view === 'list' ? 'active' : undefined} onClick={() => setView('list')}>
                课程清单
              </button>
            </div>
            <select
              value={semester.id}
              onChange={(event) => {
                const id = event.target.value
                void setActiveScheduleSemester(id).catch((error) => toast.fail(error))
              }}
            >
              {schedule.semesters.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            <button className="btn btn-sm" onClick={() => setEditingSemester(semester)}>
              学期设置
            </button>
            <button className="btn btn-sm" onClick={() => setEditingSemester(blankSemester())}>
              <Plus size={13} /> 新建学期
            </button>
            <button className="btn btn-sm" onClick={() => setPeriodsOpen(true)}>
              <Settings2 size={13} /> 节次时间
            </button>
            <button
              className="icon-btn"
              title="删除当前学期"
              onClick={() => setDeletingSemester(semester)}
            >
              <Trash2 size={14} />
            </button>
          </div>

          {!semester.startDate ? (
            <div className="alert" style={{ marginBottom: 14 }}>
              <CalendarDays size={15} />
              <span>
                当前学期还没有设置开学日期，周课表日期和当前周计算不可用。
                <button className="btn btn-sm" style={{ marginLeft: 10 }} onClick={() => setEditingSemester(semester)}>
                  去设置
                </button>
              </span>
            </div>
          ) : null}

          {view === 'week' ? (
            <>
              <div className="filter-bar">
                <button
                  className="icon-btn"
                  title="上一周"
                  disabled={selectedWeek <= 1}
                  onClick={() => setWeek(Math.max(1, selectedWeek - 1))}
                >
                  <ChevronLeft size={15} />
                </button>
                <select value={selectedWeek} onChange={(event) => setWeek(Number(event.target.value))}>
                  {Array.from({ length: semester.totalWeeks }, (_, index) => index + 1).map((value) => {
                    const range = scheduleWeekRange(semester, value)
                    return (
                      <option key={value} value={value}>
                        第 {value} 周
                        {range.start ? `（${range.start.slice(5)} ~ ${range.end.slice(5)}）` : ''}
                      </option>
                    )
                  })}
                </select>
                <button
                  className="icon-btn"
                  title="下一周"
                  disabled={selectedWeek >= semester.totalWeeks}
                  onClick={() => setWeek(Math.min(semester.totalWeeks, selectedWeek + 1))}
                >
                  <ChevronRight size={15} />
                </button>
                {currentWeek === selectedWeek ? <span className="badge">本周</span> : null}
                <span className="small muted">
                  {weekRange.start ? `${weekRange.start} ~ ${weekRange.end}` : ''}
                </span>
                <span className="small muted" style={{ marginLeft: 'auto' }}>
                  本学期共 {semesterEntries.length} 门课程
                </span>
              </div>

              {semesterEntries.length === 0 ? (
                <div className="card">
                  <EmptyState
                    icon={<CalendarDays size={24} />}
                    title="这个学期还没有课程"
                    hint="添加第一门课程，或者导入 CSV / JSON 课程表。"
                    action={
                      <button
                        className="btn btn-primary btn-sm"
                        onClick={() => setEditingEntry(blankEntry(semester.id, semester.totalWeeks))}
                      >
                        添加课程
                      </button>
                    }
                  />
                </div>
              ) : (
                <>
                  {weekEntries.length === 0 ? (
                    <div className="alert" style={{ marginBottom: 12 }}>
                      <CalendarDays size={15} />
                      <span>第 {selectedWeek} 周没有安排课程。</span>
                    </div>
                  ) : null}
                  <div className="card schedule-card">
                    <div className="schedule-scroll">
                      <div
                        className="schedule-grid"
                        style={{
                          gridTemplateColumns: '68px repeat(7, minmax(112px, 1fr))',
                          gridTemplateRows: `44px repeat(${periodList.length}, 62px)`,
                        }}
                      >
                        <div className="schedule-head-cell schedule-corner" style={{ gridColumn: 1, gridRow: 1 }}>
                          节次
                        </div>
                        {SCHEDULE_WEEKDAYS.map((day) => (
                          <div
                            key={day.value}
                            className="schedule-head-cell"
                            style={{ gridColumn: day.value + 1, gridRow: 1 }}
                          >
                            <strong>{day.label}</strong>
                            <span className="small muted">
                              {scheduleWeekDate(semester, selectedWeek, day.value).slice(5) || '—'}
                            </span>
                          </div>
                        ))}
                        {periodList.map((period) => (
                          <Fragment key={period.period}>
                            <div
                              className="schedule-time-cell"
                              style={{ gridColumn: 1, gridRow: period.period + 1 }}
                            >
                              <strong>第 {period.period} 节</strong>
                              <span>{period.start}</span>
                              <span>{period.end}</span>
                            </div>
                            {SCHEDULE_WEEKDAYS.map((day) => (
                              <div
                                key={`${period.period}-${day.value}`}
                                className="schedule-bg-cell"
                                style={{ gridColumn: day.value + 1, gridRow: period.period + 1 }}
                              />
                            ))}
                          </Fragment>
                        ))}
                        {weekEntries.map((entry) => (
                          <button
                            key={entry.id}
                            type="button"
                            className="schedule-block"
                            style={{
                              gridColumn: entry.weekday + 1,
                              gridRow: `${entry.startPeriod + 1} / span ${entry.endPeriod - entry.startPeriod + 1}`,
                              borderLeftColor: entry.color,
                              background: `color-mix(in srgb, ${entry.color} 16%, var(--surface))`,
                            }}
                            title={[
                              entry.name,
                              periodRangeLabel(entry, schedule.periods),
                              entry.location,
                              entry.teacher,
                              formatWeekRule(entry),
                            ]
                              .filter(Boolean)
                              .join('\n')}
                            onClick={() => setEditingEntry(entry)}
                          >
                            <strong style={{ color: entry.color }}>{entry.name}</strong>
                            {entry.location ? <span>{entry.location}</span> : null}
                            {entry.teacher ? <span>{entry.teacher}</span> : null}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </>
          ) : null}

          {view === 'today' ? (
            <div className="card card-pad">
              <div className="split-head">
                <h2>
                  今日课程 · {formatYmd(today)} {weekdayLabel(weekdayOfDate(today))}
                </h2>
                <div className="right">
                  {currentWeek ? <span className="tag">第 {currentWeek} 周</span> : null}
                  <span className="tag">{semester.name}</span>
                </div>
              </div>
              {todayOccurrences.length ? (
                <div className="schedule-today-list">
                  {todayOccurrences.map((item) => (
                    <div className="schedule-today-item" key={`${item.entry.id}-${item.date}`}>
                      <span className="schedule-color-dot" style={{ background: item.entry.color }} />
                      <div className="grow">
                        <strong>{item.entry.name}</strong>
                        <div className="small muted">
                          {[
                            periodRangeLabel(item.entry, schedule.periods),
                            formatWeekRule(item.entry),
                            item.entry.location,
                            item.entry.teacher,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                        {item.entry.note ? <p className="desc">{item.entry.note}</p> : null}
                      </div>
                      <button className="btn btn-sm" onClick={() => setEditingEntry(item.entry)}>
                        <Pencil size={13} /> 编辑
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState
                  icon={<CalendarDays size={22} />}
                  title="今天没有课程"
                  hint={
                    nextOccurrence
                      ? `下一节：${nextOccurrence.entry.name}（${nextOccurrence.date} ${weekdayLabel(nextOccurrence.entry.weekday)} ${periodRangeLabel(nextOccurrence.entry, schedule.periods)}）`
                      : '当前学期暂无后续课程安排。'
                  }
                />
              )}
            </div>
          ) : null}

          {view === 'list' ? (
            <>
              <div className="filter-bar">
                <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: 360 }}>
                  <Search
                    size={14}
                    className="muted"
                    style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }}
                  />
                  <input
                    type="search"
                    value={listQuery}
                    onChange={(event) => setListQuery(event.target.value)}
                    placeholder="搜索课程、教师、教室…"
                    style={{ paddingLeft: 32 }}
                  />
                </div>
                <select value={listWeekday} onChange={(event) => setListWeekday(event.target.value)}>
                  <option value="all">全部星期</option>
                  {SCHEDULE_WEEKDAYS.map((day) => (
                    <option key={day.value} value={String(day.value)}>
                      {day.label}
                    </option>
                  ))}
                </select>
                <span className="small muted" style={{ marginLeft: 'auto' }}>
                  共 {groupedListEntries.length} 门课程 · {filteredListEntries.length} 条安排
                </span>
              </div>
              <div className="card">
                {groupedListEntries.length ? (
                  <div className="list">
                    {groupedListEntries.map((group) => (
                      <div className="schedule-course-group" key={group.name}>
                        <div className="schedule-course-head">
                          <span className="schedule-list-color" style={{ background: group.color }} />
                          <div className="grow">
                            <h3>{group.name}</h3>
                            <div className="meta">{group.entries.length} 个上课时段</div>
                          </div>
                        </div>
                        <div className="schedule-course-sessions">
                          {group.entries.map((entry) => (
                            <div className="schedule-session-row" key={entry.id}>
                              <div className="grow">
                                <div className="meta">
                                  <span>
                                    {weekdayLabel(entry.weekday)} · {periodRangeLabel(entry, schedule.periods)}
                                  </span>
                                  <span>{formatWeekRule(entry)}</span>
                                  {entry.location ? (
                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                                      <MapPin size={12} /> {entry.location}
                                    </span>
                                  ) : null}
                                  {entry.teacher ? (
                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                                      <UserRound size={12} /> {entry.teacher}
                                    </span>
                                  ) : null}
                                </div>
                                {entry.note ? <p className="desc">{entry.note}</p> : null}
                              </div>
                              <div className="row-actions">
                                <button className="icon-btn" title="编辑" onClick={() => setEditingEntry(entry)}>
                                  <Pencil size={14} />
                                </button>
                                <button className="icon-btn" title="删除" onClick={() => setDeletingEntry(entry)}>
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyState
                    icon={<CalendarDays size={24} />}
                    title={semesterEntries.length ? '没有符合条件的课程' : '这个学期还没有课程'}
                    hint={
                      semesterEntries.length
                        ? '换个关键词或星期筛选试试。'
                        : '添加第一门课程，或者导入 CSV / JSON 课程表。'
                    }
                    action={
                      semesterEntries.length ? undefined : (
                        <button
                          className="btn btn-primary btn-sm"
                          onClick={() => setEditingEntry(blankEntry(semester.id, semester.totalWeeks))}
                        >
                          添加课程
                        </button>
                      )
                    }
                  />
                )}
              </div>
            </>
          ) : null}
        </>
      )}

      {editingSemester ? (
        <SemesterModal
          initial={editingSemester}
          isNew={!schedule.semesters.some((item) => item.id === editingSemester.id)}
          onClose={() => setEditingSemester(null)}
          onSave={async (next) => {
            try {
              await saveScheduleSemester(next)
              toast.notify(schedule.semesters.some((item) => item.id === next.id) ? '学期已更新' : '学期已创建')
              setEditingSemester(null)
            } catch (error) {
              toast.fail(error)
              throw error
            }
          }}
        />
      ) : null}

      {editingEntry && semester ? (
        <EntryModal
          initial={editingEntry}
          semester={semester}
          onClose={() => setEditingEntry(null)}
          onSave={async (next) => {
            try {
              await saveScheduleEntry(next)
              toast.notify(schedule.entries.some((item) => item.id === next.id) ? '课程已更新' : '课程已添加')
              setEditingEntry(null)
            } catch (error) {
              toast.fail(error)
              throw error
            }
          }}
        />
      ) : null}

      {periodsOpen ? (
        <PeriodsModal
          periods={schedule.periods}
          onClose={() => setPeriodsOpen(false)}
          onSave={async (next) => {
            try {
              await saveSchedulePeriods(next)
              toast.notify('节次时间已更新')
              setPeriodsOpen(false)
            } catch (error) {
              toast.fail(error)
              throw error
            }
          }}
        />
      ) : null}

      {deletingSemester ? (
        <ConfirmDialog
          title="删除学期"
          message={`确定删除「${deletingSemester.name}」以及其中的所有课程吗？此操作不可撤销。`}
          onClose={() => setDeletingSemester(null)}
          onConfirm={() => {
            const target = deletingSemester
            setDeletingSemester(null)
            void run('delete-semester', async () => {
              await removeScheduleSemester(target.id)
              toast.notify('学期已删除')
            })
          }}
        />
      ) : null}

      {deletingEntry ? (
        <ConfirmDialog
          title="删除课程"
          message={`确定删除「${deletingEntry.name}」吗？此操作不可撤销。`}
          onClose={() => setDeletingEntry(null)}
          onConfirm={() => {
            const target = deletingEntry
            setDeletingEntry(null)
            void run('delete-entry', async () => {
              await removeScheduleEntry(target.id)
              toast.notify('课程已删除')
            })
          }}
        />
      ) : null}

      {xmuOpen ? <XmuImportModal onClose={() => setXmuOpen(false)} /> : null}
    </>
  )
}
