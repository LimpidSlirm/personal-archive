import fs from 'node:fs'
import path from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, Menu, session, shell } from 'electron'
import type {
  ArchiveData,
  CollectionKey,
  FileCategory,
  FileRecord,
  FileUpdateInput,
  Snapshot,
} from '../shared/types'
import { CHANNELS, type BackupEntry, type FileFilterOption, type ScheduleImportSummary, type Settings } from '../shared/ipc'
import {
  clearCourses,
  listAutoSnapshots,
  loadData,
  removeCourse,
  removeItem,
  removeModule,
  removeRecord,
  removeScheduleEntry,
  removeScheduleSemester,
  resolveVault,
  restoreAutoSnapshot,
  saveData,
  saveFieldDefs,
  saveLibrary,
  saveSchedulePeriods,
  setActiveScheduleSemester,
  setCoursesIncluded,
  setProfile,
  snapshotAuto,
  upsertItem,
  upsertModule,
  upsertRecord,
  upsertScheduleEntry,
  upsertScheduleSemester,
  type VaultPaths,
} from './core/store'
import {
  buildCoursesExport,
  mergeCourses,
  parseCourseFile,
  parseCoursesJson,
} from './core/courses'
import {
  buildScheduleExport,
  mergeScheduleEntries,
  mergeScheduleJson,
  parseScheduleCsvFile,
} from './core/schedule'
import {
  addFileToVault,
  applyFileUpdate,
  deleteFileFromVault,
  detachFileReferences,
  fileAbsolutePath,
  findFile,
  previewDataUrl,
} from './core/vault'
import {
  copyVaultTo,
  createFullBackup,
  exportArchiveJson,
  importArchiveJson,
  resetData,
  restoreFromBackup,
} from './core/backup'
import { wrapResult } from './core/result'
import { readSettings, writeVaultPath } from './settings'

let mainWindow: BrowserWindow | null = null
let vault: VaultPaths
let data: ArchiveData

function snapshot(): Snapshot {
  return { data, vaultPath: vault.root, appVersion: app.getVersion() }
}

function reloadVault(): void {
  // ARCHIVE_VAULT_PATH 仅用于开发与自动化测试，避免误碰真实资料库
  const override = process.env.ARCHIVE_VAULT_PATH
  const root = override && override.trim() ? path.resolve(override) : readSettings().vaultPath
  vault = resolveVault(root)
  data = loadData(vault)
}

function persist(): Snapshot {
  saveData(vault, data)
  const interval = Number(process.env.ARCHIVE_SNAPSHOT_INTERVAL_MS)
  snapshotAuto(vault, Number.isFinite(interval) && interval >= 0 ? interval : undefined)
  return snapshot()
}

function requireFile(id: string) {
  const record = findFile(data, id)
  if (!record) throw new Error('文件记录不存在，可能已被删除')
  return record
}

function registerIpc(): void {
  ipcMain.handle(CHANNELS.snapshot, () => wrapResult(() => snapshot()))

  ipcMain.handle(CHANNELS.settings, () =>
    wrapResult<Settings>(() => readSettings()),
  )

  ipcMain.handle(CHANNELS.listBackups, () =>
    wrapResult<BackupEntry[]>(() => {
      if (!fs.existsSync(vault.backupsDir)) return []
      return fs
        .readdirSync(vault.backupsDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => {
          const fullPath = path.join(vault.backupsDir, entry.name)
          return {
            name: entry.name,
            fullPath,
            createdAt: fs.statSync(fullPath).mtime.toISOString(),
          }
        })
        .sort((a, b) => b.name.localeCompare(a.name))
    }),
  )

  ipcMain.handle(CHANNELS.listAutoSnapshots, () =>
    wrapResult(() => listAutoSnapshots(vault)),
  )

  ipcMain.handle(CHANNELS.restoreAutoSnapshot, (_event, name: string) =>
    wrapResult<Snapshot>(() => {
      data = restoreAutoSnapshot(vault, name)
      return snapshot()
    }),
  )

  ipcMain.handle(CHANNELS.chooseVault, () =>
    wrapResult<string | null>(async () => {
      const result = await dialog.showOpenDialog({
        title: '选择资料库保存位置',
        properties: ['openDirectory', 'createDirectory'],
        defaultPath: vault.root,
      })
      return result.canceled || result.filePaths.length === 0 ? null : result.filePaths[0]
    }),
  )

  ipcMain.handle(CHANNELS.setVault, (_event, target: string, migrate: boolean) =>
    wrapResult<Snapshot>(() => {
      const nextRoot = path.resolve(String(target))
      if (nextRoot === path.resolve(vault.root)) return snapshot()
      if (migrate && fs.existsSync(path.join(nextRoot, 'archive.json'))) {
        throw new Error('目标文件夹里已经有资料库，请选择空文件夹，或取消勾选「一并复制」')
      }
      if (migrate) copyVaultTo(vault, nextRoot)
      writeVaultPath(nextRoot)
      reloadVault()
      return persist()
    }),
  )

  ipcMain.handle(CHANNELS.openVault, () => wrapResult(() => shell.openPath(vault.root)))

  ipcMain.handle(CHANNELS.saveProfile, (_event, profile) =>
    wrapResult<Snapshot>(() => {
      setProfile(data, profile)
      return persist()
    }),
  )

  ipcMain.handle(CHANNELS.saveItem, (_event, key: CollectionKey, item: unknown) =>
    wrapResult<Snapshot>(() => {
      upsertItem(data, key, item)
      return persist()
    }),
  )

  ipcMain.handle(CHANNELS.removeItem, (_event, key: CollectionKey, id: string) =>
    wrapResult<Snapshot>(() => {
      removeItem(data, key, id)
      return persist()
    }),
  )

  ipcMain.handle(CHANNELS.saveLibrary, (_event, library) =>
    wrapResult<Snapshot>(() => {
      saveLibrary(data, library)
      return persist()
    }),
  )

  ipcMain.handle(CHANNELS.saveFields, (_event, key, fields) =>
    wrapResult<Snapshot>(() => {
      saveFieldDefs(data, key, fields)
      return persist()
    }),
  )

  ipcMain.handle(CHANNELS.saveModule, (_event, module) =>
    wrapResult<Snapshot>(() => {
      upsertModule(data, module)
      return persist()
    }),
  )

  ipcMain.handle(CHANNELS.removeModule, (_event, id: string) =>
    wrapResult<Snapshot>(() => {
      removeModule(data, id)
      return persist()
    }),
  )

  ipcMain.handle(CHANNELS.saveRecord, (_event, record) =>
    wrapResult<Snapshot>(() => {
      upsertRecord(data, record)
      return persist()
    }),
  )

  ipcMain.handle(CHANNELS.removeRecord, (_event, id: string) =>
    wrapResult<Snapshot>(() => {
      removeRecord(data, id)
      return persist()
    }),
  )

  ipcMain.handle(CHANNELS.importCourses, () =>
    wrapResult(async () => {
      const result = await dialog.showOpenDialog({
        title: '选择成绩单 CSV（可多选）',
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: '成绩单 (CSV)', extensions: ['csv'] }],
      })
      if (result.canceled || result.filePaths.length === 0) {
        return { snapshot: snapshot(), summaries: [] }
      }

      const summaries = []
      for (const filePath of result.filePaths) {
        const parsed = parseCourseFile(filePath)
        const merged = mergeCourses(data.courses, parsed, path.basename(filePath))
        data.courses = merged.courses
        summaries.push(merged.summary)
      }
      return { snapshot: persist(), summaries }
    }),
  )

  ipcMain.handle(CHANNELS.exportCoursesJson, () =>
    wrapResult<string | null>(async () => {
      if (data.courses.length === 0) throw new Error('还没有成绩数据可以导出')
      const result = await dialog.showSaveDialog({
        title: '导出成绩数据',
        defaultPath: path.join(app.getPath('documents'), 'personal-archive-courses.json'),
        filters: [{ name: 'JSON', extensions: ['json'] }],
      })
      if (result.canceled || !result.filePath) return null
      fs.mkdirSync(path.dirname(result.filePath), { recursive: true })
      fs.writeFileSync(
        result.filePath,
        JSON.stringify(buildCoursesExport(data.courses), null, 2),
        'utf8',
      )
      return result.filePath
    }),
  )

  ipcMain.handle(CHANNELS.importCoursesJson, () =>
    wrapResult(async () => {
      const result = await dialog.showOpenDialog({
        title: '导入成绩数据（JSON）',
        properties: ['openFile'],
        filters: [{ name: 'JSON', extensions: ['json'] }],
      })
      if (result.canceled || result.filePaths.length === 0) {
        return { snapshot: snapshot(), imported: 0 }
      }
      const text = fs.readFileSync(result.filePaths[0], 'utf8')
      const courses = parseCoursesJson(text)
      const merged = mergeCourses(data.courses, courses, path.basename(result.filePaths[0]))
      data.courses = merged.courses
      const imported = merged.summary.added + merged.summary.updated
      return { snapshot: persist(), imported }
    }),
  )

  ipcMain.handle(CHANNELS.setCoursesIncluded, (_event, ids: string[], included: boolean) =>
    wrapResult<Snapshot>(() => {
      setCoursesIncluded(data, Array.isArray(ids) ? ids : [], included === true)
      return persist()
    }),
  )

  ipcMain.handle(CHANNELS.removeCourse, (_event, id: string) =>
    wrapResult<Snapshot>(() => {
      removeCourse(data, id)
      return persist()
    }),
  )

  ipcMain.handle(CHANNELS.clearCourses, () =>
    wrapResult<Snapshot>(() => {
      clearCourses(data)
      return persist()
    }),
  )

  ipcMain.handle(CHANNELS.saveScheduleSemester, (_event, semester) =>
    wrapResult<Snapshot>(() => {
      upsertScheduleSemester(data, semester)
      return persist()
    }),
  )

  ipcMain.handle(CHANNELS.removeScheduleSemester, (_event, id: string) =>
    wrapResult<Snapshot>(() => {
      removeScheduleSemester(data, id)
      return persist()
    }),
  )

  ipcMain.handle(CHANNELS.setActiveScheduleSemester, (_event, id: string) =>
    wrapResult<Snapshot>(() => {
      setActiveScheduleSemester(data, id)
      return persist()
    }),
  )

  ipcMain.handle(CHANNELS.saveScheduleEntry, (_event, entry) =>
    wrapResult<Snapshot>(() => {
      upsertScheduleEntry(data, entry)
      return persist()
    }),
  )

  ipcMain.handle(CHANNELS.removeScheduleEntry, (_event, id: string) =>
    wrapResult<Snapshot>(() => {
      removeScheduleEntry(data, id)
      return persist()
    }),
  )

  ipcMain.handle(CHANNELS.saveSchedulePeriods, (_event, periods) =>
    wrapResult<Snapshot>(() => {
      saveSchedulePeriods(data, periods)
      return persist()
    }),
  )

  ipcMain.handle(CHANNELS.importScheduleCsv, () =>
    wrapResult<{ snapshot: Snapshot; summary: ScheduleImportSummary | null }>(async () => {
      const semester =
        data.schedule.semesters.find((item) => item.id === data.schedule.activeSemesterId) ??
        data.schedule.semesters[0]
      if (!semester) throw new Error('请先创建学期，再导入课程表 CSV')
      const result = await dialog.showOpenDialog({
        title: '选择课程表 CSV',
        properties: ['openFile'],
        filters: [{ name: '课程表 (CSV)', extensions: ['csv'] }],
      })
      if (result.canceled || result.filePaths.length === 0) {
        return { snapshot: snapshot(), summary: null }
      }
      const file = result.filePaths[0]
      const parsed = parseScheduleCsvFile(file, semester)
      const merged = mergeScheduleEntries(data.schedule.entries, parsed.entries)
      data.schedule.entries = merged.entries
      return {
        snapshot: persist(),
        summary: {
          added: merged.summary.added,
          updated: merged.summary.updated,
          skipped: merged.summary.skipped + parsed.skipped,
          semestersAdded: 0,
          semestersUpdated: 0,
          file: path.basename(file),
        },
      }
    }),
  )

  ipcMain.handle(CHANNELS.importScheduleJson, () =>
    wrapResult<{ snapshot: Snapshot; summary: ScheduleImportSummary | null }>(async () => {
      const result = await dialog.showOpenDialog({
        title: '导入课程表数据（JSON）',
        properties: ['openFile'],
        filters: [{ name: 'JSON', extensions: ['json'] }],
      })
      if (result.canceled || result.filePaths.length === 0) {
        return { snapshot: snapshot(), summary: null }
      }
      const file = result.filePaths[0]
      const summary = mergeScheduleJson(data, fs.readFileSync(file, 'utf8'), path.basename(file))
      return { snapshot: persist(), summary }
    }),
  )

  ipcMain.handle(CHANNELS.exportScheduleJson, () =>
    wrapResult<string | null>(async () => {
      if (data.schedule.semesters.length === 0) throw new Error('还没有课程表数据可以导出')
      const result = await dialog.showSaveDialog({
        title: '导出课程表数据',
        defaultPath: path.join(app.getPath('documents'), 'personal-archive-schedule.json'),
        filters: [{ name: 'JSON', extensions: ['json'] }],
      })
      if (result.canceled || !result.filePath) return null
      fs.mkdirSync(path.dirname(result.filePath), { recursive: true })
      fs.writeFileSync(
        result.filePath,
        JSON.stringify(buildScheduleExport(data.schedule), null, 2),
        'utf8',
      )
      return result.filePath
    }),
  )

  ipcMain.handle(CHANNELS.pickFiles, () =>
    wrapResult<string[]>(async () => {
      const result = await dialog.showOpenDialog({
        title: '选择要加入资料库的文件',
        properties: ['openFile', 'multiSelections'],
      })
      return result.canceled ? [] : result.filePaths
    }),
  )

  ipcMain.handle(CHANNELS.addFiles, (_event, paths: string[], options: FileFilterOption) =>
    wrapResult<{ snapshot: Snapshot; files: FileRecord[] }>(async () => {
      const list = Array.isArray(paths) ? paths : []
      if (list.length === 0) return { snapshot: snapshot(), files: [] }
      const category = (options?.category ?? '其他') as FileCategory
      const added: FileRecord[] = []
      for (const sourcePath of list) {
        const record = await addFileToVault(vault, sourcePath, {
          category,
          tags: options?.tags,
          note: options?.note,
        })
        data.files.push(record)
        added.push(record)
      }
      return { snapshot: persist(), files: added }
    }),
  )

  ipcMain.handle(CHANNELS.updateFile, (_event, input: FileUpdateInput) =>
    wrapResult<Snapshot>(() => {
      applyFileUpdate(data, input)
      return persist()
    }),
  )

  ipcMain.handle(CHANNELS.removeFile, (_event, id: string) =>
    wrapResult<Snapshot>(() => {
      const record = requireFile(id)
      deleteFileFromVault(vault, record)
      data.files = data.files.filter((file) => file.id !== id)
      detachFileReferences(data, id)
      return persist()
    }),
  )

  ipcMain.handle(CHANNELS.openFile, (_event, id: string) =>
    wrapResult(() => shell.openPath(fileAbsolutePath(vault, requireFile(id)))),
  )

  ipcMain.handle(CHANNELS.revealFile, (_event, id: string) =>
    wrapResult(() => shell.showItemInFolder(fileAbsolutePath(vault, requireFile(id)))),
  )

  ipcMain.handle(CHANNELS.previewFile, (_event, id: string) =>
    wrapResult(() => previewDataUrl(vault, requireFile(id))),
  )

  ipcMain.handle(CHANNELS.backupTo, () =>
    wrapResult<string | null>(async () => {
      const result = await dialog.showOpenDialog({
        title: '选择备份保存到哪个文件夹',
        properties: ['openDirectory', 'createDirectory'],
        defaultPath: path.dirname(vault.root),
      })
      if (result.canceled || result.filePaths.length === 0) return null
      return createFullBackup(vault, result.filePaths[0])
    }),
  )

  ipcMain.handle(CHANNELS.restore, () =>
    wrapResult<Snapshot>(async () => {
      const result = await dialog.showOpenDialog({
        title: '选择备份文件夹（包含 archive.json）',
        properties: ['openDirectory'],
        defaultPath: vault.backupsDir,
      })
      if (result.canceled || result.filePaths.length === 0) return snapshot()
      restoreFromBackup(vault, result.filePaths[0])
      reloadVault()
      return snapshot()
    }),
  )

  ipcMain.handle(CHANNELS.exportJson, () =>
    wrapResult<string | null>(async () => {
      const result = await dialog.showSaveDialog({
        title: '导出资料库数据',
        defaultPath: path.join(app.getPath('documents'), 'personal-archive-data.json'),
        filters: [{ name: 'JSON', extensions: ['json'] }],
      })
      if (result.canceled || !result.filePath) return null
      exportArchiveJson(vault, result.filePath)
      return result.filePath
    }),
  )

  ipcMain.handle(CHANNELS.importJson, () =>
    wrapResult<Snapshot>(async () => {
      const result = await dialog.showOpenDialog({
        title: '导入资料库数据（JSON）',
        properties: ['openFile'],
        filters: [{ name: 'JSON', extensions: ['json'] }],
      })
      if (result.canceled || result.filePaths.length === 0) return snapshot()
      importArchiveJson(vault, result.filePaths[0])
      reloadVault()
      return snapshot()
    }),
  )

  ipcMain.handle(CHANNELS.reset, () =>
    wrapResult<Snapshot>(async () => {
      const answer = await dialog.showMessageBox(mainWindow!, {
        type: 'warning',
        buttons: ['取消', '清空数据'],
        defaultId: 0,
        cancelId: 0,
        title: '清空资料库数据',
        message: '确定清空所有个人资料条目吗？',
        detail: '档案文件仍保留在 files 文件夹中，但所有记录、成就与证件信息会被清空。此操作会先自动生成一次数据快照。',
      })
      if (answer.response !== 1) return snapshot()
      resetData(vault)
      reloadVault()
      return snapshot()
    }),
  )

  ipcMain.handle(CHANNELS.openExternal, (_event, url: string) =>
    wrapResult(async () => {
      const target = String(url)
      if (!/^https?:\/\//i.test(target)) throw new Error('只允许打开 http/https 链接')
      await shell.openExternal(target)
    }),
  )
}

function resolvePreload(): string {
  const candidates = ['preload.js', 'preload.cjs', 'preload.mjs']
  for (const name of candidates) {
    const candidate = path.join(__dirname, name)
    if (fs.existsSync(candidate)) return candidate
  }
  return path.join(__dirname, 'preload.js')
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 880,
    minWidth: 1024,
    minHeight: 680,
    title: '个人资料库',
    backgroundColor: '#f4f5f7',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: resolvePreload(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  })

  mainWindow.once('ready-to-show', () => mainWindow?.show())

  const devServerUrl = process.env.VITE_DEV_SERVER_URL
  if (devServerUrl) {
    void mainWindow.loadURL(devServerUrl)
    mainWindow.webContents.openDevTools({ mode: 'detach' })
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../dist/index.html'))
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

if (process.env.ARCHIVE_VAULT_PATH) {
  // 开发/测试隔离：独立 userData，避免与正在运行的真实实例抢单实例锁
  app.setPath('userData', path.join(app.getPath('temp'), 'personal-archive-dev'))
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  app.whenReady().then(() => {
    app.setAppUserModelId('dev.limpidslirm.personal-archive')
    if (!process.env.VITE_DEV_SERVER_URL) {
      const csp = [
        "default-src 'self'",
        "img-src 'self' data:",
        "style-src 'self' 'unsafe-inline'",
        "script-src 'self'",
        "font-src 'self' data:",
        "frame-src 'self' data:",
      ].join('; ')
      session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
        callback({
          responseHeaders: {
            ...details.responseHeaders,
            'Content-Security-Policy': [csp],
          },
        })
      })
    }
    reloadVault()
    registerIpc()
    Menu.setApplicationMenu(null)
    createWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
