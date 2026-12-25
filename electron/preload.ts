import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { CHANNELS, type ArchiveApi } from '../shared/ipc'

const api: ArchiveApi = {
  getSnapshot: () => ipcRenderer.invoke(CHANNELS.snapshot),
  getSettings: () => ipcRenderer.invoke(CHANNELS.settings),
  chooseVaultPath: () => ipcRenderer.invoke(CHANNELS.chooseVault),
  setVaultPath: (vaultPath, migrate) => ipcRenderer.invoke(CHANNELS.setVault, vaultPath, migrate),
  openVaultFolder: () => ipcRenderer.invoke(CHANNELS.openVault),
  listBackups: () => ipcRenderer.invoke(CHANNELS.listBackups),
  listAutoSnapshots: () => ipcRenderer.invoke(CHANNELS.listAutoSnapshots),
  restoreAutoSnapshot: (name) => ipcRenderer.invoke(CHANNELS.restoreAutoSnapshot, name),

  saveProfile: (profile) => ipcRenderer.invoke(CHANNELS.saveProfile, profile),
  saveItem: (key, item) => ipcRenderer.invoke(CHANNELS.saveItem, key, item),
  removeItem: (key, id) => ipcRenderer.invoke(CHANNELS.removeItem, key, id),

  saveLibrary: (library) => ipcRenderer.invoke(CHANNELS.saveLibrary, library),
  saveFields: (key, fields) => ipcRenderer.invoke(CHANNELS.saveFields, key, fields),
  saveModule: (module) => ipcRenderer.invoke(CHANNELS.saveModule, module),
  removeModule: (id) => ipcRenderer.invoke(CHANNELS.removeModule, id),
  saveRecord: (record) => ipcRenderer.invoke(CHANNELS.saveRecord, record),
  removeRecord: (id) => ipcRenderer.invoke(CHANNELS.removeRecord, id),

  importCourses: () => ipcRenderer.invoke(CHANNELS.importCourses),
  exportCoursesJson: () => ipcRenderer.invoke(CHANNELS.exportCoursesJson),
  importCoursesJson: () => ipcRenderer.invoke(CHANNELS.importCoursesJson),
  setCoursesIncluded: (ids, included) => ipcRenderer.invoke(CHANNELS.setCoursesIncluded, ids, included),
  removeCourse: (id) => ipcRenderer.invoke(CHANNELS.removeCourse, id),
  clearCourses: () => ipcRenderer.invoke(CHANNELS.clearCourses),

  saveScheduleSemester: (semester) => ipcRenderer.invoke(CHANNELS.saveScheduleSemester, semester),
  removeScheduleSemester: (id) => ipcRenderer.invoke(CHANNELS.removeScheduleSemester, id),
  setActiveScheduleSemester: (id) => ipcRenderer.invoke(CHANNELS.setActiveScheduleSemester, id),
  saveScheduleEntry: (entry) => ipcRenderer.invoke(CHANNELS.saveScheduleEntry, entry),
  removeScheduleEntry: (id) => ipcRenderer.invoke(CHANNELS.removeScheduleEntry, id),
  saveSchedulePeriods: (periods) => ipcRenderer.invoke(CHANNELS.saveSchedulePeriods, periods),
  importScheduleCsv: () => ipcRenderer.invoke(CHANNELS.importScheduleCsv),
  importScheduleJson: () => ipcRenderer.invoke(CHANNELS.importScheduleJson),
  exportScheduleJson: () => ipcRenderer.invoke(CHANNELS.exportScheduleJson),

  openXmuWindow: () => ipcRenderer.invoke(CHANNELS.xmuOpen),
  closeXmuWindow: () => ipcRenderer.invoke(CHANNELS.xmuClose),
  xmuWindowStatus: () => ipcRenderer.invoke(CHANNELS.xmuStatus),
  readXmuTimetable: () => ipcRenderer.invoke(CHANNELS.xmuRead),
  commitXmuTimetable: (input) => ipcRenderer.invoke(CHANNELS.xmuCommit, input),

  pickFiles: () => ipcRenderer.invoke(CHANNELS.pickFiles),
  addFiles: (paths, options) => ipcRenderer.invoke(CHANNELS.addFiles, paths, options),
  updateFile: (input) => ipcRenderer.invoke(CHANNELS.updateFile, input),
  removeFile: (id) => ipcRenderer.invoke(CHANNELS.removeFile, id),
  openFile: (id) => ipcRenderer.invoke(CHANNELS.openFile, id),
  revealFile: (id) => ipcRenderer.invoke(CHANNELS.revealFile, id),
  previewFile: (id) => ipcRenderer.invoke(CHANNELS.previewFile, id),
  getFilePath: (file: File) => webUtils.getPathForFile(file),

  backupTo: () => ipcRenderer.invoke(CHANNELS.backupTo),
  restoreFromBackup: () => ipcRenderer.invoke(CHANNELS.restore),
  exportJson: () => ipcRenderer.invoke(CHANNELS.exportJson),
  importJson: () => ipcRenderer.invoke(CHANNELS.importJson),
  reset: () => ipcRenderer.invoke(CHANNELS.reset),

  openExternal: (url) => ipcRenderer.invoke(CHANNELS.openExternal, url),
}

contextBridge.exposeInMainWorld('api', api)
