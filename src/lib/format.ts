import { partialDateEnd } from '../../shared/date'

export function formatBytes(bytes: number): string {
  if (!bytes) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value >= 10 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`
}

export function formatDate(value: string): string {
  if (!value) return ''
  return value.slice(0, 10)
}
export function formatDateTime(value: string): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function dateRange(start: string, end: string): string {
  if (!start && !end) return ''
  return `${formatDate(start) || '—'} ~ ${formatDate(end) || '至今'}`
}

export function daysUntil(value: string): number | null {
  const end = partialDateEnd(value)
  if (end === null) return null
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  return Math.round((end - today) / 86_400_000)
}

export function sortByDateDesc<T>(items: T[], pick: (item: T) => string): T[] {
  return [...items].sort((a, b) => (pick(b) || '').localeCompare(pick(a) || ''))
}

export function yearOf(value: string): string | null {
  const match = /^(\d{4})/.exec(value ?? '')
  return match ? match[1] : null
}

export const EXPERIENCE_LABEL: Record<string, string> = {
  work: '工作',
  internship: '实习',
  project: '项目',
}
