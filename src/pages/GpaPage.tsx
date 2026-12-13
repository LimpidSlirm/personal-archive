import { useMemo, useState } from 'react'
import {
  CheckSquare,
  Download,
  FileUp,
  GraduationCap,
  RefreshCw,
  Square,
  Trash2,
  Upload,
} from 'lucide-react'
import type { CourseRecord } from '../../shared/types'
import { computeCourseStats } from '../../shared/gpa'
import { useArchive } from '../lib/archive'
import { useToast } from '../lib/toast'
import { ConfirmDialog, EmptyState, PageHead } from '../components/ui'

const TERM_ALL = '全部学期'

export default function GpaPage() {
  const { data, importCourses, exportCoursesJson, importCoursesJson, setCoursesIncluded, removeCourse, clearCourses } =
    useArchive()
  const toast = useToast()
  const [term, setTerm] = useState(TERM_ALL)
  const [busy, setBusy] = useState<string | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)

  const terms = useMemo(() => {
    const set = new Set(data.courses.map((course) => course.term))
    return [TERM_ALL, ...[...set].sort((a, b) => a.localeCompare(b, 'zh-CN'))]
  }, [data.courses])

  const visible = useMemo(
    () => (term === TERM_ALL ? data.courses : data.courses.filter((course) => course.term === term)),
    [data.courses, term],
  )

  const stats = useMemo(() => computeCourseStats(visible), [visible])
  const overall = useMemo(() => computeCourseStats(data.courses), [data.courses])

  const gradeable = (course: CourseRecord) => course.credit !== null && course.gpa !== null
  const selectedCount = visible.filter((course) => course.included && gradeable(course)).length
  const gradeableCount = visible.filter(gradeable).length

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
    run('import', async () => {
      const summaries = await importCourses()
      if (summaries.length === 0) return
      const added = summaries.reduce((sum, item) => sum + item.added, 0)
      const updated = summaries.reduce((sum, item) => sum + item.updated, 0)
      const skipped = summaries.reduce((sum, item) => sum + item.skipped, 0)
      toast.notify(`导入完成：新增 ${added}，更新 ${updated}，跳过 ${skipped}`)
      setTerm(TERM_ALL)
    })

  const doImportJson = () =>
    run('import-json', async () => {
      const imported = await importCoursesJson()
      if (imported > 0) toast.notify(`已从 JSON 导入 ${imported} 条成绩`)
    })

  const doExportJson = () =>
    run('export-json', async () => {
      const file = await exportCoursesJson()
      if (file) toast.notify(`已导出：${file}`)
    })

  const toggle = (course: CourseRecord) => {
    if (!gradeable(course)) return
    void setCoursesIncluded([course.id], !course.included).catch((error) => toast.fail(error))
  }

  const selectAll = () =>
    run('all', async () => {
      await setCoursesIncluded(visible.filter(gradeable).map((course) => course.id), true)
    })

  const selectNone = () =>
    run('none', async () => {
      await setCoursesIncluded(visible.map((course) => course.id), false)
    })

  const gradeableCourses = visible.filter(gradeable)
  const generalEdu = visible.filter((course) => course.category.includes('通识教育'))
  const generalIncluded = generalEdu.filter((course) => course.included).length

  return (
    <>
      <PageHead
        title="成绩与绩点"
        description="导入教务系统导出的成绩单 CSV，按学期筛选、勾选课程并计算加权 GPA。"
        actions={
          <>
            <button className="btn" disabled={busy !== null} onClick={doImportJson}>
              <Upload size={15} /> 导入 JSON
            </button>
            <button className="btn" disabled={busy !== null || data.courses.length === 0} onClick={doExportJson}>
              <Download size={15} /> 导出 JSON
            </button>
            <button className="btn btn-primary" disabled={busy !== null} onClick={doImportCsv}>
              <FileUp size={15} /> {busy === 'import' ? '导入中…' : '导入成绩单 CSV'}
            </button>
          </>
        }
      />

      {data.courses.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<GraduationCap size={26} />}
            title="还没有成绩数据"
            hint="在教务系统导出「全部成绩查询.csv」，再点击右上角导入。也可导入之前导出的成绩 JSON。成绩会保存在本机资料库，随时可继续调整勾选。"
            action={
              <button className="btn btn-primary btn-sm" onClick={doImportCsv}>
                导入成绩单
              </button>
            }
          />
        </div>
      ) : (
        <div className="gpa-layout">
          <aside className="gpa-side">
            <div className="card card-pad">
              <div className="split-head" style={{ marginBottom: 8 }}>
                <h2>学期</h2>
                <div className="right">
                  <span className="muted small">共 {terms.length - 1} 个</span>
                </div>
              </div>
              <div className="term-list">
                {terms.map((item) => (
                  <button
                    key={item}
                    className={item === term ? 'term-item active' : 'term-item'}
                    onClick={() => setTerm(item)}
                  >
                    {item}
                    <span className="muted small">
                      {item === TERM_ALL
                        ? data.courses.length
                        : data.courses.filter((course) => course.term === item).length}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="card card-pad">
              <div className="split-head" style={{ marginBottom: 8 }}>
                <h2>已修学分</h2>
              </div>
              <div className="credit-list">
                {stats.categoryCredits.map((item) => (
                  <div className="credit-row" key={item.category}>
                    <span>{item.category}</span>
                    <strong>{item.credits.toFixed(2)}</strong>
                  </div>
                ))}
              </div>
              <div className="credit-total">
                <span>合计</span>
                <strong>{stats.earnedCredits.toFixed(2)} 分</strong>
              </div>
              {overall.earnedCredits !== stats.earnedCredits ? (
                <p className="small muted" style={{ margin: '8px 0 0' }}>
                  全部学期累计 {overall.earnedCredits.toFixed(2)} 分
                </p>
              ) : null}
            </div>
          </aside>

          <section className="card gpa-main">
            <div className="gpa-toolbar">
              <div className="segmented">共 {visible.length} 门课程</div>
              <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                <button className="btn btn-sm" disabled={busy !== null} onClick={selectAll}>
                  <CheckSquare size={13} /> 全选
                </button>
                <button className="btn btn-sm" disabled={busy !== null} onClick={selectNone}>
                  <Square size={13} /> 全不选
                </button>
                <button
                  className="btn btn-sm"
                  title="重新导入成绩单"
                  disabled={busy !== null}
                  onClick={doImportCsv}
                >
                  <RefreshCw size={13} /> 重新导入
                </button>
                <button className="btn btn-sm btn-danger" onClick={() => setConfirmClear(true)}>
                  <Trash2 size={13} /> 清空
                </button>
              </div>
            </div>

            {generalEdu.length && generalIncluded === 0 ? (
              <div className="small muted" style={{ padding: '0 16px 10px' }}>
                通识教育课程默认不计入 GPA，可手动勾选。
              </div>
            ) : null}

            <div className="gpa-table">
              <div className="gpa-head">
                <span>计入</span>
                <span>课程名称</span>
                <span>课程类别</span>
                <span>课程性质</span>
                <span>学分</span>
                <span>绩点</span>
                <span />
              </div>
              {visible.map((course) => {
                const usable = gradeable(course)
                const isGeneral = course.category.includes('通识教育')
                return (
                  <div
                    className={
                      usable ? 'gpa-row' : 'gpa-row disabled'
                    }
                    key={course.id}
                  >
                    <span>
                      <input
                        type="checkbox"
                        checked={course.included && usable}
                        disabled={!usable || busy !== null}
                        onChange={() => toggle(course)}
                        title={usable ? '计入 GPA' : '缺少学分或绩点，无法计入'}
                      />
                    </span>
                    <span
                      className="gpa-name"
                      style={isGeneral && usable ? { color: 'var(--accent)' } : undefined}
                      title={course.name}
                    >
                      {course.name}
                    </span>
                    <span className="gpa-cell">{course.category}</span>
                    <span className="gpa-cell">{course.property}</span>
                    <span className="gpa-cell">{course.credit === null ? '—' : course.credit.toFixed(1)}</span>
                    <span className="gpa-cell">{course.gpa === null ? '—' : course.gpa.toFixed(2)}</span>
                    <span>
                      <button
                        className="icon-btn"
                        title="删除这门课程"
                        onClick={() =>
                          run('delete', async () => {
                            await removeCourse(course.id)
                            toast.notify('已删除该课程')
                          })
                        }
                      >
                        <Trash2 size={13} />
                      </button>
                    </span>
                  </div>
                )
              })}
            </div>

            <div className="gpa-summary">
              <div>
                <span className="label">已修学分</span>
                <strong>{stats.earnedCredits.toFixed(2)}</strong>
              </div>
              <div>
                <span className="label">参与计算学分</span>
                <strong>{stats.selectedCredits.toFixed(2)}</strong>
              </div>
              <div>
                <span className="label">计入课程</span>
                <strong>
                  {selectedCount}/{gradeableCount}
                </strong>
              </div>
              <div className="gpa-value">
                <span className="label">
                  {term === TERM_ALL ? '总加权 GPA' : '本学期加权 GPA'}
                </span>
                <strong>{stats.weightedGpa.toFixed(4)}</strong>
              </div>
            </div>
          </section>
        </div>
      )}

      {confirmClear ? (
        <ConfirmDialog
          title="清空成绩数据"
          message="确定删除所有已导入的课程成绩吗？此操作不可撤销，可先导出 JSON 备份。"
          confirmText="清空成绩"
          onClose={() => setConfirmClear(false)}
          onConfirm={async () => {
            setConfirmClear(false)
            await run('clear', async () => {
              await clearCourses()
              setTerm(TERM_ALL)
              toast.notify('成绩数据已清空')
            })
          }}
        />
      ) : null}
    </>
  )
}
