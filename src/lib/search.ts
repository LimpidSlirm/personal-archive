import type { ArchiveData, ExtraValues, FieldDef, SearchHit, SearchKind } from '../../shared/types'
import { formatWeekRule, weekdayLabel } from '../../shared/schedule'
import { EXPERIENCE_LABEL, formatDate } from './format'

export const KIND_LABEL: Record<SearchKind, string> = {
  profile: '资料',
  education: '教育',
  experience: '经历',
  skill: '技能',
  award: '荣誉',
  document: '证件',
  studentWork: '学生工作',
  englishTest: '四六级',
  file: '文件',
  course: '课程',
  schedule: '课程表',
  custom: '自定',
}

function extraText(fields: FieldDef[], extra: ExtraValues): string {
  return fields
    .map((field) => (extra[field.id] ? `${field.name} ${extra[field.id]}` : ''))
    .filter(Boolean)
    .join(' ')
}

export function buildIndex(data: ArchiveData): SearchHit[] {
  const hits: SearchHit[] = []
  const { profile, fieldDefs } = data

  const profileBits = [
    profile.fullName,
    profile.englishName,
    profile.phone,
    profile.email,
    profile.location,
    profile.hometown,
    profile.bio,
    profile.website,
  ].filter(Boolean)

  if (profileBits.length) {
    hits.push({
      kind: 'profile',
      id: 'profile',
      title: profile.fullName || '个人资料',
      subtitle: [profile.englishName, profile.location, profile.phone].filter(Boolean).join(' · '),
      body: profileBits.join(' '),
    })
  }

  for (const item of data.educations) {
    hits.push({
      kind: 'education',
      id: item.id,
      title: `${item.school}${item.major ? ` · ${item.major}` : ''}`,
      subtitle: [item.degree, `${formatDate(item.startDate)} - ${formatDate(item.endDate) || '至今'}`]
        .filter(Boolean)
        .join(' · '),
      body: [item.description, extraText(fieldDefs.educations, item.extra)].filter(Boolean).join(' '),
    })
  }

  for (const item of data.experiences) {
    hits.push({
      kind: 'experience',
      id: item.id,
      title: `${item.org}${item.role ? ` · ${item.role}` : ''}`,
      subtitle: [EXPERIENCE_LABEL[item.kind], `${formatDate(item.startDate)} - ${formatDate(item.endDate) || '至今'}`]
        .filter(Boolean)
        .join(' · '),
      body: [item.tech, item.description, extraText(fieldDefs.experiences, item.extra)]
        .filter(Boolean)
        .join(' '),
    })
  }

  for (const item of data.skills) {
    hits.push({
      kind: 'skill',
      id: item.id,
      title: item.name,
      subtitle: `${item.category} · 熟练度 ${item.level}/5`,
      body: [item.note, extraText(fieldDefs.skills, item.extra)].filter(Boolean).join(' '),
    })
  }

  for (const item of data.awards) {
    hits.push({
      kind: 'award',
      id: item.id,
      title: item.title,
      subtitle: [item.issuer, item.level, formatDate(item.date)].filter(Boolean).join(' · '),
      body: [item.description, extraText(fieldDefs.awards, item.extra)].filter(Boolean).join(' '),
    })
  }

  for (const item of data.documents) {
    hits.push({
      kind: 'document',
      id: item.id,
      title: item.title || item.type,
      subtitle: [item.type, item.issuer, formatDate(item.issueDate)].filter(Boolean).join(' · '),
      body: [item.number, item.note, extraText(fieldDefs.documents, item.extra)].filter(Boolean).join(' '),
    })
  }

  for (const item of data.studentWorks) {
    hits.push({
      kind: 'studentWork',
      id: item.id,
      title: `${item.org}${item.role ? ` · ${item.role}` : ''}`,
      subtitle: `${formatDate(item.startDate)} - ${formatDate(item.endDate) || '至今'}`,
      body: [item.description, extraText(fieldDefs.studentWorks, item.extra)].filter(Boolean).join(' '),
    })
  }

  for (const item of data.englishTests) {
    hits.push({
      kind: 'englishTest',
      id: item.id,
      title: `${item.type === 'CET-6' ? 'CET-6 六级' : 'CET-4 四级'}${item.score === null ? '' : ` · ${item.score} 分`}`,
      subtitle: [formatDate(item.examDate), item.ticketNumber].filter(Boolean).join(' · '),
      body: [item.note, extraText(fieldDefs.englishTests, item.extra)].filter(Boolean).join(' '),
    })
  }

  for (const item of data.files) {    hits.push({
      kind: 'file',
      id: item.id,
      title: item.originalName,
      subtitle: [item.category, ...item.tags].filter(Boolean).join(' · '),
      body: [item.note, extraText(fieldDefs.files, item.extra)].filter(Boolean).join(' '),
    })
  }

  for (const course of data.courses) {
    hits.push({
      kind: 'course',
      id: course.id,
      title: course.name,
      subtitle: [
        course.term,
        course.category,
        course.credit === null ? '' : `${course.credit} 学分`,
        course.gpa === null ? '' : `绩点 ${course.gpa}`,
      ]
        .filter(Boolean)
        .join(' · '),
      body: course.property,
    })
  }

  for (const entry of data.schedule.entries) {
    const semester = data.schedule.semesters.find((item) => item.id === entry.semesterId)
    const periods =
      entry.startPeriod === entry.endPeriod
        ? `第 ${entry.startPeriod} 节`
        : `第 ${entry.startPeriod}-${entry.endPeriod} 节`
    hits.push({
      kind: 'schedule',
      id: entry.id,
      semesterId: entry.semesterId,
      title: entry.name,
      subtitle: [semester?.name, `${weekdayLabel(entry.weekday)} ${periods}`, entry.location]
        .filter(Boolean)
        .join(' · '),
      body: [entry.teacher, formatWeekRule(entry), entry.note].filter(Boolean).join(' '),
    })
  }

  for (const record of data.records) {
    const module = data.modules.find((item) => item.id === record.moduleId)
    if (!module) continue
    hits.push({
      kind: 'custom',
      id: record.id,
      moduleId: module.id,
      title: record.title || module.name,
      subtitle: [module.name, formatDate(record.date)].filter(Boolean).join(' · '),
      body: [record.description, extraText(module.fields, record.extra)].filter(Boolean).join(' '),
    })
  }

  return hits
}

export function searchHits(index: SearchHit[], query: string, limit = 40): SearchHit[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return []
  const terms = needle.split(/\s+/).filter(Boolean)

  const scored: Array<{ hit: SearchHit; score: number }> = []
  for (const hit of index) {
    const title = hit.title.toLowerCase()
    const subtitle = hit.subtitle.toLowerCase()
    const body = hit.body.toLowerCase()
    let score = 0
    let matchedAll = true

    for (const term of terms) {
      if (title.includes(term)) score += 6
      else if (subtitle.includes(term)) score += 3
      else if (body.includes(term)) score += 1
      else matchedAll = false
    }

    if (matchedAll) {
      if (title.startsWith(needle)) score += 4
      scored.push({ hit, score })
    }
  }

  return scored
    .sort((a, b) => b.score - a.score || a.hit.title.localeCompare(b.hit.title))
    .slice(0, limit)
    .map((entry) => entry.hit)
}
