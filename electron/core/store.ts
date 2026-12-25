import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { DEFAULT_LIBRARY, FIELD_TYPES } from '../../shared/constants'
import { normalizeDateInput } from '../../shared/date'
import {
  normalizeScheduleData,
  normalizeScheduleEntry,
  normalizeSchedulePeriods,
  normalizeScheduleSemester,
} from '../../shared/schedule'
import type {
  ArchiveData,
  Award,
  BuiltinModuleKey,
  CollectionKey,
  CourseRecord,
  CustomModule,
  CustomRecord,
  DocumentItem,
  Education,
  EnglishTest,
  Experience,
  ExperienceKind,
  ExtraValues,
  FieldDef,
  FieldType,
  FileRecord,
  Library,
  Profile,
  ScheduleEntry,
  SchedulePeriod,
  ScheduleSemester,
  Skill,
  StudentWork,
} from '../../shared/types'

export const DATA_VERSION = 5

export interface VaultPaths {
  root: string
  dataFile: string
  filesDir: string
  backupsDir: string
}

export const BUILTIN_MODULE_KEYS: BuiltinModuleKey[] = [
  'educations',
  'experiences',
  'studentWorks',
  'skills',
  'awards',
  'documents',
  'englishTests',
  'files',
]

const FIELD_TYPE_VALUES = FIELD_TYPES.map((item) => item.value)

export function resolveVault(root: string): VaultPaths {
  const abs = path.resolve(root)
  const paths: VaultPaths = {
    root: abs,
    dataFile: path.join(abs, 'archive.json'),
    filesDir: path.join(abs, 'files'),
    backupsDir: path.join(abs, 'backups'),
  }
  for (const dir of [paths.root, paths.filesDir, paths.backupsDir]) {
    fs.mkdirSync(dir, { recursive: true })
  }
  return paths
}

export function emptyData(): ArchiveData {
  return {
    version: DATA_VERSION,
    profile: {
      fullName: '',
      englishName: '',
      gender: '',
      birthDate: '',
      phone: '',
      email: '',
      location: '',
      hometown: '',
      website: '',
      bio: '',
      avatarFileId: '',
    },
    educations: [],
    experiences: [],
    skills: [],
    awards: [],
    documents: [],
    studentWorks: [],
    englishTests: [],
    files: [],
    courses: [],
    schedule: normalizeScheduleData(undefined),
    library: normalizeLibrary(DEFAULT_LIBRARY),
    fieldDefs: emptyFieldDefs(),
    modules: [],
    records: [],
  }
}

function emptyFieldDefs(): Record<BuiltinModuleKey, FieldDef[]> {
  return {
    educations: [],
    experiences: [],
    studentWorks: [],
    skills: [],
    awards: [],
    documents: [],
    englishTests: [],
    files: [],
  }
}

export function loadData(paths: VaultPaths): ArchiveData {
  fs.mkdirSync(paths.root, { recursive: true })
  if (!fs.existsSync(paths.dataFile)) {
    const data = emptyData()
    saveData(paths, data)
    return data
  }
  try {
    const raw: unknown = JSON.parse(fs.readFileSync(paths.dataFile, 'utf8'))
    const version = isObject(raw) && typeof raw.version === 'number' ? raw.version : 0
    if (version > DATA_VERSION) {
      // 旧程序打开新版本写的数据时，先留一份副本，避免保存时丢掉不认识的字段
      const stamp = new Date().toISOString().replace(/[:.]/g, '-')
      try {
        fs.copyFileSync(paths.dataFile, `${paths.dataFile}.v${version}-backup-${stamp}`)
      } catch {
        // 备份失败不阻塞启动
      }
    }
    return normalizeData(raw)
  } catch {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    try {
      fs.copyFileSync(paths.dataFile, `${paths.dataFile}.corrupt-${stamp}`)
    } catch {
      // a failed safety copy must not block starting up
    }
    const data = emptyData()
    saveData(paths, data)
    return data
  }
}

export function saveData(paths: VaultPaths, data: ArchiveData): void {
  fs.mkdirSync(path.dirname(paths.dataFile), { recursive: true })
  const tmp = `${paths.dataFile}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8')
  if (fs.existsSync(paths.dataFile)) {
    try {
      fs.copyFileSync(paths.dataFile, `${paths.dataFile}.bak`)
    } catch {
      // a failed safety copy must not block saving
    }
  }
  fs.renameSync(tmp, paths.dataFile)
}

export function setProfile(data: ArchiveData, profile: unknown): ArchiveData {
  data.profile = normalizeProfile(profile)
  return data
}

export function upsertItem(data: ArchiveData, key: CollectionKey, input: unknown): ArchiveData {
  const list = data[key] as Array<{ id: string }>
  const normalized = normalizeItem(key, input)
  canonicalizeExtraDates(data.fieldDefs[key], normalized.extra)
  const index = list.findIndex((item) => item.id === normalized.id)
  if (index >= 0) {
    list[index] = normalized
  } else {
    list.push(normalized)
  }
  return data
}

export function removeItem(data: ArchiveData, key: CollectionKey, id: string): ArchiveData {
  const list = data[key] as Array<{ id: string }>
  const index = list.findIndex((item) => item.id === id)
  if (index >= 0) {
    list.splice(index, 1)
  }
  return data
}

export function upsertScheduleSemester(data: ArchiveData, input: unknown): ArchiveData {
  const semester = normalizeScheduleSemester(input)
  if (!semester) throw new Error('学期名称不能为空')
  const index = data.schedule.semesters.findIndex((item) => item.id === semester.id)
  if (index >= 0) {
    semester.createdAt = data.schedule.semesters[index].createdAt
    data.schedule.semesters[index] = semester
  } else {
    data.schedule.semesters.push(semester)
  }
  if (!data.schedule.activeSemesterId) data.schedule.activeSemesterId = semester.id
  return data
}

export function removeScheduleSemester(data: ArchiveData, id: string): ArchiveData {
  data.schedule.semesters = data.schedule.semesters.filter((item) => item.id !== id)
  data.schedule.entries = data.schedule.entries.filter((entry) => entry.semesterId !== id)
  if (data.schedule.activeSemesterId === id) {
    data.schedule.activeSemesterId = data.schedule.semesters[0]?.id ?? ''
  }
  return data
}

export function setActiveScheduleSemester(data: ArchiveData, id: string): ArchiveData {
  if (id) {
    if (!data.schedule.semesters.some((item) => item.id === id)) throw new Error('学期不存在')
    data.schedule.activeSemesterId = id
  } else {
    data.schedule.activeSemesterId = data.schedule.semesters[0]?.id ?? ''
  }
  return data
}

export function upsertScheduleEntry(data: ArchiveData, input: unknown): ArchiveData {
  const raw = isObject(input) ? input : {}
  const semesterId = str(raw.semesterId)
  const semester = data.schedule.semesters.find((item) => item.id === semesterId)
  if (!semester) throw new Error('所属学期不存在')
  const entry = normalizeScheduleEntry({ ...raw, semesterId }, semester)
  if (!entry) throw new Error('课程名称不能为空')
  const index = data.schedule.entries.findIndex((item) => item.id === entry.id)
  if (index >= 0) {
    entry.createdAt = data.schedule.entries[index].createdAt
    data.schedule.entries[index] = entry
  } else {
    data.schedule.entries.push(entry)
  }
  return data
}

export function removeScheduleEntry(data: ArchiveData, id: string): ArchiveData {
  data.schedule.entries = data.schedule.entries.filter((entry) => entry.id !== id)
  return data
}

export function saveSchedulePeriods(data: ArchiveData, input: unknown): ArchiveData {
  const periods = normalizeSchedulePeriods(input)
  for (const period of periods) {
    if (!period.start || !period.end) throw new Error('每节课都需要填写起止时间')
    if (period.start >= period.end) {
      throw new Error(`第 ${period.period} 节的结束时间必须晚于开始时间`)
    }
  }
  data.schedule.periods = periods
  return data
}

export function saveLibrary(data: ArchiveData, input: unknown): ArchiveData {
  data.library = normalizeLibrary(input)
  return data
}

export function saveFieldDefs(data: ArchiveData, key: BuiltinModuleKey, input: unknown): ArchiveData {
  if (!BUILTIN_MODULE_KEYS.includes(key)) throw new Error('未知模块')
  data.fieldDefs[key] = normalizeFieldList(input)
  return data
}

export function upsertModule(data: ArchiveData, input: unknown): ArchiveData {
  const normalized = normalizeModule(input)
  const index = data.modules.findIndex((item) => item.id === normalized.id)
  if (index >= 0) {
    data.modules[index] = normalized
  } else {
    data.modules.push(normalized)
  }
  return data
}

export function removeModule(data: ArchiveData, id: string): ArchiveData {
  data.modules = data.modules.filter((module) => module.id !== id)
  data.records = data.records.filter((record) => record.moduleId !== id)
  return data
}

export function upsertRecord(data: ArchiveData, input: unknown): ArchiveData {
  const normalized = normalizeRecord(input)
  const module = data.modules.find((item) => item.id === normalized.moduleId)
  if (!module) {
    throw new Error('所属自定义模块不存在')
  }
  canonicalizeExtraDates(module.fields, normalized.extra)
  const index = data.records.findIndex((item) => item.id === normalized.id)
  if (index >= 0) {
    data.records[index] = { ...normalized, createdAt: data.records[index].createdAt }
  } else {
    data.records.push(normalized)
  }
  return data
}

export function removeRecord(data: ArchiveData, id: string): ArchiveData {
  data.records = data.records.filter((record) => record.id !== id)
  return data
}

export interface AutoSnapshotEntry {
  name: string
  createdAt: string
  size: number
}

export interface AutoSnapshotList {
  dir: string
  entries: AutoSnapshotEntry[]
}

const AUTO_SNAPSHOT_DIR = 'auto'
const AUTO_SNAPSHOT_INTERVAL_MS = 60_000
const AUTO_SNAPSHOT_KEEP = 60
const AUTO_SNAPSHOT_DAILY = 30

export function autoSnapshotDir(paths: VaultPaths): string {
  return path.join(paths.backupsDir, AUTO_SNAPSHOT_DIR)
}

function snapshotStamp(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  const ms = String(date.getMilliseconds()).padStart(3, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}-${ms}`
}

/**
 * 保存后调用：最多每分钟留一份快照，保留最近 60 份，另外每天首份长期保留。
 */
export function snapshotAuto(paths: VaultPaths, intervalMs = AUTO_SNAPSHOT_INTERVAL_MS): string | null {
  if (!fs.existsSync(paths.dataFile)) return null

  const dir = autoSnapshotDir(paths)
  fs.mkdirSync(dir, { recursive: true })

  const files = fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .sort()

  const latest = files[files.length - 1]
  if (latest) {
    const stat = fs.statSync(path.join(dir, latest))
    if (Date.now() - stat.mtimeMs < intervalMs) return null
  }

  const name = `archive-${snapshotStamp(new Date())}.json`
  fs.copyFileSync(paths.dataFile, path.join(dir, name))
  pruneAutoSnapshots(dir)
  return name
}

function pruneAutoSnapshots(dir: string): void {
  // 文件名形如 archive-20261214-003012.json，slice(8,16) 即 YYYYMMDD
  const files = fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .sort()
  if (files.length <= AUTO_SNAPSHOT_KEEP) return

  const keep = new Set<string>(files.slice(-AUTO_SNAPSHOT_KEEP))

  const firstOfDay = new Map<string, string>()
  for (const name of files) {
    const day = name.slice(8, 16)
    if (!firstOfDay.has(day)) firstOfDay.set(day, name)
  }
  for (const day of [...firstOfDay.keys()].sort().slice(-AUTO_SNAPSHOT_DAILY)) {
    keep.add(firstOfDay.get(day)!)
  }

  for (const name of files) {
    if (!keep.has(name)) fs.rmSync(path.join(dir, name), { force: true })
  }
}

export function listAutoSnapshots(paths: VaultPaths): AutoSnapshotList {
  const dir = autoSnapshotDir(paths)
  if (!fs.existsSync(dir)) return { dir, entries: [] }
  const entries = fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .map((name) => {
      const stat = fs.statSync(path.join(dir, name))
      return { name, createdAt: stat.mtime.toISOString(), size: stat.size }
    })
    .sort((a, b) => b.name.localeCompare(a.name))
  return { dir, entries }
}

export function restoreAutoSnapshot(paths: VaultPaths, name: string): ArchiveData {
  const safeName = path.basename(name)
  const file = path.join(autoSnapshotDir(paths), safeName)
  if (!safeName.endsWith('.json') || !fs.existsSync(file)) {
    throw new Error('快照不存在或已被清理')
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  if (fs.existsSync(paths.dataFile)) {
    const safety = path.join(paths.backupsDir, `pre-restore-${stamp}`)
    fs.mkdirSync(safety, { recursive: true })
    fs.copyFileSync(paths.dataFile, path.join(safety, 'archive.json'))
  }

  const data = normalizeData(JSON.parse(fs.readFileSync(file, 'utf8')))
  saveData(paths, data)
  return data
}

export function normalizeData(input: unknown): ArchiveData {
  const raw = isObject(input) ? input : {}
  const files = normalizeList<FileRecord>(raw.files, normalizeFile).filter((item) => item.relPath)
  const fileIds = new Set(files.map((file) => file.id))

  const profile = normalizeProfile(raw.profile)
  if (profile.avatarFileId && !fileIds.has(profile.avatarFileId)) {
    profile.avatarFileId = ''
  }

  const awards = normalizeList<Award>(raw.awards, normalizeAward)
  const documents = normalizeList<DocumentItem>(raw.documents, normalizeDocument)
  for (const award of awards) {
    if (award.fileId && !fileIds.has(award.fileId)) award.fileId = ''
  }
  for (const document of documents) {
    if (document.fileId && !fileIds.has(document.fileId)) document.fileId = ''
  }

  const educations = normalizeList<Education>(raw.educations, normalizeEducation)
  const experiences = normalizeList<Experience>(raw.experiences, normalizeExperience)
  const skills = normalizeList<Skill>(raw.skills, normalizeSkill)
  const studentWorks = normalizeList<StudentWork>(raw.studentWorks, normalizeStudentWork)
  const englishTests = normalizeList<EnglishTest>(raw.englishTests, normalizeEnglishTest)
  const courses = normalizeList<CourseRecord>(raw.courses, normalizeCourse)

  for (const item of studentWorks) {
    if (item.fileId && !fileIds.has(item.fileId)) item.fileId = ''
  }
  for (const item of englishTests) {
    if (item.fileId && !fileIds.has(item.fileId)) item.fileId = ''
  }

  const modules = normalizeList<CustomModule>(raw.modules, normalizeModule)
  const moduleIds = new Set(modules.map((module) => module.id))
  const records = normalizeList<CustomRecord>(raw.records, normalizeRecord).filter((record) =>
    moduleIds.has(record.moduleId),
  )

  const rawFields = isObject(raw.fieldDefs) ? raw.fieldDefs : {}
  const fieldDefs = emptyFieldDefs()
  for (const key of BUILTIN_MODULE_KEYS) {
    fieldDefs[key] = normalizeFieldList(rawFields[key])
  }

  const fileFieldIds = (fields: FieldDef[]) =>
    fields.filter((field) => field.type === 'file').map((field) => field.id)
  const dropMissingFiles = (fields: FieldDef[], items: Array<{ extra: ExtraValues }>) => {
    const ids = fileFieldIds(fields)
    if (!ids.length) return
    for (const item of items) {
      for (const id of ids) {
        const value = item.extra[id]
        if (value && !fileIds.has(value)) delete item.extra[id]
      }
    }
  }

  dropMissingFiles(fieldDefs.educations, educations)
  dropMissingFiles(fieldDefs.experiences, experiences)
  dropMissingFiles(fieldDefs.skills, skills)
  dropMissingFiles(fieldDefs.awards, awards)
  dropMissingFiles(fieldDefs.documents, documents)
  dropMissingFiles(fieldDefs.studentWorks, studentWorks)
  dropMissingFiles(fieldDefs.englishTests, englishTests)
  dropMissingFiles(fieldDefs.files, files)
  for (const record of records) {
    const module = modules.find((item) => item.id === record.moduleId)
    if (module) dropMissingFiles(module.fields, [record])
  }

  const canonicalizeAll = (fields: FieldDef[], items: Array<{ extra: ExtraValues }>) => {
    for (const item of items) canonicalizeExtraDates(fields, item.extra)
  }
  canonicalizeAll(fieldDefs.educations, educations)
  canonicalizeAll(fieldDefs.experiences, experiences)
  canonicalizeAll(fieldDefs.skills, skills)
  canonicalizeAll(fieldDefs.awards, awards)
  canonicalizeAll(fieldDefs.documents, documents)
  canonicalizeAll(fieldDefs.studentWorks, studentWorks)
  canonicalizeAll(fieldDefs.englishTests, englishTests)
  canonicalizeAll(fieldDefs.files, files)
  for (const record of records) {
    const module = modules.find((item) => item.id === record.moduleId)
    if (module) canonicalizeAll(module.fields, [record])
  }

  return {
    version: DATA_VERSION,
    profile,
    educations,
    experiences,
    skills,
    awards,
    documents,
    studentWorks,
    englishTests,
    files,
    courses,
    schedule: normalizeScheduleData(raw.schedule),
    library: isObject(raw.library) ? normalizeLibrary(raw.library) : normalizeLibrary(DEFAULT_LIBRARY),
    fieldDefs,
    modules,
    records,
  }
}

export type AnyItem = Education | Experience | Skill | Award | DocumentItem | StudentWork | EnglishTest

export function normalizeItem(key: CollectionKey, input: unknown): AnyItem {
  switch (key) {
    case 'educations':
      return normalizeEducation(input)
    case 'experiences':
      return normalizeExperience(input)
    case 'skills':
      return normalizeSkill(input)
    case 'awards':
      return normalizeAward(input)
    case 'documents':
      return normalizeDocument(input)
    case 'studentWorks':
      return normalizeStudentWork(input)
    case 'englishTests':
      return normalizeEnglishTest(input)
  }
}

export function normalizeLibrary(input: unknown): Library {
  const raw = isObject(input) ? input : {}
  const list = (value: unknown, defaults: string[]): string[] => {
    if (!Array.isArray(value)) return defaults
    const items = uniqueStrings(value)
    return items.length ? items : defaults
  }
  return {
    fileCategories: list(raw.fileCategories, DEFAULT_LIBRARY.fileCategories),
    documentTypes: list(raw.documentTypes, DEFAULT_LIBRARY.documentTypes),
    skillCategories: list(raw.skillCategories, DEFAULT_LIBRARY.skillCategories),
    awardLevels: list(raw.awardLevels, DEFAULT_LIBRARY.awardLevels),
  }
}

export function normalizeFieldList(input: unknown): FieldDef[] {
  if (!Array.isArray(input)) return []
  const seen = new Set<string>()
  const fields: FieldDef[] = []
  for (const item of input) {
    const field = normalizeField(item)
    if (!field || seen.has(field.id)) continue
    seen.add(field.id)
    fields.push(field)
  }
  return fields
}

function normalizeField(input: unknown): FieldDef | null {
  if (!isObject(input)) return null
  const name = str(input.name)
  if (!name) return null
  const type = str(input.type) as FieldType
  return {
    id: str(input.id) || randomUUID(),
    name,
    type: FIELD_TYPE_VALUES.includes(type) ? type : 'text',
    required: input.required === true,
    showInList: input.showInList === true,
    showInTimeline: input.showInTimeline === true,
  }
}

export function normalizeModule(input: unknown): CustomModule {
  const raw = isObject(input) ? input : {}
  return {
    id: str(raw.id) || randomUUID(),
    name: str(raw.name) || '未命名模块',
    description: str(raw.description),
    fields: normalizeFieldList(raw.fields),
  }
}

export function normalizeCourse(input: unknown): CourseRecord {
  const raw = isObject(input) ? input : {}
  return {
    id: idOf(raw),
    term: str(raw.term) || '未知学期',
    name: str(raw.name),
    category: str(raw.category) || '未分类',
    property: str(raw.property) || '-',
    credit: toNumberOrNull(raw.credit),
    gpa: toNumberOrNull(raw.gpa),
    included: raw.included === true,
    source: str(raw.source),
    createdAt: str(raw.createdAt) || new Date().toISOString(),
  }
}

export function upsertCourse(data: ArchiveData, input: unknown): ArchiveData {
  const course = normalizeCourse(input)
  const index = data.courses.findIndex((item) => item.id === course.id)
  if (index >= 0) data.courses[index] = course
  else data.courses.push(course)
  return data
}

export function removeCourse(data: ArchiveData, id: string): ArchiveData {
  data.courses = data.courses.filter((course) => course.id !== id)
  return data
}

export function setCoursesIncluded(data: ArchiveData, ids: string[], included: boolean): ArchiveData {
  const targets = new Set(ids)
  for (const course of data.courses) {
    if (!targets.has(course.id)) continue
    course.included = included && course.credit !== null && course.gpa !== null
  }
  return data
}

export function clearCourses(data: ArchiveData): ArchiveData {
  data.courses = []
  return data
}

export function normalizeRecord(input: unknown): CustomRecord {  const raw = isObject(input) ? input : {}
  const now = new Date().toISOString()
  return {
    id: str(raw.id) || randomUUID(),
    moduleId: str(raw.moduleId),
    title: str(raw.title),
    date: normalizeDateInput(str(raw.date)),
    description: str(raw.description),
    extra: normalizeExtra(raw.extra),
    createdAt: str(raw.createdAt) || now,
    updatedAt: str(raw.updatedAt) || now,
  }
}

export function normalizeExtra(input: unknown): ExtraValues {
  if (!isObject(input)) return {}
  const result: ExtraValues = {}
  for (const [key, value] of Object.entries(input)) {
    if (!key) continue
    if (typeof value === 'string' && value.trim()) result[key] = value.trim()
    else if (typeof value === 'number') result[key] = String(value)
  }
  return result
}

export function canonicalizeExtraDates(fields: FieldDef[], extra: ExtraValues): void {
  for (const field of fields) {
    if (field.type !== 'date') continue
    const value = extra[field.id]
    if (value) extra[field.id] = normalizeDateInput(value)
  }
}

const EXPERIENCE_KINDS: ExperienceKind[] = ['work', 'internship', 'project']

function normalizeProfile(input: unknown): Profile {
  const raw = isObject(input) ? input : {}
  return {
    fullName: str(raw.fullName),
    englishName: str(raw.englishName),
    gender: str(raw.gender),
    birthDate: normalizeDateInput(str(raw.birthDate)),
    phone: str(raw.phone),
    email: str(raw.email),
    location: str(raw.location),
    hometown: str(raw.hometown),
    website: str(raw.website),
    bio: str(raw.bio),
    avatarFileId: str(raw.avatarFileId),
  }
}

function normalizeEducation(input: unknown): Education {
  const raw = isObject(input) ? input : {}
  return {
    id: idOf(raw),
    school: str(raw.school),
    major: str(raw.major),
    degree: str(raw.degree),
    startDate: normalizeDateInput(str(raw.startDate)),
    endDate: normalizeDateInput(str(raw.endDate)),
    description: str(raw.description),
    extra: normalizeExtra(raw.extra),
  }
}

function normalizeExperience(input: unknown): Experience {
  const raw = isObject(input) ? input : {}
  const kind = str(raw.kind) as ExperienceKind
  return {
    id: idOf(raw),
    kind: EXPERIENCE_KINDS.includes(kind) ? kind : 'work',
    org: str(raw.org),
    role: str(raw.role),
    startDate: normalizeDateInput(str(raw.startDate)),
    endDate: normalizeDateInput(str(raw.endDate)),
    description: str(raw.description),
    tech: str(raw.tech),
    link: str(raw.link),
    extra: normalizeExtra(raw.extra),
  }
}

function normalizeSkill(input: unknown): Skill {
  const raw = isObject(input) ? input : {}
  return {
    id: idOf(raw),
    name: str(raw.name),
    category: str(raw.category) || '其他',
    level: clampLevel(raw.level),
    note: str(raw.note),
    extra: normalizeExtra(raw.extra),
  }
}

function normalizeAward(input: unknown): Award {
  const raw = isObject(input) ? input : {}
  return {
    id: idOf(raw),
    title: str(raw.title),
    issuer: str(raw.issuer),
    date: normalizeDateInput(str(raw.date)),
    level: str(raw.level),
    description: str(raw.description),
    fileId: str(raw.fileId),
    extra: normalizeExtra(raw.extra),
  }
}

function normalizeDocument(input: unknown): DocumentItem {
  const raw = isObject(input) ? input : {}
  return {
    id: idOf(raw),
    title: str(raw.title),
    type: str(raw.type) || '其他证件',
    fileId: str(raw.fileId),
    number: str(raw.number),
    issueDate: normalizeDateInput(str(raw.issueDate)),
    expiryDate: normalizeDateInput(str(raw.expiryDate)),
    issuer: str(raw.issuer),
    note: str(raw.note),
    extra: normalizeExtra(raw.extra),
  }
}

function normalizeStudentWork(input: unknown): StudentWork {
  const raw = isObject(input) ? input : {}
  return {
    id: idOf(raw),
    org: str(raw.org),
    role: str(raw.role),
    startDate: normalizeDateInput(str(raw.startDate)),
    endDate: normalizeDateInput(str(raw.endDate)),
    description: str(raw.description),
    fileId: str(raw.fileId),
    extra: normalizeExtra(raw.extra),
  }
}

function normalizeEnglishTest(input: unknown): EnglishTest {
  const raw = isObject(input) ? input : {}
  const type = str(raw.type).toUpperCase().replace(/\s/g, '')
  const normalizedType = type === 'CET-6' || type === '六级' || type === 'CET6' ? 'CET-6' : 'CET-4'
  return {
    id: idOf(raw),
    type: normalizedType,
    score: toNumberOrNull(raw.score),
    listening: toNumberOrNull(raw.listening),
    reading: toNumberOrNull(raw.reading),
    writing: toNumberOrNull(raw.writing),
    examDate: normalizeDateInput(str(raw.examDate)),
    ticketNumber: str(raw.ticketNumber),
    fileId: str(raw.fileId),
    note: str(raw.note),
    extra: normalizeExtra(raw.extra),
  }
}

export function normalizeFile(input: unknown): FileRecord {  const raw = isObject(input) ? input : {}
  return {
    id: idOf(raw),
    originalName: str(raw.originalName),
    storedName: str(raw.storedName),
    relPath: str(raw.relPath).replace(/\\/g, '/'),
    mime: str(raw.mime) || 'application/octet-stream',
    ext: str(raw.ext),
    size: toSize(raw.size),
    sha256: str(raw.sha256),
    category: str(raw.category) || '其他',
    tags: tagList(raw.tags),
    note: str(raw.note),
    createdAt: str(raw.createdAt) || new Date().toISOString(),
    extra: normalizeExtra(raw.extra),
  }
}

export function tagList(input: unknown): string[] {
  return uniqueStrings(input)
}

function uniqueStrings(input: unknown): string[] {
  if (!Array.isArray(input)) return []
  const seen = new Set<string>()
  for (const value of input) {
    if (typeof value === 'string' && value.trim()) seen.add(value.trim())
  }
  return [...seen]
}

function normalizeList<T>(input: unknown, normalize: (item: unknown) => T): T[] {
  if (!Array.isArray(input)) return []
  const seen = new Set<string>()
  const result: T[] = []
  for (const item of input) {
    const normalized = normalize(item)
    const id = (normalized as { id?: string }).id
    if (!id || seen.has(id)) continue
    seen.add(id)
    result.push(normalized)
  }
  return result
}

function idOf(raw: Record<string, unknown>): string {
  return str(raw.id) || randomUUID()
}

function clampLevel(value: unknown): number {
  const num = Number(value)
  if (!Number.isFinite(num)) return 0
  return Math.max(0, Math.min(5, Math.round(num)))
}

function toSize(value: unknown): number {
  const num = Number(value)
  return Number.isFinite(num) && num > 0 ? num : 0
}

function toNumberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const num = Number(value)
  return Number.isFinite(num) ? num : null
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
