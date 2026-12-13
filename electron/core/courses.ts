import fs from 'node:fs'
import { randomUUID } from 'node:crypto'
import type { CourseRecord } from '../../shared/types'

export interface ParsedCourse {
  term: string
  name: string
  category: string
  property: string
  credit: number | null
  gpa: number | null
}

export interface CourseImportSummary {
  added: number
  updated: number
  skipped: number
  file: string
}

export interface CoursesExportFile {
  format: 'personal-archive.courses'
  version: 1
  exportedAt: string
  courses: CourseRecord[]
}

export function buildCoursesExport(courses: CourseRecord[]): CoursesExportFile {
  return {
    format: 'personal-archive.courses',
    version: 1,
    exportedAt: new Date().toISOString(),
    courses,
  }
}

export function parseCoursesJson(text: string): CourseRecord[] {
  const raw: unknown = JSON.parse(text)

  let list: unknown
  if (Array.isArray(raw)) {
    list = raw
  } else if (raw && typeof raw === 'object') {
    const container = raw as Record<string, unknown>
    list = container.courses
  } else {
    list = null
  }

  if (!Array.isArray(list)) {
    throw new Error('不是有效的成绩 JSON（缺少 courses 数组）')
  }

  const courses: CourseRecord[] = []
  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const record = item as Record<string, unknown>
    const name = typeof record.name === 'string' ? record.name.trim() : ''
    if (!name) continue
    const num = (value: unknown): number | null => {
      if (value === null || value === undefined || value === '') return null
      const parsed = Number(value)
      return Number.isFinite(parsed) ? parsed : null
    }
    courses.push({
      id: typeof record.id === 'string' && record.id ? record.id : randomUUID(),
      term: typeof record.term === 'string' && record.term.trim() ? record.term.trim() : '未知学期',
      name,
      category: typeof record.category === 'string' && record.category.trim() ? record.category.trim() : '未分类',
      property: typeof record.property === 'string' && record.property.trim() ? record.property.trim() : '-',
      credit: num(record.credit),
      gpa: num(record.gpa),
      included: record.included === true,
      source: typeof record.source === 'string' ? record.source : '',
      createdAt:
        typeof record.createdAt === 'string' && record.createdAt ? record.createdAt : new Date().toISOString(),
    })
  }

  if (courses.length === 0) {
    throw new Error('成绩 JSON 中没有可用记录')
  }
  return courses
}

const HEADER_HINTS = ['课程名']
const MAX_HEADER_SCAN = 10
const GENERAL_EDUCATION = '通识教育'

export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  let index = 0

  const endField = () => {
    row.push(field)
    field = ''
  }
  const endRow = () => {
    endField()
    rows.push(row)
    row = []
  }

  while (index < text.length) {
    const char = text[index]

    if (inQuotes) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"'
          index += 2
          continue
        }
        inQuotes = false
        index += 1
        continue
      }
      field += char
      index += 1
      continue
    }

    if (char === '"') {
      inQuotes = true
      index += 1
      continue
    }
    if (char === ',') {
      endField()
      index += 1
      continue
    }
    if (char === '\r') {
      index += 1
      continue
    }
    if (char === '\n') {
      endRow()
      index += 1
      continue
    }
    field += char
    index += 1
  }

  if (field.length > 0 || row.length > 0) endRow()

  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ''))
}

export function decodeCsv(buffer: Buffer): string {
  if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    return buffer.subarray(3).toString('utf8')
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer)
  } catch {
    try {
      return new TextDecoder('gbk').decode(buffer)
    } catch {
      return buffer.toString('utf8')
    }
  }
}

function toNumber(raw: string): number | null {
  const value = Number(String(raw).trim())
  return Number.isFinite(value) ? value : null
}

function cell(cells: string[], index: number): string {
  if (index < 0 || index >= cells.length) return ''
  return cells[index].trim()
}

export function parseCourseRows(rows: string[][]): ParsedCourse[] {
  const headerIndex = rows
    .slice(0, MAX_HEADER_SCAN)
    .findIndex((cells) => HEADER_HINTS.some((hint) => cells.some((value) => value.includes(hint))))

  if (headerIndex < 0) {
    throw new Error('未找到表头，成绩单需要包含「课程名」列')
  }

  const headers = rows[headerIndex].map((value) => value.trim())
  const find = (...names: string[]) => headers.findIndex((value) => names.some((name) => value.includes(name)))

  const idxTerm = find('学年学期', '学期')
  const idxName = find('课程名')
  const idxCategory = find('课程类别')
  const idxProperty = find('课程性质')
  const idxCredit = find('学分')
  const idxGpa = find('绩点')

  if (idxName < 0 || idxCredit < 0) {
    throw new Error('成绩单缺少「课程名」或「学分」列')
  }

  const courses: ParsedCourse[] = []
  for (const cells of rows.slice(headerIndex + 1)) {
    const name = cell(cells, idxName)
    if (!name) continue

    const credit = toNumber(cell(cells, idxCredit))
    const gpa = idxGpa >= 0 ? toNumber(cell(cells, idxGpa)) : null

    courses.push({
      term: cell(cells, idxTerm) || '未知学期',
      name,
      category: cell(cells, idxCategory) || '未分类',
      property: cell(cells, idxProperty) || '-',
      credit,
      gpa,
    })
  }

  return courses
}

export function parseCourseFile(filePath: string): ParsedCourse[] {
  const buffer = fs.readFileSync(filePath)
  const text = decodeCsv(buffer)
  return parseCourseRows(parseCsv(text))
}

export function defaultIncluded(course: ParsedCourse): boolean {
  if (course.credit === null || course.gpa === null) return false
  return !course.category.includes(GENERAL_EDUCATION)
}

export function courseKey(course: { term: string; name: string; credit: number | null; gpa: number | null }): string {
  return [course.term, course.name, course.credit ?? '', course.gpa ?? ''].join('|')
}

export function toCourseRecord(course: ParsedCourse, source: string): CourseRecord {
  return {
    id: randomUUID(),
    term: course.term,
    name: course.name,
    category: course.category,
    property: course.property,
    credit: course.credit,
    gpa: course.gpa,
    included: defaultIncluded(course),
    source,
    createdAt: new Date().toISOString(),
  }
}

/**
 * 合并导入：同学期同名同分数的课程保留原有 id 与勾选状态，
 * 分数变化时更新数值但保留用户的选择。
 */
export function mergeCourses(
  existing: CourseRecord[],
  parsed: ParsedCourse[],
  source: string,
): { courses: CourseRecord[]; summary: CourseImportSummary } {
  const byIdentity = new Map<string, CourseRecord>()
  for (const course of existing) {
    byIdentity.set(`${course.term}|${course.name}`, course)
  }

  const result = [...existing]
  const seen = new Set<string>()
  let added = 0
  let updated = 0
  let skipped = 0

  for (const course of parsed) {
    const identity = `${course.term}|${course.name}`
    if (seen.has(identity)) {
      skipped += 1
      continue
    }
    seen.add(identity)

    const previous = byIdentity.get(identity)
    if (!previous) {
      const record = toCourseRecord(course, source)
      result.push(record)
      byIdentity.set(identity, record)
      added += 1
      continue
    }

    const changed =
      previous.credit !== course.credit ||
      previous.gpa !== course.gpa ||
      previous.category !== course.category ||
      previous.property !== course.property

    if (!changed) {
      skipped += 1
      continue
    }

    Object.assign(previous, {
      credit: course.credit,
      gpa: course.gpa,
      category: course.category,
      property: course.property,
      source,
    })
    updated += 1
  }

  return {
    courses: result,
    summary: { added, updated, skipped, file: source },
  }
}

export interface CourseStats {
  earnedCredits: number
  selectedCredits: number
  weightedGpa: number
  categoryCredits: Array<{ category: string; credits: number }>
}

export { computeCourseStats } from '../../shared/gpa'
