import { useMemo, useState } from 'react'
import {
  Award,
  Briefcase,
  Building2,
  CalendarDays,
  FileText,
  GitBranch,
  GraduationCap,
  IdCard,
  Languages,
  Layers,
} from 'lucide-react'
import type { FieldDef, FileRecord } from '../../shared/types'
import { formatWeekRule, groupScheduleEntries, occurrencesForEntry, weekdayLabel } from '../../shared/schedule'
import { useArchive } from '../lib/archive'
import { formatDate, yearOf, EXPERIENCE_LABEL } from '../lib/format'
import { EmptyState, PageHead } from '../components/ui'

type Kind =
  | 'education'
  | 'experience'
  | 'studentWork'
  | 'award'
  | 'document'
  | 'englishTest'
  | 'schedule'
  | 'file'
  | 'custom'
type FilterKind = Exclude<Kind, 'file'>

interface Event {
  id: string
  kind: Kind
  date: string
  title: string
  subtitle: string
  description: string
  fileId?: string
}

const KIND_META: Record<Kind, { label: string; icon: typeof GitBranch }> = {
  education: { label: '教育', icon: GraduationCap },
  experience: { label: '经历', icon: Briefcase },
  award: { label: '荣誉', icon: Award },
  document: { label: '证件', icon: IdCard },
  studentWork: { label: '学生工作', icon: Building2 },
  englishTest: { label: '四六级', icon: Languages },
  schedule: { label: '课程', icon: CalendarDays },
  file: { label: '文件', icon: FileText },
  custom: { label: '自定', icon: Layers },
}

export default function TimelinePage({ onOpenFile }: { onOpenFile: (file: FileRecord) => void }) {
  const { data, fileMap } = useArchive()
  const [view, setView] = useState<'overview' | 'files'>('overview')
  const [filter, setFilter] = useState<'all' | FilterKind>('all')
  const [year, setYear] = useState('all')

  const events = useMemo(() => {
    const list: Event[] = []

    const pushExtraDates = (
      kind: Kind,
      fields: FieldDef[],
      records: Array<{ id: string; title: string; subtitle: string; extra: Record<string, string> }>,
    ) => {
      const dateFields = fields.filter((field) => field.showInTimeline && field.type === 'date')
      for (const field of dateFields) {
        for (const record of records) {
          const value = record.extra[field.id]
          if (!value) continue
          list.push({
            id: `${record.id}-${field.id}`,
            kind,
            date: value,
            title: `${record.title} · ${field.name}`,
            subtitle: record.subtitle,
            description: '',
          })
        }
      }
    }

    for (const item of data.educations) {
      list.push({
        id: item.id,
        kind: 'education',
        date: item.startDate,
        title: `进入 ${item.school} 学习`,
        subtitle: [item.major, item.degree].filter(Boolean).join(' · '),
        description: item.description,
      })
    }
    pushExtraDates(
      'education',
      data.fieldDefs.educations,
      data.educations.map((item) => ({
        id: item.id,
        title: item.school,
        subtitle: [item.major, item.degree].filter(Boolean).join(' · '),
        extra: item.extra,
      })),
    )

    for (const item of data.experiences) {
      list.push({
        id: item.id,
        kind: 'experience',
        date: item.startDate,
        title: `${item.org}${item.role ? ` · ${item.role}` : ''}`,
        subtitle: EXPERIENCE_LABEL[item.kind],
        description: item.description,
      })
    }
    pushExtraDates(
      'experience',
      data.fieldDefs.experiences,
      data.experiences.map((item) => ({
        id: item.id,
        title: item.org,
        subtitle: EXPERIENCE_LABEL[item.kind],
        extra: item.extra,
      })),
    )

    for (const item of data.studentWorks) {
      list.push({
        id: item.id,
        kind: 'studentWork',
        date: item.startDate,
        title: `${item.org}${item.role ? ` · ${item.role}` : ''}`,
        subtitle: '学生工作',
        description: item.description,
        fileId: item.fileId || undefined,
      })
    }
    pushExtraDates(
      'studentWork',
      data.fieldDefs.studentWorks,
      data.studentWorks.map((item) => ({
        id: item.id,
        title: item.org,
        subtitle: item.role,
        extra: item.extra,
      })),
    )

    for (const item of data.englishTests) {
      list.push({
        id: item.id,
        kind: 'englishTest',
        date: item.examDate,
        title: `${item.type === 'CET-6' ? 'CET-6 六级' : 'CET-4 四级'}${item.score === null ? '' : ` ${item.score} 分`}`,
        subtitle: item.ticketNumber,
        description: item.note,
        fileId: item.fileId || undefined,
      })
    }

    for (const item of data.awards) {
      list.push({
        id: item.id,
        kind: 'award',
        date: item.date,
        title: item.title,
        subtitle: [item.issuer, item.level].filter(Boolean).join(' · '),
        description: item.description,
        fileId: item.fileId || undefined,
      })
    }
    pushExtraDates(
      'award',
      data.fieldDefs.awards,
      data.awards.map((item) => ({
        id: item.id,
        title: item.title,
        subtitle: [item.issuer, item.level].filter(Boolean).join(' · '),
        extra: item.extra,
      })),
    )

    for (const item of data.documents) {
      list.push({
        id: item.id,
        kind: 'document',
        date: item.issueDate,
        title: `取得 ${item.title}`,
        subtitle: [item.type, item.issuer].filter(Boolean).join(' · '),
        description: item.note,
        fileId: item.fileId || undefined,
      })
    }
    pushExtraDates(
      'document',
      data.fieldDefs.documents,
      data.documents.map((item) => ({
        id: item.id,
        title: item.title,
        subtitle: [item.type, item.issuer].filter(Boolean).join(' · '),
        extra: item.extra,
      })),
    )

    for (const semester of data.schedule.semesters) {
      const entries = data.schedule.entries.filter((entry) => entry.semesterId === semester.id)
      for (const group of groupScheduleEntries(entries)) {
        const sessions = group.entries
          .map((entry) => {
            const occurrences = occurrencesForEntry(semester, entry)
            if (occurrences.length === 0) return null
            return {
              entry,
              first: occurrences[0].date,
              last: occurrences[occurrences.length - 1].date,
            }
          })
          .filter((item): item is NonNullable<typeof item> => item !== null)
        if (sessions.length === 0) continue
        const firstDate = sessions.map((item) => item.first).sort()[0]
        const lastDate = sessions.map((item) => item.last).sort().slice(-1)[0]
        const sessionTexts = sessions.map(({ entry, first, last }) => {
          const periods =
            entry.startPeriod === entry.endPeriod
              ? `第 ${entry.startPeriod} 节`
              : `第 ${entry.startPeriod}-${entry.endPeriod} 节`
          return [
            `${weekdayLabel(entry.weekday)} ${periods}`,
            formatWeekRule(entry),
            entry.location,
            entry.teacher,
            entry.note,
            first === last ? first : `${first} 至 ${last}`,
          ]
            .filter(Boolean)
            .join(' · ')
        })
        list.push({
          id: `${semester.id}-${group.name}`,
          kind: 'schedule',
          date: firstDate,
          title: group.name,
          subtitle: `课程表 · ${semester.name} · ${sessions.length} 个时段`,
          description: [`首次 ${firstDate} 至末次 ${lastDate}`, ...sessionTexts].join('；'),
        })
      }
    }

    for (const item of data.files) {
      list.push({
        id: item.id,
        kind: 'file',
        date: item.createdAt,
        title: `加入文件 ${item.originalName}`,
        subtitle: [item.category, ...item.tags].filter(Boolean).join(' · '),
        description: item.note,
        fileId: item.id,
      })
    }

    for (const record of data.records) {
      const module = data.modules.find((item) => item.id === record.moduleId)
      if (!module) continue
      list.push({
        id: record.id,
        kind: 'custom',
        date: record.date,
        title: record.title || module.name,
        subtitle: module.name,
        description: record.description,
      })
      pushExtraDates(
        'custom',
        module.fields,
        [{ id: record.id, title: record.title || module.name, subtitle: module.name, extra: record.extra }],
      )
    }

    return list.filter((event) => event.date).sort((a, b) => b.date.localeCompare(a.date))
  }, [data])

  const currentEvents = useMemo(
    () => events.filter((event) => (view === 'files' ? event.kind === 'file' : event.kind !== 'file')),
    [events, view],
  )

  const years = useMemo(() => {
    const set = new Set(
      currentEvents.map((event) => yearOf(event.date)).filter((value): value is string => Boolean(value)),
    )
    return [...set].sort((a, b) => b.localeCompare(a))
  }, [currentEvents])

  const visible = useMemo(
    () =>
      currentEvents
        .filter((event) => (view === 'files' || filter === 'all' ? true : event.kind === filter))
        .filter((event) => (year === 'all' ? true : yearOf(event.date) === year)),
    [currentEvents, filter, view, year],
  )

  const grouped = useMemo(() => {
    const map = new Map<string, Event[]>()
    for (const event of visible) {
      const key = yearOf(event.date) ?? '未标注年份'
      map.set(key, [...(map.get(key) ?? []), event])
    }
    return [...map.entries()]
  }, [visible])

  const counts = useMemo(() => {
    const result: Record<string, number> = {}
    for (const event of events) result[event.kind] = (result[event.kind] ?? 0) + 1
    return result
  }, [events])

  return (
    <>
      <PageHead
        title="时间线"
        description="按时间回顾教育、经历、荣誉、证件与课程表；文件在独立列表中查看。"
      />

      <div className="filter-bar">
        <div className="segmented">
          <button
            className={view === 'overview' ? 'active' : undefined}
            onClick={() => {
              setView('overview')
              setYear('all')
            }}
          >
            总览
          </button>
          <button
            className={view === 'files' ? 'active' : undefined}
            onClick={() => {
              setView('files')
              setYear('all')
            }}
          >
            文件{counts.file ? ` ${counts.file}` : ''}
          </button>
        </div>
        {view === 'overview' ? (
          <div className="segmented">
            <button className={filter === 'all' ? 'active' : undefined} onClick={() => setFilter('all')}>
              全部
            </button>
            {(Object.keys(KIND_META).filter((kind) => kind !== 'file') as FilterKind[]).map((kind) => (
              <button key={kind} className={filter === kind ? 'active' : undefined} onClick={() => setFilter(kind)}>
                {KIND_META[kind].label}
                {counts[kind] ? ` ${counts[kind]}` : ''}
              </button>
            ))}
          </div>
        ) : null}
        {years.length ? (
          <select value={year} onChange={(event) => setYear(event.target.value)}>
            <option value="all">全部年份</option>
            {years.map((value) => (
              <option key={value} value={value}>
                {value} 年
              </option>
            ))}
          </select>
        ) : null}
      </div>

      {grouped.length ? (
        <div className="card card-pad">
          <div className="timeline">
            {grouped.map(([yearKey, yearEvents]) => (
              <div key={yearKey}>
                <div className="year-divider">{yearKey}</div>
                {yearEvents.map((event) => {
                  const Icon = KIND_META[event.kind].icon
                  return (
                    <div className="tl-item" key={`${event.kind}-${event.id}`}>
                      <div className="tl-date" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Icon size={12} />
                        {formatDate(event.date)}
                        <span className="tag">{KIND_META[event.kind].label}</span>
                      </div>
                      <h3>{event.title}</h3>
                      {event.subtitle ? <p className="muted small">{event.subtitle}</p> : null}
                      {event.description ? <p>{event.description}</p> : null}
                      {event.fileId && fileMap.get(event.fileId) ? (
                        <button
                          className="btn btn-sm"
                          style={{ marginTop: 6 }}
                          onClick={() => {
                            const record = event.fileId ? fileMap.get(event.fileId) : undefined
                            if (record) onOpenFile(record)
                          }}
                        >
                          查看附件
                        </button>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="card">
          <EmptyState
            icon={view === 'files' ? <FileText size={24} /> : <GitBranch size={24} />}
            title={view === 'files' ? '还没有文件' : '时间线还是空的'}
            hint={
              view === 'files'
                ? '添加到文件库的文件会单独显示在这里。'
                : '添加教育经历、荣誉或其他记录后，这里会自动按时间排列。'
            }
          />
        </div>
      )}
    </>
  )
}
