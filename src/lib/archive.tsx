import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type {
  ArchiveData,
  BuiltinModuleKey,
  CollectionKey,
  CustomModule,
  CustomRecord,
  FieldDef,
  FileRecord,
  FileUpdateInput,
  Library,
  Profile,
  ScheduleEntry,
  SchedulePeriod,
  ScheduleSemester,
  Snapshot,
} from '../../shared/types'
import type { FileDuplicate, FileFilterOption, Res, ScheduleImportSummary } from '../../shared/ipc'
import type { XmuImportCommit, XmuTimetablePreview, XmuWindowStatus } from '../../shared/xmu'
import { unwrap } from './api'

interface ArchiveContextValue {
  data: ArchiveData
  vaultPath: string
  appVersion: string
  ready: boolean
  fileMap: Map<string, FileRecord>
  saveProfile(profile: Partial<Profile>): Promise<void>
  saveItem(key: CollectionKey, item: unknown): Promise<void>
  removeItem(key: CollectionKey, id: string): Promise<void>
  saveLibrary(library: Library): Promise<void>
  saveFields(key: BuiltinModuleKey, fields: FieldDef[]): Promise<void>
  saveModule(module: CustomModule): Promise<void>
  removeModule(id: string): Promise<void>
  saveRecord(record: CustomRecord): Promise<void>
  removeRecord(id: string): Promise<void>
  importCourses(): Promise<Array<{ added: number; updated: number; skipped: number; file: string }>>
  exportCoursesJson(): Promise<string | null>
  importCoursesJson(): Promise<number>
  setCoursesIncluded(ids: string[], included: boolean): Promise<void>
  removeCourse(id: string): Promise<void>
  clearCourses(): Promise<void>
  saveScheduleSemester(semester: ScheduleSemester): Promise<void>
  removeScheduleSemester(id: string): Promise<void>
  setActiveScheduleSemester(id: string): Promise<void>
  saveScheduleEntry(entry: ScheduleEntry): Promise<void>
  removeScheduleEntry(id: string): Promise<void>
  saveSchedulePeriods(periods: SchedulePeriod[]): Promise<void>
  importScheduleCsv(): Promise<ScheduleImportSummary | null>
  importScheduleJson(): Promise<ScheduleImportSummary | null>
  exportScheduleJson(): Promise<string | null>
  openXmuWindow(): Promise<void>
  closeXmuWindow(): Promise<void>
  xmuWindowStatus(): Promise<XmuWindowStatus>
  readXmuTimetable(): Promise<XmuTimetablePreview>
  commitXmuTimetable(
    input: XmuImportCommit,
  ): Promise<{ summary: ScheduleImportSummary; semesterId: string; semesterName: string }>
  addFiles(
    paths: string[],
    options: FileFilterOption,
  ): Promise<{ files: FileRecord[]; duplicates: FileDuplicate[] }>
  updateFile(input: FileUpdateInput): Promise<void>
  removeFile(id: string): Promise<void>
  applySnapshot(snapshot: Snapshot): void
  refresh(): Promise<void>
}

const ArchiveContext = createContext<ArchiveContextValue | null>(null)

export function ArchiveProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      setSnapshot(await unwrap(window.api.getSnapshot()))
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const apply = useCallback(async (task: () => Promise<Res<Snapshot>>) => {
    const next = await unwrap(task())
    setSnapshot(next)
  }, [])

  const value = useMemo<ArchiveContextValue | null>(() => {
    if (!snapshot) return null
    return {
      data: snapshot.data,
      vaultPath: snapshot.vaultPath,
      appVersion: snapshot.appVersion,
      ready: true,
      fileMap: new Map(snapshot.data.files.map((file) => [file.id, file])),
      saveProfile: (profile) => apply(() => window.api.saveProfile(profile)),
      saveItem: (key, item) => apply(() => window.api.saveItem(key, item)),
      removeItem: (key, id) => apply(() => window.api.removeItem(key, id)),
      saveLibrary: (library) => apply(() => window.api.saveLibrary(library)),
      saveFields: (key, fields) => apply(() => window.api.saveFields(key, fields)),
      saveModule: (module) => apply(() => window.api.saveModule(module)),
      removeModule: (id) => apply(() => window.api.removeModule(id)),
      saveRecord: (record) => apply(() => window.api.saveRecord(record)),
      removeRecord: (id) => apply(() => window.api.removeRecord(id)),
      importCourses: async () => {
        const result = await unwrap(window.api.importCourses())
        setSnapshot(result.snapshot)
        return result.summaries
      },
      exportCoursesJson: () => unwrap(window.api.exportCoursesJson()),
      importCoursesJson: async () => {
        const result = await unwrap(window.api.importCoursesJson())
        setSnapshot(result.snapshot)
        return result.imported
      },
      setCoursesIncluded: (ids, included) => apply(() => window.api.setCoursesIncluded(ids, included)),
      removeCourse: (id) => apply(() => window.api.removeCourse(id)),
      clearCourses: () => apply(() => window.api.clearCourses()),
      saveScheduleSemester: (semester) => apply(() => window.api.saveScheduleSemester(semester)),
      removeScheduleSemester: (id) => apply(() => window.api.removeScheduleSemester(id)),
      setActiveScheduleSemester: (id) => apply(() => window.api.setActiveScheduleSemester(id)),
      saveScheduleEntry: (entry) => apply(() => window.api.saveScheduleEntry(entry)),
      removeScheduleEntry: (id) => apply(() => window.api.removeScheduleEntry(id)),
      saveSchedulePeriods: (periods) => apply(() => window.api.saveSchedulePeriods(periods)),
      importScheduleCsv: async () => {
        const result = await unwrap(window.api.importScheduleCsv())
        setSnapshot(result.snapshot)
        return result.summary
      },
      importScheduleJson: async () => {
        const result = await unwrap(window.api.importScheduleJson())
        setSnapshot(result.snapshot)
        return result.summary
      },
      exportScheduleJson: () => unwrap(window.api.exportScheduleJson()),
      openXmuWindow: () => unwrap(window.api.openXmuWindow()),
      closeXmuWindow: () => unwrap(window.api.closeXmuWindow()),
      xmuWindowStatus: () => unwrap(window.api.xmuWindowStatus()),
      readXmuTimetable: () => unwrap(window.api.readXmuTimetable()),
      commitXmuTimetable: async (input) => {
        const result = await unwrap(window.api.commitXmuTimetable(input))
        setSnapshot(result.snapshot)
        return {
          summary: result.summary,
          semesterId: result.semesterId,
          semesterName: result.semesterName,
        }
      },
      addFiles: async (paths, options) => {
        const result = await unwrap(window.api.addFiles(paths, options))
        setSnapshot(result.snapshot)
        return { files: result.files, duplicates: result.duplicates }
      },
      updateFile: (input) => apply(() => window.api.updateFile(input)),
      removeFile: (id) => apply(() => window.api.removeFile(id)),
      applySnapshot: (next) => setSnapshot(next),
      refresh,
    }
  }, [snapshot, apply, refresh])

  if (!value) {
    return (
      <div className="loading-screen">
        <strong>{error ? '资料库载入失败' : '正在载入资料库…'}</strong>
        <span className="small">{error ?? '首次启动会在文档目录创建 PersonalArchive 文件夹'}</span>
      </div>
    )
  }

  return <ArchiveContext.Provider value={value}>{children}</ArchiveContext.Provider>
}

export function useArchive(): ArchiveContextValue {
  const context = useContext(ArchiveContext)
  if (!context) throw new Error('useArchive 必须在 ArchiveProvider 内使用')
  return context
}
