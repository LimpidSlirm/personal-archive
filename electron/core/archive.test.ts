import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  DATA_VERSION,
  autoSnapshotDir,
  emptyData,
  listAutoSnapshots,
  loadData,
  normalizeData,
  normalizeLibrary,
  removeItem,
  removeModule,
  resolveVault,
  restoreAutoSnapshot,
  saveData,
  saveFieldDefs,
  saveLibrary,
  setProfile,
  snapshotAuto,
  upsertItem,
  upsertModule,
  upsertRecord,
} from './store'
import { addFileToVault, deleteFileFromVault, detachFileReferences, fileAbsolutePath } from './vault'
import { createFullBackup, exportArchiveJson, importArchiveJson, restoreFromBackup } from './backup'
import { isDateDraftFor, isValidPartialDate, normalizeDateInput, partialDateEnd } from '../../shared/date'

const tempDirs: string[] = []

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'personal-archive-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length) {
    const dir = tempDirs.pop()!
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('creates the vault layout and persists the profile', () => {
  const vault = resolveVault(tempDir())

  assert.ok(fs.existsSync(vault.filesDir))
  assert.ok(fs.existsSync(vault.backupsDir))

  const data = loadData(vault)
  setProfile(data, { fullName: '  张三  ', email: 'me@example.com' })
  saveData(vault, data)

  const reloaded = loadData(vault)
  assert.equal(reloaded.profile.fullName, '张三')
  assert.equal(reloaded.profile.email, 'me@example.com')
  assert.ok(fs.existsSync(vault.dataFile))
})

test('upserts and removes collection items by id', () => {
  const data = emptyData()
  upsertItem(data, 'awards', { title: '一等奖' })
  const created = data.awards[0]
  assert.ok(created.id)

  upsertItem(data, 'awards', { ...created, title: '特等奖' })
  assert.equal(data.awards.length, 1)
  assert.equal(data.awards[0].title, '特等奖')

  upsertItem(data, 'skills', { name: 'Rust', level: 99 })
  assert.equal(data.skills[0].level, 5)

  removeItem(data, 'awards', created.id)
  assert.equal(data.awards.length, 0)
})

test('drops references to files that no longer exist', () => {
  const normalized = normalizeData({
    profile: { fullName: '李四', avatarFileId: 'ghost' },
    awards: [{ id: 'a1', title: '奖项', fileId: 'ghost' }],
    documents: [{ id: 'd1', title: '身份证', fileId: 'ghost', type: '身份证' }],
    files: [],
  })

  assert.equal(normalized.profile.avatarFileId, '')
  assert.equal(normalized.awards[0].fileId, '')
  assert.equal(normalized.documents[0].fileId, '')
})

test('copies imported files into the vault without touching the source', async () => {
  const vault = resolveVault(tempDir())
  const sourceDir = tempDir()
  const source = path.join(sourceDir, '证书.pdf')
  fs.writeFileSync(source, 'certificate-bytes')

  const record = await addFileToVault(vault, source, { category: '证书', tags: ['竞赛'] })

  assert.equal(record.originalName, '证书.pdf')
  assert.equal(record.mime, 'application/pdf')
  assert.equal(record.category, '证书')
  assert.equal(record.size, Buffer.byteLength('certificate-bytes'))
  assert.match(record.sha256, /^[0-9a-f]{64}$/)
  assert.ok(fs.existsSync(path.join(vault.root, record.relPath)))
  assert.equal(fs.readFileSync(path.join(vault.root, record.relPath), 'utf8'), 'certificate-bytes')
  assert.ok(fs.existsSync(source), 'source file is left untouched')

  deleteFileFromVault(vault, record)
  assert.equal(fs.existsSync(path.join(vault.root, record.relPath)), false)
  assert.ok(fs.existsSync(source))
})

test('refuses file records pointing outside the files directory', () => {
  const vault = resolveVault(tempDir())
  assert.throws(() => fileAbsolutePath(vault, { relPath: '../escape.txt' } as never))
})

test('detaching a deleted file clears avatar and attachment links', () => {
  const data = emptyData()
  data.profile.avatarFileId = 'f1'
  data.awards.push({
    id: 'a1',
    title: 'x',
    issuer: '',
    date: '',
    level: '',
    description: '',
    fileId: 'f1',
    extra: {},
  })
  data.documents.push({
    id: 'd1',
    title: 'y',
    type: '其他证件',
    fileId: 'f1',
    number: '',
    issueDate: '',
    expiryDate: '',
    issuer: '',
    note: '',
    extra: {},
  })

  detachFileReferences(data, 'f1')

  assert.equal(data.profile.avatarFileId, '')
  assert.equal(data.awards[0].fileId, '')
  assert.equal(data.documents[0].fileId, '')
})

test('creates a full backup and restores it over later changes', async () => {
  const root = tempDir()
  const vault = resolveVault(path.join(root, 'vault'))
  const data = loadData(vault)
  setProfile(data, { fullName: '原始姓名' })
  const source = path.join(root, 'photo.png')
  fs.writeFileSync(source, 'png-bytes')
  data.files.push(await addFileToVault(vault, source, { category: '照片' }))
  saveData(vault, data)

  const backupParent = path.join(root, 'backups-out')
  fs.mkdirSync(backupParent)
  const backupPath = createFullBackup(vault, backupParent)
  assert.ok(fs.existsSync(path.join(backupPath, 'archive.json')))
  assert.ok(!fs.existsSync(path.join(backupPath, 'backups')), 'backups folder is skipped')

  const mutated = loadData(vault)
  setProfile(mutated, { fullName: '改过的姓名' })
  mutated.files = []
  saveData(vault, mutated)
  assert.equal(loadData(vault).profile.fullName, '改过的姓名')

  restoreFromBackup(vault, backupPath)
  const restored = loadData(vault)
  assert.equal(restored.profile.fullName, '原始姓名')
  assert.equal(restored.files.length, 1)
  assert.ok(fs.existsSync(path.join(vault.root, restored.files[0].relPath)))
})

test('rejects restoring from a folder without archive.json', () => {
  const vault = resolveVault(tempDir())
  const empty = tempDir()
  assert.throws(() => restoreFromBackup(vault, empty), /archive\.json/)
})

test('round-trips data through JSON export and import', () => {
  const root = tempDir()
  const vault = resolveVault(path.join(root, 'vault'))
  const data = loadData(vault)
  setProfile(data, { fullName: '导出测试' })
  upsertItem(data, 'educations', { school: '某某大学', major: '自动化' })
  saveData(vault, data)

  const exportFile = path.join(root, 'out', 'data.json')
  exportArchiveJson(vault, exportFile)
  assert.ok(fs.existsSync(exportFile))

  const otherVault = resolveVault(path.join(root, 'other'))
  importArchiveJson(otherVault, exportFile)
  const imported = loadData(otherVault)
  assert.equal(imported.profile.fullName, '导出测试')
  assert.equal(imported.educations[0].school, '某某大学')
})

test('loads data written by an older version without losing entries', () => {
  const vault = resolveVault(tempDir())
  const legacy = {
    version: 2,
    profile: { fullName: '林墨', phone: '13800001234' },
    educations: [{ id: 'e1', school: '华东理工大学', major: '自动化', startDate: '2023-09' }],
    experiences: [{ id: 'x1', org: '智能车竞赛', role: '视觉', startDate: '2026-03' }],
    skills: [{ id: 's1', name: '嵌入式 C', level: 4 }],
    awards: [{ id: 'a1', title: '华东赛区二等奖', date: '2026-08' }],
    documents: [{ id: 'd1', title: '居民身份证', type: '身份证' }],
    files: [
      {
        id: 'f1',
        originalName: 'a.png',
        relPath: 'files/2026/12/a.png',
        category: '证件照',
        tags: ['测试'],
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ],
  }
  fs.writeFileSync(vault.dataFile, JSON.stringify(legacy), 'utf8')

  const data = loadData(vault)
  assert.equal(data.version, DATA_VERSION)
  assert.equal(data.profile.fullName, '林墨')
  assert.equal(data.educations[0].school, '华东理工大学')
  assert.equal(data.experiences[0].org, '智能车竞赛')
  assert.equal(data.skills[0].name, '嵌入式 C')
  assert.equal(data.awards[0].title, '华东赛区二等奖')
  assert.equal(data.documents[0].title, '居民身份证')
  assert.equal(data.files[0].tags[0], '测试')

  // 新版本才有的结构自动补齐，不影响旧记录
  assert.deepEqual(data.courses, [])
  assert.equal(data.library.fileCategories.length > 0, true)
  assert.deepEqual(data.modules, [])
  assert.deepEqual(data.educations[0].extra, {})
})

test('keeps a safety copy when the data file was written by a newer version', () => {
  const vault = resolveVault(tempDir())
  const newer = { version: DATA_VERSION + 5, profile: { fullName: '未来版本' }, unknownField: { a: 1 } }
  fs.writeFileSync(vault.dataFile, JSON.stringify(newer), 'utf8')

  const data = loadData(vault)
  assert.equal(data.profile.fullName, '未来版本')

  const copies = fs.readdirSync(vault.root).filter((name) => name.includes(`.v${DATA_VERSION + 5}-backup-`))
  assert.equal(copies.length, 1)
  const backup = JSON.parse(fs.readFileSync(path.join(vault.root, copies[0]), 'utf8'))
  assert.deepEqual(backup.unknownField, { a: 1 })
})

test('keeps student work and CET records with their proofs', () => {
  const data = emptyData()
  upsertItem(data, 'studentWorks', {
    org: '校学生会',
    role: '宣传部部长',
    startDate: '2024-09',
    endDate: '2025-06',
    fileId: 'proof-1',
  })
  upsertItem(data, 'englishTests', {
    type: 'cet6',
    score: 512,
    listening: 180,
    reading: 190,
    writing: 142,
    examDate: '2025-12',
    fileId: 'proof-2',
  })

  assert.equal(data.studentWorks.length, 1)
  assert.equal(data.studentWorks[0].startDate, '2024-09')
  assert.equal(data.studentWorks[0].fileId, 'proof-1')

  assert.equal(data.englishTests.length, 1)
  assert.equal(data.englishTests[0].type, 'CET-6', '类型自动归一为 CET-6')
  assert.equal(data.englishTests[0].score, 512)
  assert.equal(data.englishTests[0].listening, 180)
  assert.equal(data.englishTests[0].examDate, '2025-12')

  upsertItem(data, 'englishTests', { ...data.englishTests[0], score: 560 })
  assert.equal(data.englishTests.length, 1)
  assert.equal(data.englishTests[0].score, 560)

  removeItem(data, 'studentWorks', data.studentWorks[0].id)
  assert.equal(data.studentWorks.length, 0)
})

test('drops missing proof files for student work and CET records', () => {
  const data = normalizeData({
    studentWorks: [{ id: 'w1', org: '社团', fileId: 'ghost' }],
    englishTests: [{ id: 't1', type: 'CET-4', score: 480, fileId: 'ghost' }],
    files: [],
  })
  assert.equal(data.studentWorks[0].fileId, '')
  assert.equal(data.englishTests[0].fileId, '')
  assert.equal(data.englishTests[0].score, 480)
})

test('creates throttled auto snapshots and restores them', () => {
  const vault = resolveVault(tempDir())
  const data = loadData(vault)
  setProfile(data, { fullName: '第一次' })
  saveData(vault, data)

  const first = snapshotAuto(vault, 0)
  assert.ok(first)

  setProfile(data, { fullName: '第二次' })
  saveData(vault, data)
  const second = snapshotAuto(vault, 0)
  assert.ok(second)
  assert.notEqual(first, second)

  // 未到间隔时间时不重复生成
  assert.equal(snapshotAuto(vault, 60_000), null)

  const list = listAutoSnapshots(vault)
  assert.equal(list.entries.length, 2)

  setProfile(data, { fullName: '被覆盖' })
  saveData(vault, data)

  const restored = restoreAutoSnapshot(vault, first!)
  assert.equal(restored.profile.fullName, '第一次')
  assert.equal(loadData(vault).profile.fullName, '第一次')

  assert.throws(() => restoreAutoSnapshot(vault, '../escape.json'), /快照/)
})

test('prunes auto snapshots but keeps recent ones', () => {
  const vault = resolveVault(tempDir())
  const data = loadData(vault)
  saveData(vault, data)

  const dir = autoSnapshotDir(vault)
  fs.mkdirSync(dir, { recursive: true })
  for (let index = 0; index < 70; index += 1) {
    const day = String(1 + (index % 20)).padStart(2, '0')
    const stamp = `202612${day}-0000${String(index).padStart(2, '0')}`
    fs.writeFileSync(path.join(dir, `archive-${stamp}.json`), '{}', 'utf8')
  }

  const data2 = loadData(vault)
  setProfile(data2, { fullName: '触发快照' })
  saveData(vault, data2)
  snapshotAuto(vault, 0)

  const entries = listAutoSnapshots(vault).entries
  assert.ok(entries.length < 71, `应清理部分旧快照，实际 ${entries.length}`)
  assert.ok(entries.length >= 30, `至少保留每日快照，实际 ${entries.length}`)
})

test('recovers from a corrupt data file instead of crashing', () => {
  const vault = resolveVault(tempDir())
  fs.writeFileSync(vault.dataFile, '{ not json', 'utf8')

  const data = loadData(vault)
  assert.deepEqual(data.educations, [])
  assert.equal(data.profile.fullName, '')
  assert.ok(fs.readdirSync(vault.root).some((name) => name.includes('.corrupt-')))
})

test('keeps custom fields, custom modules and their records', () => {
  const normalized = normalizeData({
    library: {
      fileCategories: ['证书'],
      documentTypes: ['护照'],
      skillCategories: ['语言'],
      awardLevels: ['院级'],
    },
    fieldDefs: {
      educations: [{ id: 'f1', name: '导师', type: 'text', required: true, showInList: true }],
    },
    modules: [
      {
        id: 'm1',
        name: '论文',
        fields: [{ id: 'f2', name: '发表时间', type: 'date', showInTimeline: true }],
      },
    ],
    records: [
      { id: 'r1', moduleId: 'm1', title: '论文 A', extra: { f2: '2025-01-01' } },
      { id: 'r2', moduleId: 'missing', title: '孤立记录' },
    ],
    educations: [{ id: 'e1', school: '某某大学', extra: { f1: '王老师', ghost: '忽略' } }],
  })

  assert.equal(normalized.fieldDefs.educations[0].name, '导师')
  assert.equal(normalized.fieldDefs.educations[0].required, true)
  assert.equal(normalized.educations[0].extra.f1, '王老师')
  assert.equal(normalized.modules[0].name, '论文')
  assert.deepEqual(
    normalized.records.map((record) => record.id),
    ['r1'],
  )
  assert.equal(normalized.records[0].extra.f2, '2025-01-01')
  assert.deepEqual(normalized.library.documentTypes, ['护照'])
})

test('removing a module also removes its records', () => {
  const data = emptyData()
  upsertModule(data, { id: 'm1', name: '专利', fields: [] })
  upsertRecord(data, { id: 'r1', moduleId: 'm1', title: '一项专利' })
  upsertRecord(data, { id: 'r2', moduleId: 'm1', title: '另一项专利' })
  assert.equal(data.records.length, 2)

  removeModule(data, 'm1')
  assert.equal(data.modules.length, 0)
  assert.equal(data.records.length, 0)
})

test('rejects records for a module that does not exist', () => {
  const data = emptyData()
  assert.throws(() => upsertRecord(data, { id: 'r1', moduleId: 'ghost', title: 'x' }), /模块/)
})

test('drops file-typed field values pointing at missing files', () => {
  const data = normalizeData({
    fieldDefs: { awards: [{ id: 'fa', name: '证书附件', type: 'file' }] },
    awards: [{ id: 'a1', title: '奖项', extra: { fa: 'ghost', other: '保留' } }],
    files: [],
  })
  assert.equal(data.awards[0].extra.fa, undefined)
  assert.equal(data.awards[0].extra.other, '保留')
})

test('normalizes year, year-month and full dates', () => {
  assert.equal(normalizeDateInput('2023'), '2023')
  assert.equal(normalizeDateInput('2023-9'), '2023-09')
  assert.equal(normalizeDateInput('2023/9/5'), '2023-09-05')
  assert.equal(normalizeDateInput('2023年9月'), '2023-09')
  assert.equal(normalizeDateInput('2023年9月5日'), '2023-09-05')
  assert.equal(normalizeDateInput(''), '')
  assert.equal(normalizeDateInput('待定'), '待定')

  assert.equal(isValidPartialDate('2023'), true)
  assert.equal(isValidPartialDate('2023-09'), true)
  assert.equal(isValidPartialDate('2023-09-30'), true)
  assert.equal(isValidPartialDate('2023-13'), false)
  assert.equal(isValidPartialDate('2023-02-30'), false)
  assert.equal(isValidPartialDate('20'), false)

  assert.equal(partialDateEnd('2023'), new Date(2023, 11, 31).getTime())
  assert.equal(partialDateEnd('2023-02'), new Date(2023, 2, 0).getTime())
})

test('keeps raw date drafts while typing instead of auto-completing', () => {
  assert.equal(isDateDraftFor('2025-', '2025'), true)
  assert.equal(isDateDraftFor('2025-1', '2025-01'), true)
  assert.equal(isDateDraftFor('2025-10', '2025-10'), true)
  assert.equal(isDateDraftFor('2025-11', '2025-1'), false)
})

test('stores partial dates in canonical form', () => {
  const data = emptyData()
  upsertItem(data, 'awards', { title: 'x', date: '2024年9月' })
  assert.equal(data.awards[0].date, '2024-09')

  upsertItem(data, 'educations', { school: 's', startDate: '2023', endDate: '2025/6' })
  assert.equal(data.educations[0].startDate, '2023')
  assert.equal(data.educations[0].endDate, '2025-06')

  upsertModule(data, {
    id: 'm1',
    name: '论文',
    fields: [{ id: 'fd', name: '见刊时间', type: 'date' }],
  })
  upsertRecord(data, { moduleId: 'm1', title: 't', date: '2024', extra: { fd: '2024.3' } })
  assert.equal(data.records[0].date, '2024')
  assert.equal(data.records[0].extra.fd, '2024-03')

  const normalized = normalizeData({ profile: { birthDate: '2000年1月' } })
  assert.equal(normalized.profile.birthDate, '2000-01')
})

test('saves custom field definitions per module and library lists', () => {  const data = emptyData()
  saveFieldDefs(data, 'awards', [
    { id: 'f1', name: '赛事级别', type: 'text', required: false, showInList: true },
    { id: '', name: '   ', type: 'text' } as never,
  ])
  assert.equal(data.fieldDefs.awards.length, 1)
  assert.equal(data.fieldDefs.awards[0].name, '赛事级别')
  assert.equal(data.fieldDefs.awards[0].type, 'text')

  saveLibrary(data, { fileCategories: ['自定义分类'] })
  assert.deepEqual(data.library.fileCategories, ['自定义分类'])
  assert.equal(data.library.documentTypes.length > 0, true)
  assert.deepEqual(normalizeLibrary({ fileCategories: ['个人'] }).fileCategories, ['个人'])
})
