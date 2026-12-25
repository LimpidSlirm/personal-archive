import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  XMU_PERIODS,
  findScheduleConflicts,
  formatWeekNumbers,
  formatWeekRule,
  groupScheduleEntries,
  nextScheduleOccurrence,
  normalizeScheduleData,
  normalizeScheduleEntry,
  normalizeScheduleSemester,
  occurrencesForEntry,
  occurrencesOnDate,
  parseCustomWeeks,
  resolveEntryWeeks,
  scheduleColorFor,
  scheduleWeekDate,
  semesterWeekOn,
} from '../../shared/schedule'
import type { ScheduleEntry, ScheduleSemester } from '../../shared/types'
import {
  emptyData,
  normalizeData,
  removeScheduleEntry,
  removeScheduleSemester,
  setActiveScheduleSemester,
  upsertScheduleEntry,
  upsertScheduleSemester,
} from './store'
import { parseCsv } from './courses'
import {
  buildScheduleExport,
  mergeScheduleEntries,
  mergeScheduleJson,
  parseScheduleRows,
} from './schedule'

function testSemester(overrides: Partial<ScheduleSemester> = {}): ScheduleSemester {
  return {
    id: 'sem-1',
    name: '2026-2027 学年第一学期',
    startDate: '2026-09-07',
    totalWeeks: 16,
    createdAt: '2026-08-01T00:00:00.000Z',
    ...overrides,
  }
}

function testEntry(overrides: Partial<ScheduleEntry> = {}): ScheduleEntry {
  return {
    id: 'entry-1',
    semesterId: 'sem-1',
    name: '高等数学',
    teacher: '张老师',
    location: '1-101',
    weekday: 1,
    startPeriod: 1,
    endPeriod: 2,
    startWeek: 1,
    endWeek: 16,
    weekMode: 'all',
    customWeeks: '',
    color: '#3b82f6',
    note: '',
    createdAt: '2026-08-01T00:00:00.000Z',
    ...overrides,
  }
}

test('uses Xiamen University period times by default', () => {
  const schedule = normalizeScheduleData(undefined)
  assert.equal(schedule.periods.length, 11)
  assert.deepEqual(schedule.periods, XMU_PERIODS)
  assert.equal(schedule.periods[0].start, '08:00')
  assert.equal(schedule.periods[0].end, '08:45')
  assert.equal(schedule.periods[4].start, '14:30')
  assert.equal(schedule.periods[10].end, '21:45')
})

test('resolves every, odd, even and custom week rules', () => {
  const base = { startWeek: 1, endWeek: 16, weekMode: 'all' as const, customWeeks: '' }
  assert.deepEqual(resolveEntryWeeks({ ...base, weekMode: 'odd' }, 16), [1, 3, 5, 7, 9, 11, 13, 15])
  assert.deepEqual(resolveEntryWeeks({ ...base, weekMode: 'even' }, 16), [2, 4, 6, 8, 10, 12, 14, 16])
  assert.deepEqual(resolveEntryWeeks({ ...base, weekMode: 'custom', customWeeks: '1-3,5,8' }, 16), [
    1, 2, 3, 5, 8,
  ])
  assert.deepEqual(resolveEntryWeeks({ ...base, weekMode: 'custom', customWeeks: '1-20' }, 16), [
    1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16,
  ])
  assert.deepEqual(parseCustomWeeks('第1-2周、4，6-7'), [1, 2, 4, 6, 7])
  assert.equal(formatWeekRule({ ...base, weekMode: 'odd' }), '第 1-16 周 · 单周')
  assert.equal(
    formatWeekRule({ ...base, weekMode: 'custom', customWeeks: '1-3,5,8' }),
    '第 1-3,5,8 周',
  )
})

test('calculates semester weeks and occurrences from the Monday start date', () => {
  const semester = testSemester()
  assert.equal(semesterWeekOn(semester, new Date(2026, 8, 6)), null)
  assert.equal(semesterWeekOn(semester, new Date(2026, 8, 7)), 1)
  assert.equal(semesterWeekOn(semester, new Date(2026, 8, 13)), 1)
  assert.equal(semesterWeekOn(semester, new Date(2026, 8, 14)), 2)
  assert.equal(semesterWeekOn(semester, new Date(2026, 11, 28)), null)
  assert.equal(scheduleWeekDate(semester, 2, 3), '2026-09-16')

  const entry = testEntry({ startWeek: 1, endWeek: 2 })
  assert.deepEqual(
    occurrencesForEntry(semester, entry).map((item) => item.date),
    ['2026-09-07', '2026-09-14'],
  )

  const schedule = normalizeScheduleData({
    semesters: [semester],
    entries: [entry, testEntry({ id: 'entry-2', name: '大学物理', weekday: 3 })],
    activeSemesterId: semester.id,
  })
  const classes = occurrencesOnDate(schedule, new Date(2026, 8, 7))
  assert.equal(classes.length, 1)
  assert.equal(classes[0].entry.name, '高等数学')

  const next = nextScheduleOccurrence(schedule, new Date(2026, 8, 7, 10, 0))
  assert.equal(next?.entry.name, '大学物理')
  assert.equal(next?.date, '2026-09-09')

  const nextMath = nextScheduleOccurrence(schedule, new Date(2026, 8, 9, 12, 0))
  assert.equal(nextMath?.entry.name, '高等数学')
  assert.equal(nextMath?.date, '2026-09-14')
})

test('normalizes schedule data and keeps schedule CRUD consistent', () => {
  const data = emptyData()
  upsertScheduleSemester(data, { id: 's1', name: '2026 秋', startDate: '2026/9/7', totalWeeks: 16 })
  upsertScheduleSemester(data, { id: 's2', name: '2027 春', startDate: '2027-02-22', totalWeeks: 18 })
  upsertScheduleEntry(data, {
    id: 'e1',
    semesterId: 's1',
    name: '高等数学',
    weekday: '周一',
    startPeriod: 4,
    endPeriod: 2,
    color: '',
  })
  upsertScheduleEntry(data, {
    id: 'e2',
    semesterId: 's2',
    name: '线性代数',
    weekday: '周三',
    startPeriod: 1,
    endPeriod: 2,
  })

  assert.equal(data.schedule.semesters[0].startDate, '2026-09-07')
  assert.equal(data.schedule.activeSemesterId, 's1')
  assert.equal(data.schedule.entries[0].weekday, 1)
  assert.equal(data.schedule.entries[0].startPeriod, 2)
  assert.equal(data.schedule.entries[0].endPeriod, 4)
  assert.match(data.schedule.entries[0].color, /^#[0-9a-f]{6}$/i)
  assert.equal(data.schedule.entries[0].color, scheduleColorFor('高等数学'))

  setActiveScheduleSemester(data, 's2')
  assert.equal(data.schedule.activeSemesterId, 's2')
  removeScheduleEntry(data, 'e2')
  assert.equal(data.schedule.entries.length, 1)
  removeScheduleSemester(data, 's2')
  assert.equal(data.schedule.activeSemesterId, 's1')

  const normalized = normalizeData({
    schedule: {
      semesters: [testSemester()],
      entries: [testEntry(), testEntry({ id: 'orphan', semesterId: 'missing' })],
      activeSemesterId: 'missing',
    },
  })
  assert.equal(normalized.schedule.entries.length, 1)
  assert.equal(normalized.schedule.activeSemesterId, 'sem-1')
})

test('parses schedule CSV rows and merges duplicate entries by identity', () => {
  const semester = testSemester()
  const csv = [
    '课程名称,教师,教室,星期,开始节次,结束节次,起始周,结束周,周次类型,指定周,备注',
    '高等数学,张老师,1-101,周一,1,2,1,16,每周,,带教材',
    '大学物理,李老师,2-202,周三,3,4,1,16,单周,,',
    '大学英语,王老师,3-303,星期五,1-2,,1,8,指定周,"1-4,6-8",',
  ].join('\r\n')

  const parsed = parseScheduleRows(parseCsv(csv), semester)
  assert.equal(parsed.entries.length, 3)
  assert.equal(parsed.entries[0].name, '高等数学')
  assert.equal(parsed.entries[0].weekday, 1)
  assert.equal(parsed.entries[0].startPeriod, 1)
  assert.equal(parsed.entries[0].endPeriod, 2)
  assert.equal(parsed.entries[0].color, scheduleColorFor('高等数学'))
  assert.equal(parsed.entries[1].weekMode, 'odd')
  assert.equal(parsed.entries[2].weekday, 5)
  assert.equal(parsed.entries[2].weekMode, 'custom')
  assert.equal(parsed.entries[2].customWeeks, '1-4,6-8')
  assert.equal(parsed.entries[2].startPeriod, 1)
  assert.equal(parsed.entries[2].endPeriod, 2)

  const first = mergeScheduleEntries([], parsed.entries)
  assert.equal(first.summary.added, 3)
  const again = mergeScheduleEntries(first.entries, parsed.entries)
  assert.equal(again.summary.added, 0)
  assert.equal(again.summary.updated, 0)
  assert.equal(again.summary.skipped, 3)

  const changed = parsed.entries.map((entry, index) =>
    index === 0 ? { ...entry, location: '1-202' } : entry,
  )
  const updated = mergeScheduleEntries(first.entries, changed)
  assert.equal(updated.summary.updated, 1)
  assert.equal(updated.entries[0].location, '1-202')
})

test('round-trips schedule JSON and merges semesters by name when ids differ', () => {
  const semester = testSemester({ id: 'remote' })
  const entry = testEntry({ id: 'remote-entry', semesterId: 'remote' })
  const exported = buildScheduleExport(
    normalizeScheduleData({
      semesters: [semester],
      entries: [entry],
      activeSemesterId: 'remote',
      periods: XMU_PERIODS,
    }),
  )

  const fresh = emptyData()
  const first = mergeScheduleJson(fresh, JSON.stringify(exported), 'schedule.json')
  assert.equal(first.semestersAdded, 1)
  assert.equal(first.added, 1)
  assert.equal(fresh.schedule.semesters[0].id, 'remote')
  assert.equal(fresh.schedule.entries[0].id, 'remote-entry')
  assert.equal(fresh.schedule.activeSemesterId, 'remote')

  const again = mergeScheduleJson(fresh, JSON.stringify(exported), 'schedule.json')
  assert.equal(again.semestersAdded, 0)
  assert.equal(again.added, 0)
  assert.equal(again.skipped, 1)

  const local = emptyData()
  upsertScheduleSemester(local, {
    id: 'local',
    name: semester.name,
    startDate: semester.startDate,
    totalWeeks: semester.totalWeeks,
  })
  const merged = mergeScheduleJson(local, JSON.stringify(exported), 'schedule.json')
  assert.equal(merged.semestersAdded, 0)
  assert.equal(merged.added, 1)
  assert.equal(local.schedule.entries[0].semesterId, 'local')
})

test('groups same-name courses and detects overlapping week conflicts', () => {
  const entries = [
    testEntry({ id: 'a', name: '高等数学', weekday: 1, startPeriod: 1, endPeriod: 2 }),
    testEntry({
      id: 'b',
      name: '线性代数',
      weekday: 1,
      startPeriod: 2,
      endPeriod: 3,
      weekMode: 'odd',
      startWeek: 1,
      endWeek: 15,
    }),
    testEntry({ id: 'c', name: '大学英语', weekday: 2, startPeriod: 1, endPeriod: 2 }),
    testEntry({
      id: 'd',
      name: '体育',
      weekday: 1,
      startPeriod: 1,
      endPeriod: 2,
      weekMode: 'even',
      startWeek: 2,
      endWeek: 16,
    }),
    testEntry({ id: 'a2', name: '高等数学', weekday: 4, startPeriod: 1, endPeriod: 2 }),
  ]

  const groups = groupScheduleEntries(entries)
  assert.equal(groups.length, 4)
  const math = groups.find((group) => group.name === '高等数学')!
  assert.equal(math.entries.length, 2)
  assert.deepEqual(math.entries.map((entry) => entry.weekday), [1, 4])

  const conflicts = findScheduleConflicts(entries)
  assert.equal(conflicts.length, 2)
  const mathLinear = conflicts.find(
    (conflict) => conflict.first.name === '线性代数' || conflict.second.name === '线性代数',
  )!
  assert.equal(mathLinear.startPeriod, 2)
  assert.equal(mathLinear.endPeriod, 2)
  assert.deepEqual(mathLinear.weeks, [1, 3, 5, 7, 9, 11, 13, 15])
  const mathPe = conflicts.find(
    (conflict) => conflict.first.name === '体育' || conflict.second.name === '体育',
  )!
  assert.deepEqual(mathPe.weeks, [2, 4, 6, 8, 10, 12, 14, 16])
  assert.equal(formatWeekNumbers([1, 2, 3, 5]), '1-3,5')
})

test('normalizes imported schedule entries by semester', () => {
  const semester = normalizeScheduleSemester(testSemester())!
  const entry = normalizeScheduleEntry(
    {
      semesterId: semester.id,
      name: '  数据结构  ',
      weekday: '星期三',
      startPeriod: 3,
      endPeriod: 2,
      weekMode: 'odd',
      startWeek: 1,
      endWeek: 99,
    },
    semester,
  )
  assert.ok(entry)
  assert.equal(entry.name, '数据结构')
  assert.equal(entry.weekday, 3)
  assert.equal(entry.startPeriod, 2)
  assert.equal(entry.endPeriod, 3)
  assert.equal(entry.endWeek, 16)
})
