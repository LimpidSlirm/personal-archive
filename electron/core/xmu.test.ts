import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  cleanXmuCourseName,
  parseXmuDomBlocks,
  parseXmuPayloads,
  parseXmuWeekBitmask,
  parseXmuWeeks,
} from '../../shared/xmu'

test('parses Ehall wdkbby timetable response fields', () => {
  const payload = {
    datas: {
      cxxszhxqkb: {
        rows: [
          {
            KCM: 'Android技术开发基础',
            SKJS: '金旭亮',
            JASMC: '综教A504',
            SKXQ: 4,
            KSJC: 1,
            JSJC: 2,
            ZCMC: '1-8周',
            SKZC: '1111111100000000',
            XNXQDM_DISPLAY: '2022-2023学年 2学期',
          },
          {
            KCM: '大学英语',
            SKJS: '王老师',
            JASMC: '1-101',
            SKXQ: '星期一',
            KSJC: 3,
            JSJC: 4,
            ZCMC: '1-16周(单)',
            XNXQDM_DISPLAY: '2022-2023学年 2学期',
          },
        ],
      },
    },
  }

  const preview = parseXmuPayloads([
    { url: 'https://jw.xmu.edu.cn/jwapp/sys/wdkbby/modules/xskcb/cxxszhxqkbcx.do', body: JSON.stringify(payload) },
  ])
  assert.ok(preview)
  assert.equal(preview.semesterName, '2022-2023学年 2学期')
  assert.equal(preview.entries.length, 2)
  assert.equal(preview.entries[0].name, 'Android技术开发基础')
  assert.equal(preview.entries[0].teacher, '金旭亮')
  assert.equal(preview.entries[0].location, '综教A504')
  assert.equal(preview.entries[0].weekday, 4)
  assert.equal(preview.entries[0].startPeriod, 1)
  assert.equal(preview.entries[0].endPeriod, 2)
  assert.equal(preview.entries[0].weekMode, 'all')
  assert.equal(preview.entries[0].endWeek, 8)
  assert.equal(preview.entries[1].weekday, 1)
  assert.equal(preview.entries[1].weekMode, 'odd')
  assert.equal(preview.entries[1].endWeek, 16)
  assert.equal(preview.totalWeeks, 16)
})

test('parses aliases from common timetable JSON shapes and ignores unrelated arrays', () => {
  const payload = {
    data: {
      term: '2025-2026-1',
      kbList: [
        {
          kcmc: '高等数学',
          xm: '张老师',
          jxdd: '翔安 1-101',
          xqj: 2,
          jc: '5-6节',
          zcd: '1-16周',
        },
      ],
      scores: [{ name: '无关成绩', value: 90 }],
    },
  }
  const preview = parseXmuPayloads([{ url: 'https://example.test/kb', body: JSON.stringify(payload) }])
  assert.ok(preview)
  assert.equal(preview.semesterName, '2025-2026 学年第一学期')
  assert.equal(preview.entries.length, 1)
  assert.equal(preview.entries[0].name, '高等数学')
  assert.equal(preview.entries[0].teacher, '张老师')
  assert.equal(preview.entries[0].location, '翔安 1-101')
  assert.equal(preview.entries[0].weekday, 2)
  assert.equal(preview.entries[0].startPeriod, 5)
  assert.equal(preview.entries[0].endPeriod, 6)
})

test('parses multiple meetings from YPSJDD when structured fields are absent', () => {
  const payload = {
    rows: [
      {
        KCM: '物理实验',
        SKJS: '李老师',
        YPSJDD: '1-8周 星期一 6-7节 综教A504,1-8周 星期四 1-2节 综教A504',
      },
    ],
  }
  const preview = parseXmuPayloads([{ url: 'https://example.test/kb', body: JSON.stringify(payload) }])
  assert.ok(preview)
  assert.equal(preview.entries.length, 2)
  assert.equal(preview.entries[0].weekday, 1)
  assert.equal(preview.entries[0].startPeriod, 6)
  assert.equal(preview.entries[0].endPeriod, 7)
  assert.equal(preview.entries[0].location, '综教A504')
  assert.equal(preview.entries[1].weekday, 4)
  assert.equal(preview.entries[1].startPeriod, 1)
  assert.equal(preview.entries[1].endPeriod, 2)
})

test('parses timetable blocks extracted from the XMU timetable DOM', () => {
  const preview = parseXmuDomBlocks(
    [
      {
        weekday: 1,
        startPeriod: 1,
        endPeriod: 2,
        lines: ['1-16周', '数据结构与算法实验(01)', '罗锦才,周笋,林少君', '文宣楼（4号楼）B405'],
      },
      {
        weekday: 3,
        startPeriod: 3,
        endPeriod: 4,
        lines: ['1-15单周', '模拟电子技术(01)', '金辉宇', '学武楼（1号楼）A107'],
      },
      {
        weekday: 5,
        startPeriod: 5,
        endPeriod: 6,
        lines: ['1-7单周', '形势与政策（3）(27)', '胡雄', '学武楼（1号楼）C201'],
      },
      {
        weekday: 2,
        startPeriod: 9,
        endPeriod: 11,
        lines: ['1-16周', '数据结构与算法(01)', '周笋', '学武楼（1号楼）C107'],
      },
    ],
    '2026-2027学年 秋季学期',
  )
  assert.ok(preview)
  assert.equal(preview.semesterName, '2026-2027学年 秋季学期')
  assert.equal(preview.entries.length, 4)
  assert.equal(preview.entries[0].weekday, 1)
  assert.equal(preview.entries[0].startPeriod, 1)
  assert.equal(preview.entries[0].endPeriod, 2)
  assert.equal(preview.entries[0].teacher, '罗锦才,周笋,林少君')
  assert.equal(preview.entries[0].location, '文宣楼（4号楼）B405')
  assert.equal(preview.entries[1].weekMode, 'odd')
  assert.equal(preview.entries[1].endWeek, 15)
  assert.equal(preview.entries[3].startPeriod, 9)
  assert.equal(preview.entries[3].endPeriod, 11)
})

test('merges same-name courses in the same time slot into one class session', () => {
  const preview = parseXmuDomBlocks(
    [
      {
        weekday: 1,
        startPeriod: 1,
        endPeriod: 2,
        lines: ['1-16周', '数据结构与算法实验(01)', '罗锦才,周笋', '文宣楼B405'],
      },
      {
        weekday: 1,
        startPeriod: 1,
        endPeriod: 2,
        lines: ['1-16周', '数据结构与算法实验(01)', '罗锦才,周笋', '文宣楼B404'],
      },
      {
        weekday: 3,
        startPeriod: 1,
        endPeriod: 4,
        lines: ['1-2周', '大学物理实验(09)', '郭健', '学武楼A201'],
      },
      {
        weekday: 3,
        startPeriod: 1,
        endPeriod: 4,
        lines: ['3-16周', '大学物理实验(09)', '李鑫,吕苗', '学武楼A201'],
      },
      {
        weekday: 4,
        startPeriod: 3,
        endPeriod: 4,
        lines: ['1-16周', '概率统计(A)(02)', '刘利军', '学武楼A307'],
      },
      {
        weekday: 1,
        startPeriod: 3,
        endPeriod: 4,
        lines: ['1-16周', '概率统计(A)(02)', '刘利军', '学武楼A307'],
      },
    ],
    '2026-2027学年 秋季学期',
  )
  assert.ok(preview)
  assert.equal(preview.entries.length, 4)
  const dataStructure = preview.entries.find((entry) => entry.name === '数据结构与算法实验')!
  assert.equal(dataStructure.location, '文宣楼B405 / 文宣楼B404')
  assert.equal(dataStructure.teacher, '罗锦才,周笋')
  const physics = preview.entries.find((entry) => entry.name === '大学物理实验')!
  assert.equal(physics.weekMode, 'all')
  assert.equal(physics.startWeek, 1)
  assert.equal(physics.endWeek, 16)
  assert.match(physics.teacher, /郭健.*李鑫,吕苗/)
  const probability = preview.entries.filter((entry) => entry.name === '概率统计(A)')
  assert.equal(probability.length, 2)
  assert.deepEqual(probability.map((entry) => entry.weekday).sort(), [1, 4])
})

test('cleans trailing numeric course codes while preserving letters in names', () => {
  assert.equal(cleanXmuCourseName('数据结构与算法实验(01)'), '数据结构与算法实验')
  assert.equal(cleanXmuCourseName('概率统计(A)(02)'), '概率统计(A)')
  assert.equal(cleanXmuCourseName('形势与政策（3）(27)'), '形势与政策（3）')
  assert.equal(cleanXmuCourseName('大学物理B（下）(06)'), '大学物理B（下）')
  assert.equal(cleanXmuCourseName('概率统计（A）'), '概率统计（A）')
})

test('parses week text and bitmasks', () => {
  assert.deepEqual(parseXmuWeeks('1-16周(单)'), {
    startWeek: 1,
    endWeek: 16,
    weekMode: 'odd',
    customWeeks: '',
  })
  assert.deepEqual(parseXmuWeeks('1-8周,10-16周'), {
    startWeek: 1,
    endWeek: 16,
    weekMode: 'custom',
    customWeeks: '1,2,3,4,5,6,7,8,10,11,12,13,14,15,16',
  })
  assert.deepEqual(parseXmuWeekBitmask('1010100000000000'), {
    startWeek: 1,
    endWeek: 5,
    weekMode: 'odd',
    customWeeks: '',
  })
  assert.equal(parseXmuWeeks(''), null)
})
