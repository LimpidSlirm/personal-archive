import fs from 'node:fs'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import type { ArchiveData, ExtraValues, FileCategory, FileRecord, FileUpdateInput } from '../../shared/types'
import { normalizeFile, tagList, type VaultPaths } from './store'

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.zip': 'application/zip',
  '.rar': 'application/vnd.rar',
  '.7z': 'application/x-7z-compressed',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg',
}

export function mimeFromExt(ext: string): string {
  return MIME_BY_EXT[ext.toLowerCase()] ?? 'application/octet-stream'
}

export function sha256File(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    const stream = fs.createReadStream(filePath)
    stream.on('error', reject)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('end', () => resolve(hash.digest('hex')))
  })
}

export interface AddFileOptions {
  category: FileCategory
  tags?: string[]
  note?: string
}

function stampFor(now: Date): { folder: string; prefix: string } {
  const pad = (value: number) => String(value).padStart(2, '0')
  return {
    folder: `${now.getFullYear()}/${pad(now.getMonth() + 1)}`,
    prefix: `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`,
  }
}

export async function addFileToVault(
  paths: VaultPaths,
  sourcePath: string,
  options: AddFileOptions,
): Promise<FileRecord> {
  const stat = fs.statSync(sourcePath)
  if (!stat.isFile()) {
    throw new Error(`不是文件：${sourcePath}`)
  }

  const originalName = path.basename(sourcePath)
  const ext = path.extname(originalName).toLowerCase()
  const now = new Date()
  const { folder, prefix } = stampFor(now)
  const storedName = `${prefix}-${randomUUID().slice(0, 8)}${ext}`
  const relPath = `files/${folder}/${storedName}`
  const target = path.join(paths.root, relPath)

  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.copyFileSync(sourcePath, target)

  return {
    id: randomUUID(),
    originalName,
    storedName,
    relPath,
    mime: mimeFromExt(ext),
    ext,
    size: stat.size,
    sha256: await sha256File(target),
    category: options.category,
    tags: tagList(options.tags),
    note: options.note?.trim() ?? '',
    createdAt: now.toISOString(),
    extra: {},
  }
}

export function fileAbsolutePath(paths: VaultPaths, record: FileRecord): string {
  const absolute = path.resolve(paths.root, record.relPath)
  const filesRoot = path.resolve(paths.filesDir)
  if (!absolute.startsWith(filesRoot + path.sep)) {
    throw new Error('文件路径不在资料库内')
  }
  return absolute
}

export function deleteFileFromVault(paths: VaultPaths, record: FileRecord): void {
  try {
    fs.rmSync(fileAbsolutePath(paths, record), { force: true })
  } catch {
    // metadata is still removed even when the blob is already gone
  }
}

export function applyFileUpdate(data: ArchiveData, input: FileUpdateInput): ArchiveData {
  const index = data.files.findIndex((file) => file.id === input.id)
  if (index < 0) return data
  const current = data.files[index]
  data.files[index] = normalizeFile({
    ...current,
    category: input.category ?? current.category,
    tags: input.tags ?? current.tags,
    note: input.note ?? current.note,
    extra: input.extra ?? current.extra,
  })
  return data
}

export function detachFileReferences(data: ArchiveData, fileId: string): ArchiveData {
  if (data.profile.avatarFileId === fileId) {
    data.profile.avatarFileId = ''
  }
  const clearExtra = (extra: ExtraValues) => {
    for (const [key, value] of Object.entries(extra)) {
      if (value === fileId) delete extra[key]
    }
  }
  const items: Array<{ extra: ExtraValues }> = [
    ...data.educations,
    ...data.experiences,
    ...data.skills,
    ...data.awards,
    ...data.documents,
    ...data.studentWorks,
    ...data.englishTests,
    ...data.files,
    ...data.records,
  ]
  for (const item of items) clearExtra(item.extra)

  for (const award of data.awards) {
    if (award.fileId === fileId) award.fileId = ''
  }
  for (const document of data.documents) {
    if (document.fileId === fileId) document.fileId = ''
  }
  for (const item of data.studentWorks) {
    if (item.fileId === fileId) item.fileId = ''
  }
  for (const item of data.englishTests) {
    if (item.fileId === fileId) item.fileId = ''
  }
  return data
}

export function findFile(data: ArchiveData, id: string): FileRecord | undefined {
  return data.files.find((file) => file.id === id)
}

export function previewDataUrl(paths: VaultPaths, record: FileRecord, maxBytes = 40 * 1024 * 1024): string {
  if (record.size > maxBytes) {
    throw new Error('文件过大，无法内嵌预览，请用系统程序打开')
  }
  const buffer = fs.readFileSync(fileAbsolutePath(paths, record))
  return `data:${record.mime};base64,${buffer.toString('base64')}`
}
