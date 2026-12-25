import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { app, BrowserWindow, dialog, ipcMain, Menu, session, shell } from 'electron'
import type {
  ArchiveData,
  CollectionKey,
  FileCategory,
  FileRecord,
  FileUpdateInput,
  ScheduleEntry,
  Snapshot,
} from '../shared/types'
import { isValidPartialDate, normalizeDateInput } from '../shared/date'
import { normalizeScheduleEntry } from '../shared/schedule'
import {
  parseXmuDomBlocks,
  parseXmuPayloads,
  type XmuDomBlock,
  type XmuImportCommit,
  type XmuPayload,
  type XmuTimetablePreview,
} from '../shared/xmu'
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
let xmuWindow: BrowserWindow | null = null
const xmuCaptured: XmuPayload[] = []
let xmuPendingRequests = new Map<string, { url: string }>()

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

function xmuWindowOpen(): boolean {
  return Boolean(xmuWindow && !xmuWindow.isDestroyed())
}

const XMU_DOM_EXTRACT_SCRIPT = `(() => {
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

async function extractXmuTimetableFromDom(): Promise<XmuTimetablePreview | null> {
  if (!xmuWindowOpen()) return null
  const frameList = xmuWindow!.webContents.mainFrame.framesInSubtree
  const blocks: XmuDomBlock[] = []
  let term = ''
  for (const frame of frameList) {
    try {
      const result = (await frame.executeJavaScript(XMU_DOM_EXTRACT_SCRIPT, true)) as {
        term?: string
        blocks?: XmuDomBlock[]
      }
      if (result?.term && !term) term = result.term
      if (Array.isArray(result?.blocks)) blocks.push(...result.blocks)
    } catch {
      // 忽略无法访问的 frame，继续尝试其他 frame
    }
  }
  if (blocks.length === 0) return null
  return parseXmuDomBlocks(blocks, term || '厦大教务导入', xmuWindow!.webContents.getURL())
}

function openXmuWindow(): void {
  if (xmuWindowOpen()) {
    xmuWindow!.show()
    xmuWindow!.focus()
    return
  }

  xmuCaptured.length = 0
  xmuPendingRequests = new Map()
  const xmuSession = session.fromPartition('xmu-ehall')
  const child = new BrowserWindow({
    parent: mainWindow ?? undefined,
    width: 1120,
    height: 820,
    minWidth: 900,
    minHeight: 640,
    title: '厦门大学教务服务平台 - 请登录后进入「我的课表APP」',
    autoHideMenuBar: true,
    webPreferences: {
      session: xmuSession,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  xmuWindow = child
  child.webContents.setUserAgent(
    child.webContents
      .getUserAgent()
      .replace(/\sElectron\/[\d.]+/i, '')
      .replace(/\spersonal-archive\/[\d.]+/i, ''),
  )
  child.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void child.loadURL(url)
    return { action: 'deny' }
  })

  const dbg = child.webContents.debugger
  try {
    dbg.attach('1.3')
    dbg.on('message', (_event, method, rawParams) => {
      const params = rawParams as {
        requestId?: string
        type?: string
        response?: { url?: string; mimeType?: string }
      }
      if (method === 'Network.responseReceived') {
        const requestId = params.requestId
        const type = params.type
        if (!requestId || (type !== 'XHR' && type !== 'Fetch')) return
        const url = String(params.response?.url ?? '')
        if (!/^https?:\/\//i.test(url)) return
        xmuPendingRequests.set(requestId, { url })
        return
      }
      if (method === 'Network.loadingFailed') {
        if (params.requestId) xmuPendingRequests.delete(params.requestId)
        return
      }
      if (method !== 'Network.loadingFinished' || !params.requestId) return
      const pending = xmuPendingRequests.get(params.requestId)
      if (!pending) return
      xmuPendingRequests.delete(params.requestId)
      const requestId = params.requestId
      void dbg
        .sendCommand('Network.getResponseBody', { requestId })
        .then((result: { body: string; base64Encoded: boolean }) => {
          const body = result.base64Encoded
            ? Buffer.from(result.body, 'base64').toString('utf8')
            : result.body
          if (body.length > 2_000_000 || !/^\s*[[{]/.test(body)) return
          // 只保留可能包含课表字段的响应，避免在内存中长期保留无关的教务数据
          if (
            !/"(?:KCM|kcmc|SKXQ|xqj|KSJC|JSJC|ZCMC|zcd|SKZC|JASMC|jxdd|kbList|YPSJDD|courseName|weekday|semester)"\s*:/i.test(
              body,
            )
          ) {
            return
          }
          xmuCaptured.push({ url: pending.url, body })
          if (xmuCaptured.length > 40) xmuCaptured.shift()
        })
        .catch(() => undefined)
    })
    void dbg.sendCommand('Network.enable').catch(() => undefined)
  } catch {
    // 调试协议不可用时仍允许正常登录浏览，只是无法自动捕获课表响应
  }

  child.on('closed', () => {
    if (xmuWindow === child) xmuWindow = null
    xmuPendingRequests.clear()
  })
  void child.loadURL('https://jw.xmu.edu.cn/')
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

  ipcMain.handle(CHANNELS.xmuOpen, () =>
    wrapResult<void>(() => {
      openXmuWindow()
    }),
  )

  ipcMain.handle(CHANNELS.xmuClose, () =>
    wrapResult<void>(() => {
      if (xmuWindowOpen()) xmuWindow!.close()
      xmuWindow = null
      xmuPendingRequests.clear()
      xmuCaptured.length = 0
    }),
  )

  ipcMain.handle(CHANNELS.xmuStatus, () =>
    wrapResult(() => ({
      open: xmuWindowOpen(),
      url: xmuWindowOpen() ? xmuWindow!.webContents.getURL() : '',
    })),
  )

  ipcMain.handle(CHANNELS.xmuRead, () =>
    wrapResult<XmuTimetablePreview>(async () => {
      const capturedPreview = parseXmuPayloads(xmuCaptured)
      if (capturedPreview) return capturedPreview
      const domPreview = await extractXmuTimetableFromDom()
      if (domPreview) return domPreview
      if (!xmuWindowOpen() && xmuCaptured.length === 0) {
        throw new Error('请先打开厦大教务窗口并完成登录')
      }
      throw new Error('还没有读取到课表数据，请在教务窗口中进入「我的课表APP」，等待课表显示后再读取')
    }),
  )

  ipcMain.handle(CHANNELS.xmuCommit, (_event, input: XmuImportCommit) =>
    wrapResult<{
      snapshot: Snapshot
      summary: ScheduleImportSummary
      semesterId: string
      semesterName: string
    }>(() => {
      if (!input || typeof input !== 'object') throw new Error('导入参数无效')
      const name = String(input.semesterName ?? '').trim()
      if (!name) throw new Error('请填写学期名称')
      const startDate = normalizeDateInput(String(input.startDate ?? ''))
      if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !isValidPartialDate(startDate)) {
        throw new Error('请填写完整的开学日期（第 1 周周一）')
      }

      const existing = input.semesterId
        ? data.schedule.semesters.find((item) => item.id === input.semesterId)
        : undefined
      const targetId = existing?.id ?? randomUUID()
      upsertScheduleSemester(data, {
        id: targetId,
        name,
        startDate,
        totalWeeks: input.totalWeeks,
        createdAt: existing?.createdAt,
      })
      const semester = data.schedule.semesters.find((item) => item.id === targetId)
      if (!semester) throw new Error('无法创建学期')

      const drafts = Array.isArray(input.entries) ? input.entries : []
      const incoming: ScheduleEntry[] = []
      for (const draft of drafts) {
        const entry = normalizeScheduleEntry({ ...draft, semesterId: targetId }, semester)
        if (entry) incoming.push(entry)
      }
      if (incoming.length === 0) throw new Error('没有可导入的课程')

      if (input.replace === true) {
        data.schedule.entries = data.schedule.entries.filter((entry) => entry.semesterId !== targetId)
      }
      const merged = mergeScheduleEntries(data.schedule.entries, incoming)
      data.schedule.entries = merged.entries
      data.schedule.activeSemesterId = targetId

      return {
        snapshot: persist(),
        summary: {
          added: merged.summary.added,
          updated: merged.summary.updated,
          skipped: merged.summary.skipped,
          semestersAdded: existing ? 0 : 1,
          semestersUpdated: existing ? 1 : 0,
          file: '厦门大学教务服务平台',
        },
        semesterId: targetId,
        semesterName: name,
      }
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
    if (xmuWindowOpen()) xmuWindow!.close()
    xmuWindow = null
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
