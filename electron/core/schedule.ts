import fs from 'node:fs'
import type {
  ArchiveData,
  ScheduleData,
  ScheduleEntry,
  SchedulePeriod,
  ScheduleSemester,
  ScheduleWeekMode,
} from '../../shared/types'
import {
  normalizeScheduleData,
  normalizeScheduleEntry,
  normalizeSchedulePeriods,
  parseWeekday,
} from '../../shared/schedule'
import { decodeCsv, parseCsv } from './courses'

export interface ScheduleImportSummary {
  added: number
  updated: number
  skipped: number
  semestersAdded: number
  semestersUpdated: number
  file: string
}

export interface ScheduleExportFile {
  format: 'personal-archive.schedule'
  version: 1
  exportedAt: string
  activeSemesterId: string
  semesters: ScheduleSemester[]
  entries: ScheduleEntry[]
  periods: SchedulePeriod[]
}

const MAX_HEADER_SCAN = 10

const ENTRY_FIELDS: Array<keyof ScheduleEntry> = [
  'semesterId',
  'name',
  'teacher',
  'location',
  'weekday',
  'startPeriod',
  'endPeriod',
  'startWeek',
  'endWeek',
  'weekMode',
  'customWeeks',
  'color',
  'note',
]

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function cell(cells: string[], index: number): string {
  if (index < 0 || index >= cells.length) return ''
  return cells[index].trim()
}

function toInt(raw: string): number | null {
  if (!raw.trim()) return null
  const value = Number(raw.trim())
  return Number.isFinite(value) ? Math.trunc(value) : null
}

function parsePeriodRange(raw: string): { start: number; end: number } | null {
  const cleaned = raw.replace(/第|节/g, '').trim()
  const match = /^(\d{1,2})(?:\s*[-~～至,，]\s*(\d{1,2}))?$/.exec(cleaned)
  if (!match) return null
  const start = Number(match[1])
  const end = match[2] ? Number(match[2]) : start
  if (start < 1 || start > 11 || end < 1 || end > 11) return null
  return { start: Math.min(start, end), end: Math.max(start, end) }
}

function parseWeekMode(raw: string, customWeeks: string): ScheduleWeekMode {
  const text = raw.trim().toLowerCase()
  if (/custom|指定/.test(text)) return 'custom'
  if (/odd|单/.test(text)) return 'odd'
  if (/even|双/.test(text)) return 'even'
  if (/all|每|全/.test(text)) return 'all'
  return customWeeks.trim() ? 'custom' : 'all'
}

function findHeader(headers: string[], aliases: string[]): number {
  return headers.findIndex((header) => {
    const text = header.trim().toLowerCase()
    return aliases.some((alias) => text.includes(alias.toLowerCase()))
  })
}

export interface ParsedScheduleCsv {
  entries: ScheduleEntry[]
  skipped: number
}

export function parseScheduleRows(rows: string[][], semester: ScheduleSemester): ParsedScheduleCsv {
  const headerIndex = rows
    .slice(0, MAX_HEADER_SCAN)
    .findIndex((cells) => {
      const headers = cells.map((value) => value.trim())
      return findHeader(headers, ['课程名称', '课程名']) >= 0
    })
  if (headerIndex < 0) {
    throw new Error('未找到表头，课程表 CSV 需要包含「课程名称」列')
  }

  const headers = rows[headerIndex].map((value) => value.trim())
  const idxName = findHeader(headers, ['课程名称', '课程名'])
  const idxTeacher = findHeader(headers, ['教师', '老师'])
  const idxLocation = findHeader(headers, ['教室', '上课地点', '地点'])
  const idxWeekday = findHeader(headers, ['星期', '周几'])
  const idxStartPeriod = findHeader(headers, ['开始节次', '开始节', '起始节'])
  const idxEndPeriod = findHeader(headers, ['结束节次', '结束节', '终止节'])
  const idxPeriod = headers.findIndex((header) => ['节次', '节', '上课节次'].includes(header))
  const idxStartWeek = findHeader(headers, ['起始周', '开始周'])
  const idxEndWeek = findHeader(headers, ['结束周', '终止周'])
  const idxWeekMode = findHeader(headers, ['周次类型', '单双周'])
  const idxCustomWeeks = findHeader(headers, ['指定周'])
  const idxWeeks = headers.findIndex((header) => ['周次', '上课周次'].includes(header))
  const idxColor = findHeader(headers, ['颜色'])
  const idxNote = findHeader(headers, ['备注'])

  if (idxWeekday < 0) throw new Error('课程表 CSV 缺少「星期」列')
  if (idxStartPeriod < 0 && idxPeriod < 0) throw new Error('课程表 CSV 缺少「开始节次」或「节次」列')

  const entries: ScheduleEntry[] = []
  let skipped = 0

  for (const cells of rows.slice(headerIndex + 1)) {
    const name = cell(cells, idxName)
    if (!name) continue

    const weekday = parseWeekday(cell(cells, idxWeekday))
    if (weekday === null) {
      skipped += 1
      continue
    }

    let startPeriod = toInt(cell(cells, idxStartPeriod))
    let endPeriod = toInt(cell(cells, idxEndPeriod))
    if (startPeriod === null && idxStartPeriod >= 0) {
      const range = parsePeriodRange(cell(cells, idxStartPeriod))
      if (range) {
        startPeriod = range.start
        endPeriod = range.end
      }
    }
    if (startPeriod === null && idxPeriod >= 0) {
      const range = parsePeriodRange(cell(cells, idxPeriod))
      if (range) {
        startPeriod = range.start
        endPeriod = range.end
      }
    }
    if (startPeriod === null || startPeriod < 1 || startPeriod > 11) {
      skipped += 1
      continue
    }
    if (endPeriod === null || endPeriod < 1 || endPeriod > 11) endPeriod = startPeriod
    if (endPeriod < startPeriod) [startPeriod, endPeriod] = [endPeriod, startPeriod]

    const customWeeks = cell(cells, idxCustomWeeks) || (idxWeeks >= 0 ? cell(cells, idxWeeks) : '')
    const weekMode = parseWeekMode(cell(cells, idxWeekMode), customWeeks)
    if (weekMode === 'custom' && !customWeeks) {
      skipped += 1
      continue
    }

    const startWeek = toInt(cell(cells, idxStartWeek)) ?? 1
    const endWeek = toInt(cell(cells, idxEndWeek)) ?? semester.totalWeeks

    const entry = normalizeScheduleEntry(
      {
        semesterId: semester.id,
        name,
        teacher: cell(cells, idxTeacher),
        location: cell(cells, idxLocation),
        weekday,
        startPeriod,
        endPeriod,
        startWeek,
        endWeek,
        weekMode,
        customWeeks,
        color: cell(cells, idxColor),
        note: cell(cells, idxNote),
      },
      semester,
    )
    if (entry) entries.push(entry)
    else skipped += 1
  }

  return { entries, skipped }
}

export function parseScheduleCsvFile(filePath: string, semester: ScheduleSemester): ParsedScheduleCsv {
  const text = decodeCsv(fs.readFileSync(filePath))
  return parseScheduleRows(parseCsv(text), semester)
}

function entryKey(entry: ScheduleEntry): string {
  return [
    entry.semesterId,
    entry.name,
    entry.weekday,
    entry.startPeriod,
    entry.endPeriod,
    entry.startWeek,
    entry.endWeek,
    entry.weekMode,
    entry.customWeeks,
  ].join('|')
}

function sameEntry(a: ScheduleEntry, b: ScheduleEntry): boolean {
  return ENTRY_FIELDS.every((field) => a[field] === b[field])
}

export function mergeScheduleEntries(
  current: ScheduleEntry[],
  incoming: ScheduleEntry[],
): { entries: ScheduleEntry[]; summary: { added: number; updated: number; skipped: number } } {
  const result = current.map((entry) => ({ ...entry }))
  const byKey = new Map(result.map((entry, index) => [entryKey(entry), index]))
  const byId = new Map(result.map((entry, index) => [entry.id, index]))
  let added = 0
  let updated = 0
  let skipped = 0

  for (const item of incoming) {
    const index = byId.get(item.id) ?? byKey.get(entryKey(item))
    if (index === undefined) {
      const record = { ...item }
      result.push(record)
      byId.set(record.id, result.length - 1)
      byKey.set(entryKey(record), result.length - 1)
      added += 1
      continue
    }

    const previous = result[index]
    if (sameEntry(previous, item)) {
      skipped += 1
      continue
    }
    const next = { ...item, id: previous.id, createdAt: previous.createdAt }
    result[index] = next
    byId.set(next.id, index)
    byKey.delete(entryKey(previous))
    byKey.set(entryKey(next), index)
    updated += 1
  }

  return { entries: result, summary: { added, updated, skipped } }
}

export function buildScheduleExport(schedule: ScheduleData): ScheduleExportFile {
  return {
    format: 'personal-archive.schedule',
    version: 1,
    exportedAt: new Date().toISOString(),
    activeSemesterId: schedule.activeSemesterId,
    semesters: schedule.semesters.map((semester) => ({ ...semester })),
    entries: schedule.entries.map((entry) => ({ ...entry })),
    periods: schedule.periods.map((period) => ({ ...period })),
  }
}

export function mergeScheduleJson(
  data: ArchiveData,
  text: string,
  file: string,
): ScheduleImportSummary {
  const raw: unknown = JSON.parse(text)
  const source = isObject(raw) && isObject(raw.schedule) ? raw.schedule : raw
  if (!isObject(source)) throw new Error('不是有效的课程表 JSON')

  const incoming = normalizeScheduleData(source)
  if (incoming.semesters.length === 0 && incoming.entries.length === 0) {
    throw new Error('不是有效的课程表 JSON（缺少 semesters 或 entries）')
  }

  const schedule = data.schedule
  const semesterIdMap = new Map<string, string>()
  let semestersAdded = 0
  let semestersUpdated = 0

  for (const semester of incoming.semesters) {
    const existing =
      schedule.semesters.find((item) => item.id === semester.id) ??
      schedule.semesters.find((item) => item.name === semester.name && item.startDate === semester.startDate) ??
      schedule.semesters.find((item) => item.name === semester.name)
    if (existing) {
      if (
        existing.name !== semester.name ||
        existing.startDate !== semester.startDate ||
        existing.totalWeeks !== semester.totalWeeks
      ) {
        existing.name = semester.name
        existing.startDate = semester.startDate
        existing.totalWeeks = semester.totalWeeks
        semestersUpdated += 1
      }
      semesterIdMap.set(semester.id, existing.id)
    } else {
      schedule.semesters.push({ ...semester })
      semesterIdMap.set(semester.id, semester.id)
      semestersAdded += 1
    }
  }

  const mappedEntries: ScheduleEntry[] = []
  for (const entry of incoming.entries) {
    const semesterId = semesterIdMap.get(entry.semesterId)
    if (!semesterId) continue
    mappedEntries.push({ ...entry, semesterId })
  }
  const merged = mergeScheduleEntries(schedule.entries, mappedEntries)
  schedule.entries = merged.entries

  if (Array.isArray(source.periods) && source.periods.length > 0) {
    schedule.periods = normalizeSchedulePeriods(source.periods)
  }

  if (
    !schedule.activeSemesterId ||
    !schedule.semesters.some((semester) => semester.id === schedule.activeSemesterId)
  ) {
    const mappedActive = semesterIdMap.get(incoming.activeSemesterId)
    schedule.activeSemesterId =
      mappedActive && schedule.semesters.some((semester) => semester.id === mappedActive)
        ? mappedActive
        : schedule.semesters[0]?.id ?? ''
  }

  return {
    added: merged.summary.added,
    updated: merged.summary.updated,
    skipped: merged.summary.skipped,
    semestersAdded,
    semestersUpdated,
    file,
  }
}
