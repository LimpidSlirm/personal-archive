export type FieldType = 'text' | 'textarea' | 'date' | 'number' | 'link' | 'file'

export interface FieldDef {
  id: string
  name: string
  type: FieldType
  required: boolean
  showInList: boolean
  showInTimeline: boolean
}

export type ExtraValues = Record<string, string>

export interface Library {
  fileCategories: string[]
  documentTypes: string[]
  skillCategories: string[]
  awardLevels: string[]
}

export type BuiltinModuleKey =
  | 'educations'
  | 'experiences'
  | 'skills'
  | 'awards'
  | 'documents'
  | 'studentWorks'
  | 'englishTests'
  | 'files'

export interface CustomModule {
  id: string
  name: string
  description: string
  fields: FieldDef[]
}

export interface CustomRecord {
  id: string
  moduleId: string
  title: string
  date: string
  description: string
  extra: ExtraValues
  createdAt: string
  updatedAt: string
}

export interface Profile {
  fullName: string
  englishName: string
  gender: string
  birthDate: string
  phone: string
  email: string
  location: string
  hometown: string
  website: string
  bio: string
  avatarFileId: string
}

export type ExperienceKind = 'work' | 'internship' | 'project'

export interface Education {
  id: string
  school: string
  major: string
  degree: string
  startDate: string
  endDate: string
  description: string
  extra: ExtraValues
}

export interface Experience {
  id: string
  kind: ExperienceKind
  org: string
  role: string
  startDate: string
  endDate: string
  description: string
  tech: string
  link: string
  extra: ExtraValues
}

export interface Skill {
  id: string
  name: string
  category: string
  level: number
  note: string
  extra: ExtraValues
}

export interface Award {
  id: string
  title: string
  issuer: string
  date: string
  level: string
  description: string
  fileId: string
  extra: ExtraValues
}

export interface StudentWork {
  id: string
  org: string
  role: string
  startDate: string
  endDate: string
  description: string
  fileId: string
  extra: ExtraValues
}

export type EnglishTestType = 'CET-4' | 'CET-6'

export interface EnglishTest {
  id: string
  type: EnglishTestType
  score: number | null
  listening: number | null
  reading: number | null
  writing: number | null
  examDate: string
  ticketNumber: string
  fileId: string
  note: string
  extra: ExtraValues
}

export type DocumentType = string

export interface DocumentItem {
  id: string
  title: string
  type: DocumentType
  fileId: string
  number: string
  issueDate: string
  expiryDate: string
  issuer: string
  note: string
  extra: ExtraValues
}

export type FileCategory = string

export interface CourseRecord {
  id: string
  term: string
  name: string
  category: string
  property: string
  credit: number | null
  gpa: number | null
  included: boolean
  source: string
  createdAt: string
}

export interface FileRecord {
  id: string
  originalName: string
  storedName: string
  relPath: string
  mime: string
  ext: string
  size: number
  sha256: string
  category: FileCategory
  tags: string[]
  note: string
  createdAt: string
  extra: ExtraValues
}

export interface ScheduleSemester {
  id: string
  name: string
  startDate: string
  totalWeeks: number
  createdAt: string
}

export type ScheduleWeekMode = 'all' | 'odd' | 'even' | 'custom'

export interface ScheduleEntry {
  id: string
  semesterId: string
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
  color: string
  note: string
  createdAt: string
}

export interface SchedulePeriod {
  period: number
  start: string
  end: string
}

export interface ScheduleData {
  semesters: ScheduleSemester[]
  entries: ScheduleEntry[]
  activeSemesterId: string
  periods: SchedulePeriod[]
}

export interface ArchiveData {
  version: number
  profile: Profile
  educations: Education[]
  experiences: Experience[]
  skills: Skill[]
  awards: Award[]
  documents: DocumentItem[]
  studentWorks: StudentWork[]
  englishTests: EnglishTest[]
  files: FileRecord[]
  courses: CourseRecord[]
  schedule: ScheduleData
  library: Library
  fieldDefs: Record<BuiltinModuleKey, FieldDef[]>
  modules: CustomModule[]
  records: CustomRecord[]
}

export type CollectionKey =
  | 'educations'
  | 'experiences'
  | 'skills'
  | 'awards'
  | 'documents'
  | 'studentWorks'
  | 'englishTests'

export interface Snapshot {
  data: ArchiveData
  vaultPath: string
  appVersion: string
}

export interface AddFilesInput {
  paths: string[]
  category: FileCategory
  tags?: string[]
  note?: string
}

export interface AddFilesResult {
  data: ArchiveData
  records: FileRecord[]
}

export interface FileUpdateInput {
  id: string
  category?: FileCategory
  tags?: string[]
  note?: string
  extra?: ExtraValues
}

export type SearchKind =
  | 'profile'
  | 'education'
  | 'experience'
  | 'skill'
  | 'award'
  | 'document'
  | 'studentWork'
  | 'englishTest'
  | 'file'
  | 'course'
  | 'schedule'
  | 'custom'

export interface SearchHit {
  kind: SearchKind
  id: string
  title: string
  subtitle: string
  body: string
  moduleId?: string
  semesterId?: string
}
