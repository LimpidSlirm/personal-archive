import { useEffect, useState } from 'react'
import { ExternalLink, GraduationCap, RefreshCw } from 'lucide-react'
import { isValidPartialDate, normalizeDateInput } from '../../shared/date'
import { formatWeekRule, formatYmd, weekdayLabel } from '../../shared/schedule'
import { cleanXmuCourseName, type XmuTimetablePreview } from '../../shared/xmu'
import { useArchive } from '../lib/archive'
import { useToast } from '../lib/toast'
import { Field, Modal, TextInput } from './ui'

function mondayOfCurrentWeek(): string {
  const now = new Date()
  const day = now.getDay()
  const diff = day === 0 ? -6 : 1 - day
  return formatYmd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff))
}

export function XmuImportModal({ onClose }: { onClose: () => void }) {
  const {
    data,
    openXmuWindow,
    closeXmuWindow,
    xmuWindowStatus,
    readXmuTimetable,
    commitXmuTimetable,
  } = useArchive()
  const toast = useToast()
  const [windowOpen, setWindowOpen] = useState(false)
  const [windowUrl, setWindowUrl] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [preview, setPreview] = useState<XmuTimetablePreview | null>(null)
  const [semesterName, setSemesterName] = useState('')
  const [startDate, setStartDate] = useState(mondayOfCurrentWeek())
  const [totalWeeks, setTotalWeeks] = useState(16)
  const [replace, setReplace] = useState(false)

  useEffect(() => {
    let cancelled = false
    const check = async () => {
      try {
        const status = await xmuWindowStatus()
        if (cancelled) return
        setWindowOpen(status.open)
        setWindowUrl(status.url)
      } catch {
        // 窗口状态查询失败不影响继续操作
      }
    }
    void check()
    const timer = window.setInterval(() => void check(), 1000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [xmuWindowStatus])

  const closeAll = () => {
    void closeXmuWindow().catch(() => undefined)
    onClose()
  }

  const doOpen = async () => {
    setBusy('open')
    try {
      await openXmuWindow()
      setWindowOpen(true)
    } catch (error) {
      toast.fail(error)
    } finally {
      setBusy(null)
    }
  }

  const doRead = async (keepForm = false) => {
    setBusy('read')
    try {
      const result = await readXmuTimetable()
      setPreview(result)
      if (!keepForm) {
        const existing = data.schedule.semesters.find((item) => item.name === result.semesterName)
        setSemesterName(existing?.name ?? result.semesterName)
        setStartDate(existing?.startDate || mondayOfCurrentWeek())
        setTotalWeeks(existing?.totalWeeks ?? result.totalWeeks)
        setReplace(false)
      }
      toast.notify(`读取到 ${result.entries.length} 条课程安排`)
    } catch (error) {
      toast.fail(error)
    } finally {
      setBusy(null)
    }
  }

  const cleanedEntries = preview
    ? preview.entries.map((entry) => ({ ...entry, name: cleanXmuCourseName(entry.name) }))
    : []
  const targetExisting = data.schedule.semesters.find((item) => item.name === semesterName.trim())
  const existingEntryCount = targetExisting
    ? data.schedule.entries.filter((entry) => entry.semesterId === targetExisting.id).length
    : 0

  const changeSemesterName = (value: string) => {
    setSemesterName(value)
    const existing = data.schedule.semesters.find((item) => item.name === value.trim())
    if (existing) {
      setStartDate(existing.startDate)
      setTotalWeeks(existing.totalWeeks)
    }
  }

  const doCommit = async () => {
    if (!preview) return
    const name = semesterName.trim()
    if (!name) {
      toast.fail(new Error('请填写学期名称'))
      return
    }
    const normalizedDate = normalizeDateInput(startDate)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(normalizedDate) || !isValidPartialDate(normalizedDate)) {
      toast.fail(new Error('请填写完整的开学日期，例如 2026-09-07'))
      return
    }
    if (!Number.isInteger(totalWeeks) || totalWeeks < 1 || totalWeeks > 52) {
      toast.fail(new Error('总周数需要在 1–52 之间'))
      return
    }
    setBusy('commit')
    try {
      const result = await commitXmuTimetable({
        semesterId: targetExisting?.id,
        semesterName: name,
        startDate: normalizedDate,
        totalWeeks,
        entries: cleanedEntries,
        replace: Boolean(targetExisting && replace),
      })
      const parts = [`新增 ${result.summary.added} 条`]
      if (result.summary.updated) parts.push(`更新 ${result.summary.updated} 条`)
      if (result.summary.skipped) parts.push(`跳过 ${result.summary.skipped} 条`)
      toast.notify(`厦大课表导入完成：${parts.join('，')}`)
      closeAll()
    } catch (error) {
      toast.fail(error)
    } finally {
      setBusy(null)
    }
  }

  return (
    <Modal
      title={preview ? '确认导入厦大课表' : '从厦大教务导入课程表'}
      size={preview ? 'wide' : 'normal'}
      closeOnOverlay={false}
      onClose={closeAll}
      footer={
        preview ? (
          <>
            <button className="btn" disabled={busy !== null} onClick={closeAll}>
              取消
            </button>
            <button className="btn" disabled={busy !== null} onClick={() => void doRead(true)}>
              <RefreshCw size={14} /> 重新读取
            </button>
            <button
              className="btn btn-primary"
              disabled={busy !== null || cleanedEntries.length === 0}
              onClick={() => void doCommit()}
            >
              {busy === 'commit' ? '正在导入…' : `导入 ${cleanedEntries.length} 条课程`}
            </button>
          </>
        ) : (
          <>
            <button className="btn" onClick={closeAll}>
              取消
            </button>
            <button className="btn" disabled={busy !== null} onClick={() => void doOpen()}>
              <ExternalLink size={14} /> {windowOpen ? '聚焦教务窗口' : '重新打开教务窗口'}
            </button>
            <button
              className="btn btn-primary"
              disabled={busy !== null}
              onClick={() => void doRead()}
            >
              {busy === 'read' ? '正在读取…' : '读取当前课表'}
            </button>
          </>
        )
      }
    >
      {!preview ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="alert">
            <GraduationCap size={16} />
            <span>
              请在教务窗口中自行登录。本应用不会读取或保存你的账号密码；登录会话仅本次运行有效，关闭应用后自动清除。
            </span>
          </div>
          <ol className="xmu-steps">
            <li>在弹出的窗口中完成厦门大学统一身份认证登录。</li>
            <li>进入「我的课表APP」，等待课表显示；必要时切换一次周次。</li>
            <li>回到本窗口点击「读取当前课表」，确认预览后再导入。</li>
          </ol>
          <div className="small muted">
            教务窗口状态：
            {windowOpen ? `已打开${windowUrl ? `（${windowUrl}）` : ''}` : '未打开或已关闭'}
          </div>
        </div>
      ) : (
        <>
          <div className="alert" style={{ marginBottom: 14 }}>
            <GraduationCap size={16} />
            <span>
              读取到 {preview.entries.length} 条课程安排（解析了 {preview.capturedResponses} 个接口响应）。请确认学期信息后导入。
            </span>
          </div>
          <div className="form-grid">
            <Field label="学期名称" hint="与已有学期同名时会更新该学期">
              <TextInput value={semesterName} onChange={changeSemesterName} placeholder="例如：2026-2027 学年第一学期" />
            </Field>
            <Field label="开学日期" hint="填写第 1 周周一，用于计算当前周和课程日期">
              <TextInput value={startDate} onChange={setStartDate} placeholder="2026-09-07" />
            </Field>
            <Field label="总周数">
              <input
                type="number"
                min={1}
                max={52}
                value={totalWeeks}
                onChange={(event) => setTotalWeeks(Number(event.target.value))}
              />
            </Field>
          </div>
          {targetExisting ? (
            <div className="small muted" style={{ marginTop: 10 }}>
              将导入到已有学期「{targetExisting.name}」，当前已有 {existingEntryCount} 条课程安排。
            </div>
          ) : (
            <div className="small muted" style={{ marginTop: 10 }}>
              将新建学期「{semesterName.trim() || '未命名学期'}」。
            </div>
          )}
          <label className="checkbox-row" style={{ marginTop: 10 }}>
            <input
              type="checkbox"
              checked={replace}
              disabled={!targetExisting}
              onChange={(event) => setReplace(event.target.checked)}
            />
            替换该学期现有课程（不勾选则按课程和时间合并去重）
          </label>

          <div className="xmu-preview-list">
            <div className="xmu-preview-row head">
              <span>课程</span>
              <span>上课时间</span>
              <span>周次</span>
              <span>教师 / 教室</span>
            </div>
            {cleanedEntries.map((entry, index) => (
              <div className="xmu-preview-row" key={`${entry.name}-${entry.weekday}-${entry.startPeriod}-${index}`}>
                <span>
                  <strong>{entry.name}</strong>
                </span>
                <span>
                  {weekdayLabel(entry.weekday)} 第 {entry.startPeriod}
                  {entry.endPeriod > entry.startPeriod ? `-${entry.endPeriod}` : ''} 节
                </span>
                <span>{formatWeekRule(entry)}</span>
                <span>{[entry.teacher, entry.location].filter(Boolean).join(' · ') || '—'}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </Modal>
  )
}
