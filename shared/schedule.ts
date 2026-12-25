import { isValidPartialDate, normalizeDateInput } from './date'
import type {
  ScheduleData,
  ScheduleEntry,
  SchedulePeriod,
  ScheduleSemester,
  ScheduleWeekMode,
} from './types'

export const SCHEDULE_COLORS = [
  '#3b82f6',
  '#10b981',
  '#f59e0b',
  '#ef4444',
  '#8b5cf6',
  '#ec4899',
  '#06b6d4',
  '#84cc16',
  '#f97316',
  '#6366f1',
]

export const SCHEDULE_WEEKDAYS = [
  { value: 1, label: '周一' },
  { value: 2, label: '周二' },
  { value: 3, label: '周三' },
  { value: 4, label: '周四' },
  { value: 5, label: '周五' },
  { value: 6, label: '周六' },
  { value: 7, label: '周日' },
]

export const SCHEDULE_WEEK_MODES: Array<{ value: ScheduleWeekMode; label: string }> = [
  { value: 'all', label: '每周' },
  { value: 'odd', label: '单周' },
  { value: 'even', label: '双周' },
  { value: 'custom', label: '指定周' },
]

export const XMU_PERIODS: SchedulePeriod[] = [
  { period: 1, start: '08:00', end: '08:45' },
  { period: 2, start: '08:55', end: '09:40' },
  { period: 3, start: '10:10', end: '10:55' },
  { period: 4, start: '11:05', end: '11:50' },
  { period: 5, start: '14:30', end: '15:15' },
  { period: 6, start: '15:25', end: '16:10' },
  { period: 7, start: '16:40', end: '17:25' },
  { period: 8, start: '17:35', end: '18:20' },
  { period: 9, start: '19:10', end: '19:55' },
  { period: 10, start: '20:05', end: '20:50' },
  { period: 11, start: '21:00', end: '21:45' },
]

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function toInt(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? Math.trunc(parsed) : null
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function newId(): string {
  const cryptoValue = globalThis.crypto
  if (cryptoValue && typeof cryptoValue.randomUUID === 'function') return cryptoValue.randomUUID()
  return `schedule-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

function normalizeClock(value: string): string {
  const match = /^(\d{1,2})[:：](\d{2})$/.exec(value.trim())
  if (!match) return ''
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (hour > 23 || minute > 59) return ''
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

export function isScheduleWeekMode(value: unknown): value is ScheduleWeekMode {
  return value === 'all' || value === 'odd' || value === 'even' || value === 'custom'
}

export function scheduleColorFor(name: string): string {
  const text = name.trim()
  if (!text) return SCHEDULE_COLORS[0]
  let hash = 0
  for (const char of text) {
    hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0
  }
  return SCHEDULE_COLORS[hash % SCHEDULE_COLORS.length]
}

export function normalizeSchedulePeriods(input: unknown): SchedulePeriod[] {
  const source = Array.isArray(input) ? input : []
  const byPeriod = new Map<number, SchedulePeriod>()
  for (let index = 0; index < source.length; index += 1) {
    const item = source[index]
    if (!isObject(item)) continue
    const period = toInt(item.period) ?? index + 1
    if (period < 1 || period > XMU_PERIODS.length) continue
    const start = normalizeClock(str(item.start))
    const end = normalizeClock(str(item.end))
    if (!start || !end) continue
    byPeriod.set(period, { period, start, end })
  }
  return XMU_PERIODS.map((fallback) => byPeriod.get(fallback.period) ?? { ...fallback })
}

export function normalizeScheduleSemester(input: unknown): ScheduleSemester | null {
  if (!isObject(input)) return null
  const name = str(input.name)
  if (!name) return null
  const normalizedDate = normalizeDateInput(str(input.startDate))
  const startDate =
    /^\d{4}-\d{2}-\d{2}$/.test(normalizedDate) && isValidPartialDate(normalizedDate) ? normalizedDate : ''
  const totalWeeks = clamp(toInt(input.totalWeeks) ?? 16, 1, 52)
  return {
    id: str(input.id) || newId(),
    name,
    startDate,
    totalWeeks,
    createdAt: str(input.createdAt) || new Date().toISOString(),
  }
}

export function parseWeekday(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const day = Math.trunc(value)
    return day >= 1 && day <= 7 ? day : null
  }
  const text = str(value).replace(/\s+/g, '')
  if (!text) return null
  if (/^[1-7]$/.test(text)) return Number(text)
  const map: Record<string, number> = {
    一: 1,
    二: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    日: 7,
    天: 7,
  }
  const chinese = /^(?:周|星期|礼拜)([一二三四五六日天])$/.exec(text)
  if (chinese) return map[chinese[1]] ?? null
  const english: Record<string, number> = {
    mon: 1,
    monday: 1,
    tue: 2,
    tuesday: 2,
    wed: 3,
    wednesday: 3,
    thu: 4,
    thursday: 4,
    fri: 5,
    friday: 5,
    sat: 6,
    saturday: 6,
    sun: 7,
    sunday: 7,
  }
  return english[text.toLowerCase()] ?? null
}

export function normalizeScheduleEntry(
  input: unknown,
  semester?: ScheduleSemester,
): ScheduleEntry | null {
  if (!isObject(input)) return null
  const name = str(input.name)
  const semesterId = str(input.semesterId) || semester?.id || ''
  if (!name || !semesterId) return null

  const totalWeeks = semester?.totalWeeks ?? 52
  const weekday = parseWeekday(input.weekday) ?? 1
  const startPeriod = clamp(toInt(input.startPeriod) ?? 1, 1, XMU_PERIODS.length)
  const endPeriod = clamp(toInt(input.endPeriod) ?? startPeriod, 1, XMU_PERIODS.length)
  const startWeek = clamp(toInt(input.startWeek) ?? 1, 1, totalWeeks)
  const endWeek = clamp(toInt(input.endWeek) ?? totalWeeks, 1, totalWeeks)
  const weekMode = isScheduleWeekMode(input.weekMode) ? input.weekMode : 'all'
  const customWeeks =
    str(input.customWeeks) ||
    (Array.isArray(input.weeks)
      ? input.weeks
          .map((item) => toInt(item))
          .filter((item): item is number => item !== null)
          .join(',')
      : str(input.weeks))
  const colorText = str(input.color)

  return {
    id: str(input.id) || newId(),
    semesterId,
    name,
    teacher: str(input.teacher),
    location: str(input.location),
    weekday,
    startPeriod: Math.min(startPeriod, endPeriod),
    endPeriod: Math.max(startPeriod, endPeriod),
    startWeek: Math.min(startWeek, endWeek),
    endWeek: Math.max(startWeek, endWeek),
    weekMode,
    customWeeks,
    color: /^#[0-9a-f]{6}$/i.test(colorText) ? colorText : scheduleColorFor(name),
    note: str(input.note),
    createdAt: str(input.createdAt) || new Date().toISOString(),
  }
}

export function defaultScheduleData(): ScheduleData {
  return {
    semesters: [],
    entries: [],
    activeSemesterId: '',
    periods: XMU_PERIODS.map((item) => ({ ...item })),
  }
}

export function normalizeScheduleData(input: unknown): ScheduleData {
  const raw = isObject(input) ? input : {}
  const semesters: ScheduleSemester[] = []
  const semesterIds = new Set<string>()
  if (Array.isArray(raw.semesters)) {
    for (const item of raw.semesters) {
      const semester = normalizeScheduleSemester(item)
      if (!semester || semesterIds.has(semester.id)) continue
      semesterIds.add(semester.id)
      semesters.push(semester)
    }
  }

  const semesterMap = new Map(semesters.map((semester) => [semester.id, semester]))
  const entries: ScheduleEntry[] = []
  const entryIds = new Set<string>()
  if (Array.isArray(raw.entries)) {
    for (const item of raw.entries) {
      if (!isObject(item)) continue
      const semester = semesterMap.get(str(item.semesterId))
      if (!semester) continue
      const entry = normalizeScheduleEntry(item, semester)
      if (!entry || entryIds.has(entry.id)) continue
      entryIds.add(entry.id)
      entries.push(entry)
    }
  }

  const active = str(raw.activeSemesterId)
  return {
    semesters,
    entries,
    activeSemesterId: semesterMap.has(active) ? active : semesters[0]?.id ?? '',
    periods: normalizeSchedulePeriods(raw.periods),
  }
}

export function parseCustomWeeks(input: string, totalWeeks = 52): number[] {
  const max = clamp(totalWeeks, 1, 52)
  const cleaned = input
    .replace(/第|周/g, '')
    .replace(/[，、；;]/g, ',')
    .replace(/[~～至—–]/g, '-')
  const result = new Set<number>()
  for (const token of cleaned.split(/[\s,]+/).filter(Boolean)) {
    const range = /^(\d{1,2})-(\d{1,2})$/.exec(token)
    if (range) {
      const start = clamp(Number(range[1]), 1, max)
      const end = clamp(Number(range[2]), 1, max)
      for (let week = Math.min(start, end); week <= Math.max(start, end); week += 1) result.add(week)
      continue
    }
    if (/^\d{1,2}$/.test(token)) {
      const week = Number(token)
      if (week >= 1 && week <= max) result.add(week)
    }
  }
  return [...result].sort((a, b) => a - b)
}

export function resolveEntryWeeks(
  entry: Pick<ScheduleEntry, 'startWeek' | 'endWeek' | 'weekMode' | 'customWeeks'>,
  totalWeeks = 52,
): number[] {
  const max = clamp(totalWeeks, 1, 52)
  if (entry.weekMode === 'custom') return parseCustomWeeks(entry.customWeeks, max)
  const start = clamp(entry.startWeek, 1, max)
  const end = clamp(entry.endWeek, 1, max)
  const weeks: number[] = []
  for (let week = Math.min(start, end); week <= Math.max(start, end); week += 1) {
    if (entry.weekMode === 'odd' && week % 2 === 0) continue
    if (entry.weekMode === 'even' && week % 2 === 1) continue
    weeks.push(week)
  }
  return weeks
}

function compactWeeks(weeks: number[]): string {
  if (weeks.length === 0) return ''
  const parts: string[] = []
  let start = weeks[0]
  let previous = weeks[0]
  const flush = () => {
    parts.push(start === previous ? String(start) : `${start}-${previous}`)
  }
  for (const week of weeks.slice(1)) {
    if (week === previous + 1) {
      previous = week
      continue
    }
    flush()
    start = week
    previous = week
  }
  flush()
  return parts.join(',')
}

export function formatWeekNumbers(weeks: number[]): string {
  return compactWeeks([...new Set(weeks)].sort((a, b) => a - b))
}

export function formatWeekRule(
  entry: Pick<ScheduleEntry, 'startWeek' | 'endWeek' | 'weekMode' | 'customWeeks'>,
): string {
  if (entry.weekMode === 'custom') {
    const weeks = parseCustomWeeks(entry.customWeeks)
    return weeks.length ? `第 ${compactWeeks(weeks)} 周` : '未设置周次'
  }
  const start = Math.min(entry.startWeek, entry.endWeek)
  const end = Math.max(entry.startWeek, entry.endWeek)
  const range = start === end ? `第 ${start} 周` : `第 ${start}-${end} 周`
  if (entry.weekMode === 'odd') return `${range} · 单周`
  if (entry.weekMode === 'even') return `${range} · 双周`
  return range
}

function parseYmd(value: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(year, month - 1, day)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null
  return { year, month, day }
}

export function formatYmd(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function addDays(value: string, offset: number): string {
  const parts = parseYmd(value)
  if (!parts) return ''
  const date = new Date(parts.year, parts.month - 1, parts.day + offset)
  return formatYmd(date)
}

export function scheduleWeekDate(semester: ScheduleSemester, week: number, weekday: number): string {
  if (!parseYmd(semester.startDate)) return ''
  return addDays(semester.startDate, (week - 1) * 7 + (weekday - 1))
}

export function scheduleWeekRange(semester: ScheduleSemester, week: number): { start: string; end: string } {
  return {
    start: scheduleWeekDate(semester, week, 1),
    end: scheduleWeekDate(semester, week, 7),
  }
}

export function semesterWeekOn(semester: ScheduleSemester, date = new Date()): number | null {
  const parts = parseYmd(semester.startDate)
  if (!parts) return null
  const start = new Date(parts.year, parts.month - 1, parts.day)
  const today = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const days = Math.round((today.getTime() - start.getTime()) / 86_400_000)
  if (days < 0) return null
  const week = Math.floor(days / 7) + 1
  return week <= semester.totalWeeks ? week : null
}

export function weekdayOfDate(date: Date): number {
  const day = date.getDay()
  return day === 0 ? 7 : day
}

export function periodRangeTime(
  periods: SchedulePeriod[],
  startPeriod: number,
  endPeriod: number,
): { start: string; end: string } {
  const start = periods.find((item) => item.period === startPeriod)?.start ?? ''
  const end = periods.find((item) => item.period === endPeriod)?.end ?? ''
  return { start, end }
}

export function periodRangeLabel(
  entry: Pick<ScheduleEntry, 'startPeriod' | 'endPeriod'>,
  periods: SchedulePeriod[],
): string {
  const range =
    entry.startPeriod === entry.endPeriod
      ? `第 ${entry.startPeriod} 节`
      : `第 ${entry.startPeriod}-${entry.endPeriod} 节`
  const time = periodRangeTime(periods, entry.startPeriod, entry.endPeriod)
  if (!time.start || !time.end) return range
  return `${range} · ${time.start}-${time.end}`
}

export function weekdayLabel(weekday: number): string {
  return SCHEDULE_WEEKDAYS.find((item) => item.value === weekday)?.label ?? `周${weekday}`
}

export interface ScheduleOccurrence {
  semesterId: string
  entry: ScheduleEntry
  date: string
  week: number
}

export function occurrencesForEntry(semester: ScheduleSemester, entry: ScheduleEntry): ScheduleOccurrence[] {
  if (entry.semesterId !== semester.id) return []
  return resolveEntryWeeks(entry, semester.totalWeeks).map((week) => ({
    semesterId: semester.id,
    entry,
    date: scheduleWeekDate(semester, week, entry.weekday),
    week,
  }))
}

export function activeScheduleSemester(schedule: ScheduleData): ScheduleSemester | undefined {
  return (
    schedule.semesters.find((semester) => semester.id === schedule.activeSemesterId) ?? schedule.semesters[0]
  )
}

export function occurrencesOnDate(schedule: ScheduleData, date = new Date()): ScheduleOccurrence[] {
  const semester = activeScheduleSemester(schedule)
  if (!semester) return []
  const week = semesterWeekOn(semester, date)
  if (week === null) return []
  const weekday = weekdayOfDate(date)
  const day = formatYmd(date)
  const entries = schedule.entries
    .filter(
      (entry) =>
        entry.semesterId === semester.id &&
        entry.weekday === weekday &&
        resolveEntryWeeks(entry, semester.totalWeeks).includes(week),
    )
    .sort((a, b) => a.startPeriod - b.startPeriod || a.name.localeCompare(b.name, 'zh-CN'))
  return entries.map((entry) => ({
    semesterId: semester.id,
    entry,
    date: day,
    week,
  }))
}

function clockMinutes(value: string): number {
  const match = /^(\d{2}):(\d{2})$/.exec(value)
  return match ? Number(match[1]) * 60 + Number(match[2]) : 0
}

export interface ScheduleCourseGroup {
  name: string
  color: string
  entries: ScheduleEntry[]
}

export function groupScheduleEntries(entries: ScheduleEntry[]): ScheduleCourseGroup[] {
  const groups = new Map<string, ScheduleEntry[]>()
  for (const entry of entries) {
    const name = entry.name.trim()
    if (!name) continue
    const list = groups.get(name) ?? []
    list.push(entry)
    groups.set(name, list)
  }
  return [...groups.entries()]
    .map(([name, list]) => ({
      name,
      color: list[0]?.color ?? '#3b82f6',
      entries: [...list].sort(
        (a, b) =>
          a.weekday - b.weekday ||
          a.startPeriod - b.startPeriod ||
          a.endPeriod - b.endPeriod ||
          a.startWeek - b.startWeek,
      ),
    }))
    .sort((a, b) => {
      const first = a.entries[0]
      const second = b.entries[0]
      return (
        (first?.weekday ?? 8) - (second?.weekday ?? 8) ||
        (first?.startPeriod ?? 99) - (second?.startPeriod ?? 99) ||
        a.name.localeCompare(b.name, 'zh-CN')
      )
    })
}

export interface ScheduleSlotLike {
  name: string
  weekday: number
  startPeriod: number
  endPeriod: number
  startWeek: number
  endWeek: number
  weekMode: ScheduleWeekMode
  customWeeks: string
}

export interface ScheduleConflict<T extends ScheduleSlotLike = ScheduleSlotLike> {
  first: T
  second: T
  weekday: number
  startPeriod: number
  endPeriod: number
  weeks: number[]
}

export function findScheduleConflicts<T extends ScheduleSlotLike>(entries: T[]): ScheduleConflict<T>[] {
  const conflicts: ScheduleConflict<T>[] = []
  for (let firstIndex = 0; firstIndex < entries.length; firstIndex += 1) {
    const first = entries[firstIndex]
    const firstWeeks = new Set(resolveEntryWeeks(first, 52))
    for (let secondIndex = firstIndex + 1; secondIndex < entries.length; secondIndex += 1) {
      const second = entries[secondIndex]
      if (first.name === second.name) continue
      if (first.weekday !== second.weekday) continue
      const overlapStart = Math.max(first.startPeriod, second.startPeriod)
      const overlapEnd = Math.min(first.endPeriod, second.endPeriod)
      if (overlapStart > overlapEnd) continue
      const overlapWeeks = resolveEntryWeeks(second, 52).filter((week) => firstWeeks.has(week))
      if (overlapWeeks.length === 0) continue
      conflicts.push({
        first,
        second,
        weekday: first.weekday,
        startPeriod: overlapStart,
        endPeriod: overlapEnd,
        weeks: overlapWeeks,
      })
    }
  }
  return conflicts
}

export function nextScheduleOccurrence(schedule: ScheduleData, now = new Date()): ScheduleOccurrence | null {
  const semester = activeScheduleSemester(schedule)
  if (!semester) return null
  const today = formatYmd(now)
  const nowMinutes = now.getHours() * 60 + now.getMinutes()
  const candidates: ScheduleOccurrence[] = []
  for (const entry of schedule.entries) {
    if (entry.semesterId !== semester.id) continue
    const endTime = periodRangeTime(schedule.periods, entry.startPeriod, entry.endPeriod).end
    for (const occurrence of occurrencesForEntry(semester, entry)) {
      if (!occurrence.date || occurrence.date < today) continue
      if (occurrence.date === today && endTime && clockMinutes(endTime) <= nowMinutes) continue
      candidates.push(occurrence)
    }
  }
  candidates.sort((a, b) => {
    const dateCompare = a.date.localeCompare(b.date)
    if (dateCompare !== 0) return dateCompare
    const timeCompare = periodRangeTime(schedule.periods, a.entry.startPeriod, a.entry.endPeriod).start.localeCompare(
      periodRangeTime(schedule.periods, b.entry.startPeriod, b.entry.endPeriod).start,
    )
    return timeCompare || a.entry.name.localeCompare(b.entry.name, 'zh-CN')
  })
  return candidates[0] ?? null
}
