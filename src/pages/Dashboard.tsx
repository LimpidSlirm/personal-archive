import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  FilePlus2,
  FileText,
  FolderOpen,
  GraduationCap,
  Plus,
  Trophy,
} from 'lucide-react'
import type { FileRecord } from '../../shared/types'
import { useArchive } from '../lib/archive'
import { computeCourseStats } from '../../shared/gpa'
import {
  activeScheduleSemester,
  formatYmd,
  nextScheduleOccurrence,
  occurrencesOnDate,
  periodRangeLabel,
  semesterWeekOn,
  weekdayLabel,
} from '../../shared/schedule'
import { formatBytes, formatDate, formatDateTime, daysUntil, sortByDateDesc, EXPERIENCE_LABEL } from '../lib/format'
import { Avatar } from '../components/Avatar'
import { FilePickerModal } from '../components/FilePickerModal'
import { EmptyState, PageHead } from '../components/ui'
import type { Route } from '../App'

export default function Dashboard({
  navigate,
  onOpenFile,
}: {
  navigate: (route: Route) => void
  onOpenFile: (file: FileRecord) => void
}) {
  const { data, fileMap } = useArchive()
  const [adding, setAdding] = useState(false)
  const { profile } = data

  const contacts = [profile.phone, profile.email, profile.location, profile.website].filter(Boolean)

  const expiring = useMemo(
    () =>
      data.documents
        .map((document) => ({ document, days: daysUntil(document.expiryDate) }))
        .filter((entry) => entry.days !== null && entry.days <= 120)
        .sort((a, b) => (a.days ?? 0) - (b.days ?? 0)),
    [data.documents],
  )

  const recentFiles = useMemo(
    () => sortByDateDesc(data.files, (file) => file.createdAt).slice(0, 4),
    [data.files],
  )

  const latestExperience = useMemo(
    () => sortByDateDesc(data.experiences, (item) => item.startDate)[0],
    [data.experiences],
  )

  const latestAwards = useMemo(
    () => sortByDateDesc(data.awards, (award) => award.date).slice(0, 4),
    [data.awards],
  )

  const gpaStats = useMemo(() => computeCourseStats(data.courses), [data.courses])

  const activeSemester = useMemo(() => activeScheduleSemester(data.schedule), [data.schedule])
  const activeWeek = activeSemester ? semesterWeekOn(activeSemester) : null
  const todayClasses = useMemo(() => occurrencesOnDate(data.schedule), [data.schedule])
  const nextClass = useMemo(() => nextScheduleOccurrence(data.schedule), [data.schedule])
  const activeEntries = activeSemester
    ? data.schedule.entries.filter((entry) => entry.semesterId === activeSemester.id)
    : []

  const stats: Array<{ label: string; value: number; hint: string; route: Route }> = [
    { label: '教育经历', value: data.educations.length, hint: '学校与专业', route: { name: 'education' } },
    { label: '工作 / 项目', value: data.experiences.length, hint: '经历记录', route: { name: 'experience' } },
    { label: '技能', value: data.skills.length, hint: '能力清单', route: { name: 'skills' } },
    { label: '荣誉奖项', value: data.awards.length, hint: '获奖记录', route: { name: 'awards' } },
    { label: '证件', value: data.documents.length, hint: '证件与有效期', route: { name: 'documents' } },
    { label: '学生工作', value: data.studentWorks.length, hint: '任职与证明', route: { name: 'studentWork' } },
    { label: '四六级', value: data.englishTests.length, hint: '历次成绩', route: { name: 'englishTests' } },
    {
      label: '课程表',
      value: activeEntries.length,
      hint: activeSemester ? activeSemester.name : '暂未创建学期',
      route: { name: 'schedule' },
    },
    { label: '文件', value: data.files.length, hint: '资料库文件', route: { name: 'files' } },
  ]

  const gpaCard = {
    label: '加权 GPA',
    value: gpaStats.weightedGpa,
    hint: `${gpaStats.selectedCredits.toFixed(1)} 学分参与计算`,
    route: { name: 'gpa' } as Route,
  }

  return (
    <>
      <PageHead
        title="概览"
        description="所有个人资料集中在这里，数据只保存在本机。"
        actions={
          <>
            <button className="btn" onClick={() => setAdding(true)}>
              <FilePlus2 size={15} /> 添加文件
            </button>
            <button className="btn btn-primary" onClick={() => navigate({ name: 'profile' })}>
              <Plus size={15} /> 编辑个人资料
            </button>
          </>
        }
      />

      <div className="card hero">
        <Avatar file={profile.avatarFileId ? fileMap.get(profile.avatarFileId) : undefined} profile={profile} />
        <div style={{ minWidth: 0 }}>
          <h2>{profile.fullName || '还没有填写姓名'}</h2>
          <div className="sub">
            {[profile.englishName, latestExperience ? `${latestExperience.org} · ${latestExperience.role}` : '']
              .filter(Boolean)
              .join(' · ') || '点击「编辑个人资料」补充基本信息'}
          </div>
          <p className="bio">{profile.bio || '这里可以写一段自我介绍：专业方向、关注领域、正在做的事。'}</p>
          {contacts.length ? (
            <div className="contact-chips">
              {contacts.map((value) => (
                <span className="tag" key={value}>
                  {value}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      <div className="grid grid-3" style={{ marginTop: 14 }}>
        {stats.map((stat) => (
          <div className="card kpi" key={stat.label} onClick={() => navigate(stat.route)}>
            <span className="label">{stat.label}</span>
            <span className="value">{stat.value}</span>
            <span className="hint">{stat.hint}</span>
          </div>
        ))}
        <div className="card kpi" key={gpaCard.label} onClick={() => navigate(gpaCard.route)}>
          <span className="label">{gpaCard.label}</span>
          <span className="value">
            {data.courses.length ? gpaCard.value.toFixed(4) : '—'}
          </span>
          <span className="hint">
            {data.courses.length ? gpaCard.hint : '导入成绩单后显示'}
          </span>
        </div>
      </div>

      {expiring.length ? (
        <div className="alert" style={{ marginTop: 16 }}>
          <AlertTriangle size={15} />
          <span>
            {expiring.length} 个证件临近到期或已过期：
            {expiring
              .slice(0, 3)
              .map((entry) =>
                entry.days === null
                  ? entry.document.title
                  : `${entry.document.title}（${entry.days < 0 ? `已过期 ${-entry.days} 天` : `${entry.days} 天后`}）`,
              )
              .join('、')}
            <button
              className="btn btn-sm"
              style={{ marginLeft: 10 }}
              onClick={() => navigate({ name: 'documents' })}
            >
              查看
            </button>
          </span>
        </div>
      ) : null}

      <section className="card card-pad" style={{ marginTop: 16 }}>
        <div className="split-head">
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <CalendarDays size={16} /> 今日课程
          </h2>
          <div className="right">
            {activeSemester ? (
              <span className="tag">
                {activeSemester.name}
                {activeWeek ? ` · 第 ${activeWeek} 周` : ''}
              </span>
            ) : null}
            <button className="btn btn-sm" onClick={() => navigate({ name: 'schedule' })}>
              课程表 <ArrowRight size={13} />
            </button>
          </div>
        </div>
        {todayClasses.length ? (
          <div className="schedule-today-list">
            {todayClasses.map((item) => (
              <div className="schedule-today-item" key={`${item.entry.id}-${item.date}`}>
                <span className="schedule-color-dot" style={{ background: item.entry.color }} />
                <div className="grow">
                  <strong>{item.entry.name}</strong>
                  <span className="small muted">
                    {[
                      periodRangeLabel(item.entry, data.schedule.periods),
                      item.entry.location,
                      item.entry.teacher,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </div>
              </div>
            ))}
          </div>
        ) : activeSemester ? (
          <div className="small muted">
            {formatYmd(new Date())} 今天没有课程。
            {nextClass ? (
              <>
                {' '}
                下一节：{nextClass.entry.name}（{nextClass.date} {weekdayLabel(nextClass.entry.weekday)}{' '}
                {periodRangeLabel(nextClass.entry, data.schedule.periods)}）
              </>
            ) : (
              ' 当前学期暂无后续课程安排。'
            )}
          </div>
        ) : (
          <div className="small muted">
            还没有课程表，点击「课程表」创建学期并添加课程。
          </div>
        )}
      </section>

      <div className="grid grid-2" style={{ marginTop: 20 }}>
        <section className="card">
          <div className="split-head" style={{ padding: '14px 16px 0' }}>
            <h2>最近加入的文件</h2>
            <div className="right">
              <button className="btn btn-sm" onClick={() => navigate({ name: 'files' })}>
                全部 <ArrowRight size={13} />
              </button>
            </div>
          </div>
          {recentFiles.length ? (
            <div className="list">
              {recentFiles.map((file) => (
                <div className="list-row" key={file.id} style={{ cursor: 'pointer' }} onClick={() => onOpenFile(file)}>
                  <div style={{ width: 44, flex: '0 0 44px' }}>
                    <div
                      style={{
                        height: 44,
                        borderRadius: 8,
                        display: 'grid',
                        placeItems: 'center',
                        background: 'var(--surface-2)',
                        color: 'var(--muted)',
                      }}
                    >
                      <FileText size={17} />
                    </div>
                  </div>
                  <div className="grow">
                    <h3 style={{ fontSize: 13 }}>{file.originalName}</h3>
                    <div className="meta">
                      <span>{file.category}</span>
                      <span>{formatBytes(file.size)}</span>
                      <span>{formatDateTime(file.createdAt)}</span>
                    </div>
                  </div>
                  <FolderOpen size={15} className="muted" />
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<FolderOpen size={22} />}
              title="还没有文件"
              hint="把证件照、证书扫描件、简历等拖进资料库，随时可以搜索和预览。"
              action={
                <button className="btn btn-sm btn-primary" onClick={() => setAdding(true)}>
                  添加第一个文件
                </button>
              }
            />
          )}
        </section>

        <section className="card">
          <div className="split-head" style={{ padding: '14px 16px 0' }}>
            <h2>荣誉奖项</h2>
            <div className="right">
              <button className="btn btn-sm" onClick={() => navigate({ name: 'awards' })}>
                全部 <ArrowRight size={13} />
              </button>
            </div>
          </div>
          {latestAwards.length ? (
            <div className="list">
              {latestAwards.map((award) => (
                <div className="list-row" key={award.id}>
                  <Trophy size={16} style={{ marginTop: 4, color: 'var(--warning)' }} />
                  <div className="grow">
                    <h3 style={{ fontSize: 13 }}>{award.title}</h3>
                    <div className="meta">
                      {award.issuer ? <span>{award.issuer}</span> : null}
                      {award.level ? <span className="badge">{award.level}</span> : null}
                      {award.date ? <span>{formatDate(award.date)}</span> : null}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<Trophy size={22} />}
              title="还没有荣誉记录"
              hint="记录获奖名称、颁发单位、级别，并把证书扫描件附在一起。"
              action={
                <button className="btn btn-sm btn-primary" onClick={() => navigate({ name: 'awards' })}>
                  添加荣誉
                </button>
              }
            />
          )}
        </section>
      </div>

      <div className="section-title">教育与经历</div>
      <div className="grid grid-2">
        {data.educations.slice(0, 3).map((item) => (
          <div className="card card-pad" key={item.id}>
            <div style={{ display: 'flex', gap: 10 }}>
              <GraduationCap size={17} style={{ marginTop: 3, color: 'var(--muted)' }} />
              <div>
                <strong>{item.school}</strong>
                <div className="muted small">
                  {[item.major, item.degree, `${formatDate(item.startDate)} - ${formatDate(item.endDate) || '至今'}`]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              </div>
            </div>
          </div>
        ))}
        {data.experiences.slice(0, 1).map((item) => (
          <div className="card card-pad" key={item.id}>
            <div style={{ display: 'flex', gap: 10 }}>
              <span className="badge">{EXPERIENCE_LABEL[item.kind]}</span>
              <div>
                <strong>{item.org}</strong>
                <div className="muted small">
                  {[item.role, `${formatDate(item.startDate)} - ${formatDate(item.endDate) || '至今'}`]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {adding ? <FilePickerModal onClose={() => setAdding(false)} /> : null}
    </>
  )
}
