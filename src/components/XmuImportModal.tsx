import { createElement, useCallback, useRef, useState } from 'react'
import { AlertTriangle, GraduationCap, RefreshCw } from 'lucide-react'
import { isValidPartialDate, normalizeDateInput } from '../../shared/date'
import {
  findScheduleConflicts,
  formatWeekNumbers,
  formatWeekRule,
  formatYmd,
  weekdayLabel,
} from '../../shared/schedule'
import {
  XMU_DOM_EXTRACT_SCRIPT,
  cleanXmuCourseName,
  parseXmuDomBlocks,
  type XmuDomBlock,
  type XmuTimetablePreview,
} from '../../shared/xmu'
import { useArchive } from '../lib/archive'
import { useToast } from '../lib/toast'
import { Field, Modal, TextInput } from './ui'

interface XmuWebviewElement extends HTMLElement {
  executeJavaScript(code: string): Promise<unknown>
  getURL(): string
  reload(): void
}

const XMU_HOME_URL = 'https://jw.xmu.edu.cn/'
let lastXmuUrl = XMU_HOME_URL

function isXmuTimetableUrl(url: string): boolean {
  return /^https?:\/\//i.test(url) && /wdkbapp/i.test(url)
}

function mondayOfCurrentWeek(): string {
  const now = new Date()
  const day = now.getDay()
  const diff = day === 0 ? -6 : 1 - day
  return formatYmd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff))
}

export function XmuImportModal({ onClose }: { onClose: () => void }) {
  const { data, commitXmuTimetable } = useArchive()
  const toast = useToast()
  const webviewRef = useRef<XmuWebviewElement | null>(null)
  const handleWebviewRef = useCallback((node: XmuWebviewElement | null) => {
    webviewRef.current = node
    if (!node) return
    const remember = () => {
      try {
        const url = node.getURL()
        if (isXmuTimetableUrl(url)) lastXmuUrl = url
      } catch {
        // 页面尚未加载完成时忽略
      }
    }
    node.addEventListener('did-navigate', remember)
    node.addEventListener('did-navigate-in-page', remember)
    remember()
  }, [])
  const [busy, setBusy] = useState<string | null>(null)
  const [preview, setPreview] = useState<XmuTimetablePreview | null>(null)
  const [semesterName, setSemesterName] = useState('')
  const [startDate, setStartDate] = useState(mondayOfCurrentWeek())
  const [totalWeeks, setTotalWeeks] = useState(16)
  const [replace, setReplace] = useState(false)

  const doReload = () => {
    webviewRef.current?.reload()
  }

  const doRead = async (keepForm = false) => {
    const view = webviewRef.current
    if (!view) {
      toast.fail(new Error('教务页面还没有准备好，请稍后再试'))
      return
    }
    setBusy('read')
    try {
      let result: { term?: string; blocks?: XmuDomBlock[] }
      try {
        result = (await view.executeJavaScript(XMU_DOM_EXTRACT_SCRIPT)) as {
          term?: string
          blocks?: XmuDomBlock[]
        }
      } catch {
        throw new Error('教务页面尚未加载完成，请等待页面加载后重试')
      }
      const blocks = Array.isArray(result?.blocks) ? result.blocks : []
      if (blocks.length === 0) {
        throw new Error('还没有读取到课表数据，请先登录并进入「我的课表APP」，等待课表显示后再读取')
      }
      const currentUrl = view.getURL() || XMU_HOME_URL
      if (isXmuTimetableUrl(currentUrl)) lastXmuUrl = currentUrl
      const parsed = parseXmuDomBlocks(blocks, result?.term || '厦大教务导入', currentUrl)
      if (!parsed) throw new Error('没有识别到有效课程，请确认已进入「我的课表APP」')
      setPreview(parsed)
      if (!keepForm) {
        const existing = data.schedule.semesters.find((item) => item.name === parsed.semesterName)
        setSemesterName(existing?.name ?? parsed.semesterName)
        setStartDate(existing?.startDate || mondayOfCurrentWeek())
        setTotalWeeks(existing?.totalWeeks ?? parsed.totalWeeks)
        setReplace(false)
      }
      toast.notify(`读取到 ${parsed.entries.length} 条课程安排`)
    } catch (error) {
      toast.fail(error)
    } finally {
      setBusy(null)
    }
  }

  const cleanedEntries = preview
    ? preview.entries.map((entry) => ({ ...entry, name: cleanXmuCourseName(entry.name) }))
    : []
  const uniqueCourseCount = new Set(cleanedEntries.map((entry) => entry.name)).size
  const conflicts = findScheduleConflicts(cleanedEntries)
  const conflictEntries = new Set(
    conflicts.flatMap((conflict) => [conflict.first, conflict.second]),
  )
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
      onClose()
    } catch (error) {
      toast.fail(error)
    } finally {
      setBusy(null)
    }
  }

  return (
    <Modal
      title={preview ? '确认导入厦大课表' : '从厦大教务导入课程表'}
      size="wide"
      closeOnOverlay={false}
      onClose={onClose}
      footer={
        preview ? (
          <>
            <button className="btn" disabled={busy !== null} onClick={onClose}>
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
              {busy === 'commit'
                ? '正在导入…'
                : `导入 ${uniqueCourseCount} 门课程 / ${cleanedEntries.length} 条安排`}
            </button>
          </>
        ) : (
          <>
            <button className="btn" onClick={onClose}>
              取消
            </button>
            <button className="btn" disabled={busy !== null} onClick={doReload}>
              <RefreshCw size={14} /> 重新加载页面
            </button>
            <button className="btn btn-primary" disabled={busy !== null} onClick={() => void doRead()}>
              {busy === 'read' ? '正在读取…' : '读取当前课表'}
            </button>
          </>
        )
      }
    >
      <div className="xmu-embed-layout" style={preview ? { display: 'none' } : undefined}>
        <div className="xmu-embed-side">
          <div className="alert">
            <GraduationCap size={16} />
            <span>在右侧页面完成厦门大学统一身份认证登录，本应用不会读取或保存你的账号密码。</span>
          </div>
          <ol className="xmu-steps">
            <li>在右侧内嵌页面完成统一身份认证登录。</li>
            <li>进入「我的课表APP」，等待课表显示。</li>
            <li>点击下方「读取当前课表」，确认预览后再导入。</li>
          </ol>
          <div className="small muted">
            登录会话仅本次运行有效，关闭应用后自动清除。若页面加载异常，可点击「重新加载页面」。
          </div>
        </div>
        <div className="xmu-embed-main">
          {createElement('webview', {
            ref: handleWebviewRef,
            src: lastXmuUrl,
            partition: 'xmu-ehall',
            allowpopups: '',
            style: {
              width: '100%',
              height: '560px',
              border: '1px solid var(--border)',
              borderRadius: '8px',
              background: '#fff',
              display: 'flex',
            },
          })}
        </div>
      </div>

      {preview ? (
        <>
          <div className="alert" style={{ marginBottom: 14 }}>
            <GraduationCap size={16} />
            <span>
              识别到 {uniqueCourseCount} 门课程 / {cleanedEntries.length} 条上课安排，请确认学期信息后导入。
            </span>
          </div>
          {conflicts.length > 0 ? (
            <div className="alert" style={{ marginBottom: 14 }}>
              <AlertTriangle size={16} />
              <span>
                检测到 {conflicts.length} 处时间冲突：
                {conflicts
                  .slice(0, 5)
                  .map(
                    (conflict) =>
                      `${conflict.first.name} 与 ${conflict.second.name}（${weekdayLabel(conflict.weekday)} 第 ${conflict.startPeriod}${
                        conflict.endPeriod > conflict.startPeriod ? `-${conflict.endPeriod}` : ''
                      } 节，第 ${formatWeekNumbers(conflict.weeks)} 周）`,
                  )
                  .join('；')}
                {conflicts.length > 5 ? ' 等' : ''}
              </span>
            </div>
          ) : null}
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
              <div
                className={conflictEntries.has(entry) ? 'xmu-preview-row conflict' : 'xmu-preview-row'}
                key={`${entry.name}-${entry.weekday}-${entry.startPeriod}-${index}`}
              >
                <span>
                  <strong>{entry.name}</strong>
                  {conflictEntries.has(entry) ? (
                    <span className="badge warn" style={{ marginLeft: 6 }}>
                      冲突
                    </span>
                  ) : null}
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
      ) : null}
    </Modal>
  )
}
