import fs from 'node:fs'
import path from 'node:path'
import { emptyData, loadData, normalizeData, saveData, type VaultPaths } from './store'

function stamp(): string {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  return [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
    '-',
    pad(now.getHours()),
    pad(now.getMinutes()),
    pad(now.getSeconds()),
  ].join('')
}

export function createFullBackup(paths: VaultPaths, destinationParent: string): string {
  const target = path.join(destinationParent, `personal-archive-backup-${stamp()}`)
  const skipBackups = path.resolve(paths.backupsDir)

  fs.cpSync(paths.root, target, {
    recursive: true,
    force: true,
    filter: (source) => {
      const resolved = path.resolve(source)
      if (resolved === skipBackups || resolved.startsWith(skipBackups + path.sep)) return false
      if (source.endsWith('.tmp') || source.endsWith('.bak')) return false
      return true
    },
  })
  return target
}

export function isValidArchiveFolder(folder: string): boolean {
  const dataFile = path.join(folder, 'archive.json')
  if (!fs.existsSync(dataFile)) return false
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(dataFile, 'utf8'))
    return typeof parsed === 'object' && parsed !== null
  } catch {
    return false
  }
}

export function restoreFromBackup(paths: VaultPaths, sourceFolder: string): void {
  if (!isValidArchiveFolder(sourceFolder)) {
    throw new Error('所选文件夹不是有效的资料库备份（缺少 archive.json）')
  }
  if (path.resolve(sourceFolder) === path.resolve(paths.root)) {
    throw new Error('不能从资料库自身恢复，请选择备份文件夹')
  }

  const safetyDir = path.join(paths.backupsDir, `pre-restore-${stamp()}`)
  fs.mkdirSync(safetyDir, { recursive: true })
  if (fs.existsSync(paths.dataFile)) {
    fs.copyFileSync(paths.dataFile, path.join(safetyDir, 'archive.json'))
  }

  const sourceFiles = path.join(sourceFolder, 'files')
  if (fs.existsSync(sourceFiles)) {
    fs.cpSync(sourceFiles, paths.filesDir, { recursive: true, force: true })
  }
  saveData(paths, normalizeData(JSON.parse(fs.readFileSync(path.join(sourceFolder, 'archive.json'), 'utf8'))))
}

export function exportArchiveJson(paths: VaultPaths, destinationFile: string): void {
  const data = loadData(paths)
  fs.mkdirSync(path.dirname(destinationFile), { recursive: true })
  fs.writeFileSync(destinationFile, JSON.stringify(data, null, 2), 'utf8')
}

export function importArchiveJson(paths: VaultPaths, sourceFile: string): void {
  const raw: unknown = JSON.parse(fs.readFileSync(sourceFile, 'utf8'))
  if (typeof raw !== 'object' || raw === null) {
    throw new Error('导入文件不是有效的 JSON 资料库')
  }

  const safetyDir = path.join(paths.backupsDir, `pre-import-${stamp()}`)
  fs.mkdirSync(safetyDir, { recursive: true })
  if (fs.existsSync(paths.dataFile)) {
    fs.copyFileSync(paths.dataFile, path.join(safetyDir, 'archive.json'))
  }
  saveData(paths, normalizeData(raw))
}

export function resetData(paths: VaultPaths): void {
  saveData(paths, emptyData())
}

export function copyVaultTo(source: VaultPaths, destinationRoot: string): void {
  const skipBackups = path.resolve(source.backupsDir)
  fs.mkdirSync(destinationRoot, { recursive: true })
  fs.cpSync(source.root, destinationRoot, {
    recursive: true,
    force: true,
    filter: (item) => {
      const resolved = path.resolve(item)
      if (resolved === skipBackups || resolved.startsWith(skipBackups + path.sep)) return false
      if (item.endsWith('.tmp') || item.endsWith('.bak')) return false
      return true
    },
  })
}
