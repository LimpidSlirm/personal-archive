import fs from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import type { Settings } from '../shared/ipc'

const DEFAULT_FOLDER_NAME = 'PersonalArchive'

interface StoredSettings {
  vaultPath?: string
}

export function settingsFile(): string {
  return path.join(app.getPath('userData'), 'settings.json')
}

export function defaultVaultPath(): string {
  return path.join(app.getPath('documents'), DEFAULT_FOLDER_NAME)
}

export function readSettings(): Settings {
  const vaultPath = readVaultPath()
  return {
    vaultPath,
    backupsDir: path.join(vaultPath, 'backups'),
  }
}

function readVaultPath(): string {
  try {
    const raw = JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) as StoredSettings
    if (typeof raw.vaultPath === 'string' && raw.vaultPath.trim()) {
      return path.resolve(raw.vaultPath)
    }
  } catch {
    // fall through to the default location
  }
  return defaultVaultPath()
}

export function writeVaultPath(vaultPath: string): void {
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true })
  fs.writeFileSync(settingsFile(), JSON.stringify({ vaultPath }, null, 2), 'utf8')
}
