/**
 * Accepts 2023, 2023-09, 2023-09-15 (also 2023/9, 2023.9.5, 2023年9月) and
 * returns the canonical form: 2023 / 2023-09 / 2023-09-15.
 * Unparseable input is returned trimmed so the user can correct it.
 */
export function normalizeDateInput(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/年|月|日/g, '-')
    .replace(/[./]/g, '-')
    .replace(/\s+/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')

  const match = /^(\d{4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?$/.exec(cleaned)
  if (!match) return raw.trim()

  const year = match[1]
  if (!match[2]) return year

  const month = match[2].padStart(2, '0')
  if (!match[3]) return `${year}-${month}`

  return `${year}-${month}-${match[3].padStart(2, '0')}`
}

export function isDateDraftFor(rawDraft: string, canonicalValue: string): boolean {
  return normalizeDateInput(rawDraft) === canonicalValue
}

export function parsePartialDate(raw: string): { year: number; month?: number; day?: number } | null {
  const value = normalizeDateInput(raw)
  const match = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/.exec(value)
  if (!match) return null

  const year = Number(match[1])
  const month = match[2] ? Number(match[2]) : undefined
  const day = match[3] ? Number(match[3]) : undefined

  if (month !== undefined && (month < 1 || month > 12)) return null
  if (day !== undefined) {
    if (month === undefined) return null
    const daysInMonth = new Date(year, month, 0).getDate()
    if (day < 1 || day > daysInMonth) return null
  }
  return { year, month, day }
}

export function isValidPartialDate(raw: string): boolean {
  return parsePartialDate(raw) !== null
}

/**
 * End of the given period: day, last day of the month, or Dec 31.
 * Used for expiry reminders so 2027 means "valid through 2027".
 */
export function partialDateEnd(raw: string): number | null {
  const parsed = parsePartialDate(raw)
  if (!parsed) return null
  const { year, month, day } = parsed
  if (day !== undefined && month !== undefined) return new Date(year, month - 1, day).getTime()
  if (month !== undefined) return new Date(year, month, 0).getTime()
  return new Date(year, 11, 31).getTime()
}

export function validateDateValues(values: Array<{ label: string; value: string }>): string | null {
  for (const item of values) {
    if (item.value && !isValidPartialDate(item.value)) {
      return `「${item.label}」日期格式不正确，可填 2023、2023-09 或 2023-09-15`
    }
  }
  return null
}
