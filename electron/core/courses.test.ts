import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildCoursesExport,
  computeCourseStats,
  courseKey,
  decodeCsv,
  defaultIncluded,
  mergeCourses,
  parseCourseRows,
  parseCoursesJson,
  parseCsv,
  toCourseRecord,
} from './courses'
import type { CourseRecord } from '../../shared/types'

const SAMPLE = [
  '学年学期,课程号,课程名,等级成绩,课程类别,课程性质,学分,学时,绩点',
  '2025-2026学年 第一学期,U10301600009,国家安全教育,合格,公共基本课程,必修,1.0,24,N/A',
  '2025-2026学年 第一学期,190200000015,"军事技能, 含实训",,公共基本课程,必修,2.0,112,3.3',
  '2025-2026学年 第一学期,140080030008,线性代数I,,学科通修课程,必修,3.0,64,3.3',
  '2025-2026学年 第一学期,G001,艺术鉴赏,,通识教育课程,选修,2.0,32,4.0',
].join('\r\n')

test('parses quoted fields and CRLF row endings', () => {
  const rows = parseCsv(SAMPLE)
  assert.equal(rows.length, 5)
  assert.equal(rows[2][2], '军事技能, 含实训')
  assert.equal(rows[4][2], '艺术鉴赏')
})

test('strips the UTF-8 BOM when decoding', () => {
  const text = decodeCsv(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('课程名,学分\n', 'utf8')]))
  assert.equal(text.startsWith('课程名'), true)
})

test('locates the header row after leading metadata lines', () => {
  const rows = parseCsv(['成绩查询结果', '', '学年学期,课程名,课程类别,课程性质,学分,绩点', '2025,微积分,学科通修,必修,5,4.0'].join('\n'))
  const courses = parseCourseRows(rows)
  assert.equal(courses.length, 1)
  assert.equal(courses[0].name, '微积分')
  assert.equal(courses[0].credit, 5)
  assert.equal(courses[0].gpa, 4)
})

test('rejects a file without the required header', () => {
  assert.throws(() => parseCourseRows(parseCsv(['a,b,c', '1,2,3'].join('\n'))), /表头/)
})

test('parses the sample grade sheet', () => {
  const courses = parseCourseRows(parseCsv(SAMPLE))
  assert.equal(courses.length, 4)

  const [national, military, linear, art] = courses
  assert.equal(national.gpa, null, 'N/A cannot be parsed as a number')
  assert.equal(military.name, '军事技能, 含实训')
  assert.equal(military.credit, 2)
  assert.equal(military.gpa, 3.3)
  assert.equal(linear.category, '学科通修课程')
  assert.equal(art.category, '通识教育课程')
  assert.equal(national.term, '2025-2026学年 第一学期')
})

test('excludes ungraded and general-education courses by default', () => {
  const courses = parseCourseRows(parseCsv(SAMPLE))
  assert.equal(defaultIncluded(courses[0]), false, '两级制课程没有绩点')
  assert.equal(defaultIncluded(courses[1]), true)
  assert.equal(defaultIncluded(courses[3]), false, '通识教育默认不计入')
})

test('merges imports without duplicating courses or losing selection', () => {
  const parsed = parseCourseRows(parseCsv(SAMPLE))
  const first = mergeCourses([], parsed, '全部成绩查询.csv')
  assert.equal(first.summary.added, 4)
  assert.equal(first.courses.length, 4)

  const linear = first.courses.find((course) => course.name === '线性代数I')!
  linear.included = true

  const again = mergeCourses(first.courses, parsed, '全部成绩查询.csv')
  assert.equal(again.summary.added, 0)
  assert.equal(again.summary.skipped, 4)
  assert.equal(again.courses.length, 4)
  assert.equal(again.courses.find((course) => course.name === '线性代数I')!.included, true)

  const rescored = parsed.map((course) =>
    course.name === '线性代数I' ? { ...course, gpa: 3.7 } : course,
  )
  const updated = mergeCourses(again.courses, rescored, '全部成绩查询.csv')
  assert.equal(updated.summary.updated, 1)
  const updatedLinear = updated.courses.find((course) => course.name === '线性代数I')!
  assert.equal(updatedLinear.gpa, 3.7)
  assert.equal(updatedLinear.included, true, '更新分数时保留用户勾选')
})

test('computes credits per category and weighted GPA over selected courses', () => {
  const courses: CourseRecord[] = [
    { ...toCourseRecord({ term: 'T1', name: 'A', category: '必修', property: '必修', credit: 3, gpa: 4 }, 'x'), included: true },
    { ...toCourseRecord({ term: 'T1', name: 'B', category: '必修', property: '必修', credit: 2, gpa: 3 }, 'x'), included: true },
    { ...toCourseRecord({ term: 'T1', name: 'C', category: '通识', property: '选修', credit: 4, gpa: 2 }, 'x'), included: false },
    { ...toCourseRecord({ term: 'T1', name: 'D', category: '通识', property: '选修', credit: null, gpa: null }, 'x'), included: true },
  ]

  const stats = computeCourseStats(courses)
  assert.equal(stats.earnedCredits, 9)
  assert.equal(stats.selectedCredits, 5)
  assert.equal(stats.weightedGpa, 3.6)
  assert.deepEqual(stats.categoryCredits, [
    { category: '必修', credits: 5 },
    { category: '通识', credits: 4 },
  ])
})

test('exports and re-imports grade JSON', () => {
  const parsed = parseCourseRows(parseCsv(SAMPLE))
  const records = parsed.map((course) => toCourseRecord(course, 'a.csv'))
  const exported = JSON.stringify(buildCoursesExport(records))

  const restored = parseCoursesJson(exported)
  assert.equal(restored.length, records.length)
  assert.equal(restored[1].name, records[1].name)
  assert.equal(restored[1].included, records[1].included)

  const bare = parseCoursesJson(JSON.stringify([{ name: '单独课程', credit: '3', gpa: '4.0' }]))
  assert.equal(bare.length, 1)
  assert.equal(bare[0].credit, 3)
  assert.equal(bare[0].term, '未知学期')

  assert.throws(() => parseCoursesJson('{"foo":1}'), /courses/)
  assert.throws(() => parseCoursesJson('[]'), /没有可用记录/)
})

test('course identity ignores term-name collisions only', () => {
  assert.equal(courseKey({ term: 'T', name: 'N', credit: 1, gpa: 2 }), 'T|N|1|2')
  assert.notEqual(
    courseKey({ term: 'T', name: 'N', credit: 1, gpa: 2 }),
    courseKey({ term: 'T2', name: 'N', credit: 1, gpa: 2 }),
  )
})
