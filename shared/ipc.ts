import type {
  ArchiveData,
  BuiltinModuleKey,
  CollectionKey,
  CustomModule,
  CustomRecord,
  FieldDef,
  FileCategory,
  FileRecord,
  FileUpdateInput,
  Library,
  Profile,
  ScheduleEntry,
  SchedulePeriod,
  ScheduleSemester,
  Snapshot,
} from './types'
import type { XmuImportCommit, XmuTimetablePreview, XmuWindowStatus } from './xmu'

export type Ok<T> = { ok: true; data: T }
export type Fail = { ok: false; error: string }
export type Res<T> = Ok<T> | Fail

export interface Settings {
  vaultPath: string
  backupsDir: string
}

export interface BackupEntry {
  name: string
  fullPath: string
  createdAt: string
}

export interface FileFilterOption {
  category: FileCategory
  tags?: string[]
  note?: string
}

export interface FileDuplicate {
  sourceName: string
  existingId: string
  existingName: string
}

export interface ScheduleImportSummary {
  added: number
  updated: number
  skipped: number
  semestersAdded: number
  semestersUpdated: number
  file: string
}

export interface ArchiveApi {
  getSnapshot(): Promise<Res<Snapshot>>
  getSettings(): Promise<Res<Settings>>
  chooseVaultPath(): Promise<Res<string | null>>
  setVaultPath(vaultPath: string, migrate: boolean): Promise<Res<Snapshot>>
  openVaultFolder(): Promise<Res<void>>
  listBackups(): Promise<Res<BackupEntry[]>>
  listAutoSnapshots(): Promise<Res<{ dir: string; entries: Array<{ name: string; createdAt: string; size: number }> }>>
  restoreAutoSnapshot(name: string): Promise<Res<Snapshot>>

  saveProfile(profile: Partial<Profile>): Promise<Res<Snapshot>>
  saveItem(key: CollectionKey, item: unknown): Promise<Res<Snapshot>>
  removeItem(key: CollectionKey, id: string): Promise<Res<Snapshot>>

  saveLibrary(library: Library): Promise<Res<Snapshot>>
  saveFields(key: BuiltinModuleKey, fields: FieldDef[]): Promise<Res<Snapshot>>
  saveModule(module: CustomModule): Promise<Res<Snapshot>>
  removeModule(id: string): Promise<Res<Snapshot>>
  saveRecord(record: CustomRecord): Promise<Res<Snapshot>>
  removeRecord(id: string): Promise<Res<Snapshot>>

  importCourses(): Promise<Res<{ snapshot: Snapshot; summaries: Array<{ added: number; updated: number; skipped: number; file: string }> }>>
  exportCoursesJson(): Promise<Res<string | null>>
  importCoursesJson(): Promise<Res<{ snapshot: Snapshot; imported: number }>>
  setCoursesIncluded(ids: string[], included: boolean): Promise<Res<Snapshot>>
  removeCourse(id: string): Promise<Res<Snapshot>>
  clearCourses(): Promise<Res<Snapshot>>

  saveScheduleSemester(semester: ScheduleSemester): Promise<Res<Snapshot>>
  removeScheduleSemester(id: string): Promise<Res<Snapshot>>
  setActiveScheduleSemester(id: string): Promise<Res<Snapshot>>
  saveScheduleEntry(entry: ScheduleEntry): Promise<Res<Snapshot>>
  removeScheduleEntry(id: string): Promise<Res<Snapshot>>
  saveSchedulePeriods(periods: SchedulePeriod[]): Promise<Res<Snapshot>>
  importScheduleCsv(): Promise<Res<{ snapshot: Snapshot; summary: ScheduleImportSummary | null }>>
  importScheduleJson(): Promise<Res<{ snapshot: Snapshot; summary: ScheduleImportSummary | null }>>
  exportScheduleJson(): Promise<Res<string | null>>

  openXmuWindow(): Promise<Res<void>>
  closeXmuWindow(): Promise<Res<void>>
  xmuWindowStatus(): Promise<Res<XmuWindowStatus>>
  readXmuTimetable(): Promise<Res<XmuTimetablePreview>>
  commitXmuTimetable(
    input: XmuImportCommit,
  ): Promise<Res<{ snapshot: Snapshot; summary: ScheduleImportSummary; semesterId: string; semesterName: string }>>

  pickFiles(): Promise<Res<string[]>>
  addFiles(
    paths: string[],
    options: FileFilterOption,
  ): Promise<Res<{ snapshot: Snapshot; files: FileRecord[]; duplicates: FileDuplicate[] }>>
  updateFile(input: FileUpdateInput): Promise<Res<Snapshot>>
  removeFile(id: string): Promise<Res<Snapshot>>
  openFile(id: string): Promise<Res<void>>
  revealFile(id: string): Promise<Res<void>>
  previewFile(id: string): Promise<Res<string>>
  getFilePath(file: File): string

  backupTo(): Promise<Res<string | null>>
  restoreFromBackup(): Promise<Res<Snapshot>>
  exportJson(): Promise<Res<string | null>>
  importJson(): Promise<Res<Snapshot>>
  reset(): Promise<Res<Snapshot>>

  openExternal(url: string): Promise<Res<void>>
}

export const CHANNELS = {
  snapshot: 'app:snapshot',
  settings: 'settings:get',
  chooseVault: 'settings:choose-vault',
  setVault: 'settings:set-vault',
  openVault: 'settings:open-vault',
  listBackups: 'settings:list-backups',
  listAutoSnapshots: 'snapshots:list',
  restoreAutoSnapshot: 'snapshots:restore',
  saveProfile: 'profile:save',
  saveItem: 'item:save',
  removeItem: 'item:remove',
  saveLibrary: 'library:save',
  saveFields: 'fields:save',
  saveModule: 'module:save',
  removeModule: 'module:remove',
  saveRecord: 'record:save',
  removeRecord: 'record:remove',
  importCourses: 'courses:import',
  exportCoursesJson: 'courses:export-json',
  importCoursesJson: 'courses:import-json',
  setCoursesIncluded: 'courses:set-included',
  removeCourse: 'course:remove',
  clearCourses: 'courses:clear',
  saveScheduleSemester: 'schedule:save-semester',
  removeScheduleSemester: 'schedule:remove-semester',
  setActiveScheduleSemester: 'schedule:set-active-semester',
  saveScheduleEntry: 'schedule:save-entry',
  removeScheduleEntry: 'schedule:remove-entry',
  saveSchedulePeriods: 'schedule:save-periods',
  importScheduleCsv: 'schedule:import-csv',
  importScheduleJson: 'schedule:import-json',
  exportScheduleJson: 'schedule:export-json',
  xmuOpen: 'xmu:open',
  xmuClose: 'xmu:close',
  xmuStatus: 'xmu:status',
  xmuRead: 'xmu:read',
  xmuCommit: 'xmu:commit',
  pickFiles: 'file:pick',
  addFiles: 'file:add',
  updateFile: 'file:update',
  removeFile: 'file:remove',
  openFile: 'file:open',
  revealFile: 'file:reveal',
  previewFile: 'file:preview',
  backupTo: 'backup:full',
  restore: 'backup:restore',
  exportJson: 'backup:export-json',
  importJson: 'backup:import-json',
  reset: 'data:reset',
  openExternal: 'app:open-external',
} as const

export type { ArchiveData, CollectionKey, FileCategory, FileUpdateInput, Profile, Snapshot }