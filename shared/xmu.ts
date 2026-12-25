import { parseWeekday } from './schedule'
import type { ScheduleWeekMode } from './types'

export interface XmuCourseDraft {
  name: string
  teacher: string
  location: string
  weekday: number
  startPeriod: number
  endPeriod: number
  startWeek: number
  endWeek: number
  weekMode: ScheduleWeekMode
  customWeeks: string
  note: string
}

export interface XmuTimetablePreview {
  semesterName: string
  totalWeeks: number
  entries: XmuCourseDraft[]
  sourceUrl: string
  capturedResponses: number
}

export interface XmuWindowStatus {
  open: boolean
  url: string
}

export interface XmuImportCommit {
  semesterId?: string
  semesterName: string
  startDate: string
  totalWeeks: number
  entries: XmuCourseDraft[]
  replace: boolean
}

export interface XmuPayload {
  url: string
  body: string
}

export interface XmuDomBlock {
  weekday: number
  startPeriod: number
  endPeriod: number
  lines: string[]
}

export const XMU_DOM_EXTRACT_SCRIPT = `(() => {
  const dayMap = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7 }
  const table = [...document.querySelectorAll('table')].find((item) => {
    const text = item.innerText || ''
    return text.includes('节次') && text.includes('星期')
  })
  if (!table) return { term: '', blocks: [] }

  const headerRow = table.rows[0]
  const days = [...(headerRow ? headerRow.cells : [])]
    .map((cell) => {
      const text = (cell.innerText || '').replace(/\\s+/g, '')
      const match = /星期([一二三四五六日天])/.exec(text)
      const rect = cell.getBoundingClientRect()
      return match ? { weekday: dayMap[match[1]], left: rect.left, right: rect.right } : null
    })
    .filter(Boolean)
  const periodRows = [...table.rows]
    .map((row) => {
      const cell = row.cells[0]
      if (!cell) return null
      const text = (cell.innerText || '').trim()
      const match = /第\\s*(\\d+)\\s*节/.exec(text)
      if (!match) return null
      const rect = cell.getBoundingClientRect()
      return { period: Number(match[1]), top: rect.top, bottom: rect.bottom }
    })
    .filter(Boolean)

  const blocks = []
  for (const block of table.querySelectorAll('.arrage')) {
    const cell = block.closest('td')
    if (!cell) continue
    const rect = cell.getBoundingClientRect()
    const centerX = (rect.left + rect.right) / 2
    let day = days.find((item) => centerX >= item.left - 1 && centerX <= item.right + 1)
    if (!day && days.length) {
      day = [...days].sort(
        (a, b) => Math.abs(centerX - (a.left + a.right) / 2) - Math.abs(centerX - (b.left + b.right) / 2),
      )[0]
    }
    const periods = periodRows
      .filter((item) => {
        const centerY = (item.top + item.bottom) / 2
        return centerY >= rect.top - 1 && centerY <= rect.bottom + 1
      })
      .map((item) => item.period)
    if (!day || periods.length === 0) continue
    const lines = [...block.children]
      .filter((child) => child.tagName === 'DIV')
      .map((child) => (child.innerText || '').trim())
      .filter(Boolean)
    if (lines.length < 2) continue
    blocks.push({
      weekday: day.weekday,
      startPeriod: Math.min(...periods),
      endPeriod: Math.max(...periods),
      lines,
    })
  }

  const bodyText = document.body.innerText || ''
  const termMatch = /(\\d{4}-\\d{4}\\s*学年\\s*(?:秋季|春季|夏季)\\s*学期)/.exec(bodyText)
  let term = termMatch ? termMatch[1].replace(/\\s+/g, ' ') : ''
  if (!term) {
    const englishMatch = /(Fall|Spring|Summer)\\s+semester\\s+of\\s+the\\s+(\\d{4}-\\d{4})\\s+academic\\s+year/i.exec(bodyText)
    if (englishMatch) {
      const season = { fall: '秋季学期', spring: '春季学期', summer: '夏季学期' }[englishMatch[1].toLowerCase()]
      term = englishMatch[2] + '学年 ' + season
    }
  }
  return { term, blocks }
})()`

export function cleanXmuCourseName(name: string): string {
  return name.replace(/\s*[（(]\d+[）)]\s*$/, '').trim()
}

type WeekRule = Pick<XmuCourseDraft, 'startWeek' | 'endWeek' | 'weekMode' | 'customWeeks'>

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function asText(value: unknown): string {
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return ''
}

function asInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value)
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value.trim())
    return Number.isFinite(parsed) ? Math.trunc(parsed) : null
  }
  return null
}

function fieldValue(source: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    if (key in source) return source[key]
  }
  const lowerMap = new Map<string, string>()
  for (const key of Object.keys(source)) lowerMap.set(key.toLowerCase(), key)
  for (const key of keys) {
    const actual = lowerMap.get(key.toLowerCase())
    if (actual) return source[actual]
  }
  return undefined
}

function weeksFromNumbers(weeks: number[]): WeekRule | null {
  const unique = [...new Set(weeks.filter((week) => Number.isInteger(week) && week >= 1 && week <= 52))].sort(
    (a, b) => a - b,
  )
  if (unique.length === 0) return null
  const startWeek = unique[0]
  const endWeek = unique[unique.length - 1]
  const all = Array.from({ length: endWeek - startWeek + 1 }, (_, index) => startWeek + index)
  if (unique.length === all.length) {
    return { startWeek, endWeek, weekMode: 'all', customWeeks: '' }
  }
  const odd = all.filter((week) => week % 2 === 1)
  if (unique.length === odd.length && unique.every((week, index) => week === odd[index])) {
    return { startWeek, endWeek, weekMode: 'odd', customWeeks: '' }
  }
  const even = all.filter((week) => week % 2 === 0)
  if (unique.length === even.length && unique.every((week, index) => week === even[index])) {
    return { startWeek, endWeek, weekMode: 'even', customWeeks: '' }
  }
  return { startWeek, endWeek, weekMode: 'custom', customWeeks: unique.join(',') }
}

export function parseXmuWeeks(input: string): WeekRule | null {
  const raw = input.trim()
  if (!raw) return null
  let parity: 'all' | 'odd' | 'even' = 'all'
  if (/单/.test(raw)) parity = 'odd'
  else if (/双/.test(raw)) parity = 'even'
  const cleaned = raw
    .replace(/[()（）第周\s]/g, '')
    .replace(/单|双/g, '')
  if (!cleaned) return null

  const ranges: Array<{ start: number; end: number }> = []
  for (const token of cleaned.split(/[,，、;；]/).filter(Boolean)) {
    const match = /^(\d{1,2})(?:-(\d{1,2}))?$/.exec(token)
    if (!match) return null
    const start = Number(match[1])
    const end = match[2] ? Number(match[2]) : start
    if (start < 1 || end < 1 || start > 52 || end > 52) return null
    ranges.push({ start: Math.min(start, end), end: Math.max(start, end) })
  }
  if (ranges.length === 0) return null

  if (ranges.length === 1) {
    return {
      startWeek: ranges[0].start,
      endWeek: ranges[0].end,
      weekMode: parity,
      customWeeks: '',
    }
  }

  const weeks: number[] = []
  for (const range of ranges) {
    for (let week = range.start; week <= range.end; week += 1) {
      if (parity === 'odd' && week % 2 === 0) continue
      if (parity === 'even' && week % 2 === 1) continue
      weeks.push(week)
    }
  }
  return weeksFromNumbers(weeks)
}

export function parseXmuWeekBitmask(bitmask: string): WeekRule | null {
  const bits = bitmask.replace(/[^01]/g, '')
  if (!bits) return null
  const weeks: number[] = []
  for (let index = 0; index < bits.length; index += 1) {
    if (bits[index] === '1') weeks.push(index + 1)
  }
  return weeksFromNumbers(weeks)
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

function parsePeriods(source: Record<string, unknown>): { start: number; end: number } | null {
  let start = asInt(fieldValue(source, ['KSJC', 'ksjc', 'startPeriod', 'start_period', 'START_JC']))
  let end = asInt(fieldValue(source, ['JSJC', 'jsjc', 'endPeriod', 'end_period', 'END_JC']))
  if (start === null || end === null) {
    const raw = fieldValue(source, ['JC', 'jc', 'JCS', 'jcs', 'period', 'periods', '节次'])
    if (Array.isArray(raw)) {
      const values = raw
        .map((item) => asInt(item))
        .filter((item): item is number => item !== null)
      if (values.length) {
        start = Math.min(...values)
        end = Math.max(...values)
      }
    } else {
      const range = parsePeriodRange(asText(raw))
      if (range) {
        start = range.start
        end = range.end
      }
    }
  }
  if (start === null || end === null) return null
  if (start < 1 || start > 11 || end < 1 || end > 11) return null
  return { start: Math.min(start, end), end: Math.max(start, end) }
}

function parseWeeksFromObject(source: Record<string, unknown>): WeekRule | null {
  const fromText = parseXmuWeeks(asText(fieldValue(source, ['ZCMC', 'zcmc', 'zcd', 'ZCD', 'weeksText', '周次'])))
  if (fromText) return fromText
  const fromBits = parseXmuWeekBitmask(asText(fieldValue(source, ['SKZC', 'skzc', 'weeks_bitmask'])))
  if (fromBits) return fromBits
  const array = fieldValue(source, ['weeks', 'weeksList', 'weekList'])
  if (Array.isArray(array)) {
    const numbers = array
      .map((item) => asInt(item))
      .filter((item): item is number => item !== null)
    const fromArray = weeksFromNumbers(numbers)
    if (fromArray) return fromArray
  }
  return null
}

function parseYpsjdd(
  raw: string,
  base: { name: string; teacher: string; location: string },
): XmuCourseDraft[] {
  const drafts: XmuCourseDraft[] = []
  for (const segment of raw.split(/[,，;；\n]+/).map((item) => item.trim()).filter(Boolean)) {
    const match =
      /([0-9,-]+周(?:\((?:单|双)\)|单周|双周)?)\s*(?:星期|周)([一二三四五六日天])\s*第?(\d{1,2})(?:-(\d{1,2}))?节\s*(.*)/.exec(
        segment,
      )
    if (!match) continue
    const weeks = parseXmuWeeks(match[1])
    const weekday = parseWeekday(`周${match[2]}`)
    const startPeriod = Number(match[3])
    const endPeriod = match[4] ? Number(match[4]) : startPeriod
    if (!weeks || weekday === null || startPeriod < 1 || startPeriod > 11 || endPeriod < 1 || endPeriod > 11) {
      continue
    }
    drafts.push({
      name: base.name,
      teacher: base.teacher,
      location: match[5].trim() || base.location,
      weekday,
      startPeriod: Math.min(startPeriod, endPeriod),
      endPeriod: Math.max(startPeriod, endPeriod),
      ...weeks,
      note: '',
    })
  }
  return drafts
}

function parseCourseObject(source: Record<string, unknown>): XmuCourseDraft[] {
  const name = asText(
    fieldValue(source, ['KCM', 'kcmc', 'KCMC', 'courseName', 'course_name', 'KCM_name', 'name', 'title']),
  )
  if (!name) return []
  let teacher = asText(fieldValue(source, ['SKJS', 'jsxm', 'JSXM', 'teacher', 'TEACHER']))
  if (!teacher && fieldValue(source, ['XH', 'xh']) === undefined) {
    teacher = asText(fieldValue(source, ['XM', 'xm']))
  }
  const location = asText(
    fieldValue(source, ['JASMC', 'jasmc', 'jxdd', 'JXDD', 'SKDD', 'skdd', 'cdmc', 'location', 'room']),
  )
  const weekday = parseWeekday(fieldValue(source, ['SKXQ', 'skxq', 'xqj', 'XQJ', 'weekday', 'XQMC', 'SKXQ_DISPLAY']))
  const periods = parsePeriods(source)
  const weeks = parseWeeksFromObject(source)

  if (weekday !== null && periods && weeks) {
    return [
      {
        name,
        teacher,
        location,
        weekday,
        startPeriod: periods.start,
        endPeriod: periods.end,
        ...weeks,
        note: '',
      },
    ]
  }

  const fallback = asText(fieldValue(source, ['YPSJDD', 'ypsjdd']))
  if (fallback) {
    return parseYpsjdd(fallback, { name, teacher, location })
  }
  return []
}

function collectCourseArrays(value: unknown, result: XmuCourseDraft[][], depth = 0): void {
  if (depth > 12) return
  if (Array.isArray(value)) {
    if (value.some((item) => isObject(item))) {
      const drafts: XmuCourseDraft[] = []
      for (const item of value) {
        if (isObject(item)) drafts.push(...parseCourseObject(item))
      }
      if (drafts.length > 0) result.push(drafts)
    }
    for (const item of value) {
      if (Array.isArray(item) || isObject(item)) collectCourseArrays(item, result, depth + 1)
    }
    return
  }
  if (isObject(value)) {
    for (const item of Object.values(value)) {
      if (Array.isArray(item) || isObject(item)) collectCourseArrays(item, result, depth + 1)
    }
  }
}

function findSemesterName(value: unknown, depth = 0): string {
  if (depth > 12) return ''
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findSemesterName(item, depth + 1)
      if (found) return found
    }
    return ''
  }
  if (!isObject(value)) return ''
  for (const [key, item] of Object.entries(value)) {
    const lower = key.toLowerCase()
    if (
      typeof item === 'string' &&
      (lower.includes('xnxqdm_display') ||
        lower === 'xnxqdm' ||
        lower === 'semestername' ||
        lower === 'semester' ||
        lower === 'term')
    ) {
      const name = formatSemesterName(item)
      if (name) return name
    }
  }
  for (const item of Object.values(value)) {
    if (Array.isArray(item) || isObject(item)) {
      const found = findSemesterName(item, depth + 1)
      if (found) return found
    }
  }
  return ''
}

function formatSemesterName(raw: string): string {
  const value = raw.trim()
  if (!value) return ''
  const match = /^(\d{4})-(\d{4})-(\d)$/.exec(value)
  if (match) {
    const term = match[3] === '1' ? '第一学期' : match[3] === '2' ? '第二学期' : '第三学期'
    return `${match[1]}-${match[2]} 学年${term}`
  }
  return value
}

function draftKey(draft: XmuCourseDraft): string {
  return [
    draft.name,
    draft.teacher,
    draft.location,
    draft.weekday,
    draft.startPeriod,
    draft.endPeriod,
    draft.startWeek,
    draft.endWeek,
    draft.weekMode,
    draft.customWeeks,
  ].join('|')
}

function dedupeDrafts(drafts: XmuCourseDraft[]): XmuCourseDraft[] {
  const seen = new Set<string>()
  const result: XmuCourseDraft[] = []
  for (const draft of drafts) {
    const key = draftKey(draft)
    if (seen.has(key)) continue
    seen.add(key)
    result.push(draft)
  }
  return result
}

function maxWeekOf(rule: WeekRule): number {
  if (rule.weekMode === 'custom') {
    const weeks = rule.customWeeks
      .split(',')
      .map((item) => Number(item.trim()))
      .filter((item) => Number.isFinite(item))
    return weeks.length ? Math.max(...weeks) : rule.endWeek
  }
  return rule.endWeek
}

function weeksOfRule(rule: WeekRule): number[] {
  if (rule.weekMode === 'custom') {
    return rule.customWeeks
      .split(',')
      .map((item) => Number(item.trim()))
      .filter((week) => Number.isInteger(week) && week >= 1 && week <= 52)
      .sort((a, b) => a - b)
  }
  const start = Math.max(1, Math.min(rule.startWeek, rule.endWeek))
  const end = Math.max(rule.startWeek, rule.endWeek)
  const weeks: number[] = []
  for (let week = start; week <= end; week += 1) {
    if (rule.weekMode === 'odd' && week % 2 === 0) continue
    if (rule.weekMode === 'even' && week % 2 === 1) continue
    weeks.push(week)
  }
  return weeks
}

function mergeText(first: string, second: string): string {
  if (!first) return second
  if (!second) return first
  if (first === second) return first
  const parts = first.split(' / ')
  return parts.includes(second) ? first : `${first} / ${second}`
}

function mergeSameNameSlots(entries: XmuCourseDraft[]): XmuCourseDraft[] {
  const result: XmuCourseDraft[] = []
  const bySlot = new Map<string, number>()
  for (const entry of entries) {
    const key = [entry.name, entry.weekday, entry.startPeriod, entry.endPeriod].join('|')
    const existingIndex = bySlot.get(key)
    if (existingIndex === undefined) {
      bySlot.set(key, result.length)
      result.push({ ...entry })
      continue
    }
    const current = result[existingIndex]
    const weeks = weeksFromNumbers([...weeksOfRule(current), ...weeksOfRule(entry)])
    if (weeks) Object.assign(current, weeks)
    current.teacher = mergeText(current.teacher, entry.teacher)
    current.location = mergeText(current.location, entry.location)
  }
  return result
}

function finalizePreview(
  drafts: XmuCourseDraft[],
  semesterName: string,
  sourceUrl: string,
  capturedResponses: number,
): XmuTimetablePreview | null {
  const cleaned = drafts.map((entry) => ({ ...entry, name: cleanXmuCourseName(entry.name) }))
  const unique = mergeSameNameSlots(dedupeDrafts(cleaned).filter((entry) => entry.name))
  if (unique.length === 0) return null
  const maxWeek = Math.max(16, ...unique.map((entry) => maxWeekOf(entry)))
  const totalWeeks = Math.min(52, maxWeek)
  const entries = unique.map((entry) => ({
    ...entry,
    startWeek: Math.max(1, Math.min(entry.startWeek, totalWeeks)),
    endWeek: Math.max(1, Math.min(entry.endWeek, totalWeeks)),
  }))
  return {
    semesterName: semesterName.trim() || '厦大教务导入',
    totalWeeks,
    entries,
    sourceUrl,
    capturedResponses,
  }
}

function looksLikeLocation(value: string): boolean {
  return /楼|室|校区|馆|场|中心|^[A-Za-z]?\d/.test(value)
}

export function parseXmuDomBlocks(
  blocks: XmuDomBlock[],
  semesterName: string,
  sourceUrl = 'https://jw.xmu.edu.cn/',
): XmuTimetablePreview | null {
  const drafts: XmuCourseDraft[] = []
  for (const block of blocks) {
    const lines = block.lines.map((line) => line.trim()).filter(Boolean)
    if (lines.length < 2) continue
    const weeks = parseXmuWeeks(lines[0])
    const name = lines[1]
    if (!weeks || !name) continue
    const weekday = parseWeekday(block.weekday)
    if (weekday === null) continue
    const startPeriod = Math.max(1, Math.min(11, Math.trunc(block.startPeriod)))
    const endPeriod = Math.max(startPeriod, Math.min(11, Math.trunc(block.endPeriod)))
    const rest = lines.slice(2)
    let teacher = ''
    let location = ''
    if (rest.length >= 2) {
      teacher = rest[0]
      location = rest.slice(1).join(' ')
    } else if (rest.length === 1) {
      if (looksLikeLocation(rest[0])) location = rest[0]
      else teacher = rest[0]
    }
    drafts.push({
      name,
      teacher,
      location,
      weekday,
      startPeriod,
      endPeriod,
      ...weeks,
      note: '',
    })
  }
  return finalizePreview(drafts, semesterName, sourceUrl, 0)
}

export function parseXmuPayloads(payloads: XmuPayload[]): XmuTimetablePreview | null {
  let best: { entries: XmuCourseDraft[]; url: string } | null = null
  let semesterName = ''
  let capturedResponses = 0

  for (const payload of payloads) {
    let parsed: unknown
    try {
      parsed = JSON.parse(payload.body)
    } catch {
      continue
    }
    capturedResponses += 1
    if (!semesterName) semesterName = findSemesterName(parsed)

    const arrays: XmuCourseDraft[][] = []
    collectCourseArrays(parsed, arrays)
    for (const drafts of arrays) {
      const unique = dedupeDrafts(drafts)
      if (unique.length > 0 && (!best || unique.length > best.entries.length)) {
        best = { entries: unique, url: payload.url }
      }
    }
  }

  if (!best) return null
  return finalizePreview(best.entries, semesterName, best.url, capturedResponses)
}
