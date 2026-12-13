import type { ExtraValues, FieldDef, FileRecord } from '../../shared/types'
import { isValidPartialDate } from '../../shared/date'
import { useArchive } from '../lib/archive'
import { unwrap } from '../lib/api'
import { formatDate } from '../lib/format'
import { FileAttachment } from './FileAttachment'
import { DateInput } from './DateInput'
import { Field, TextArea, TextInput } from './ui'

interface ExtraProps {
  fields: FieldDef[]
  values: ExtraValues
  onChange: (values: ExtraValues) => void
  onPreview?: (file: FileRecord) => void
}

export function ExtraFields({ fields, values, onChange, onPreview }: ExtraProps) {
  const { fileMap } = useArchive()
  if (fields.length === 0) return null

  const set = (fieldId: string, value: string) => {
    const next = { ...values }
    if (value.trim()) next[fieldId] = value
    else delete next[fieldId]
    onChange(next)
  }

  const preview =
    onPreview ??
    ((file: FileRecord) => {
      unwrap(window.api.openFile(file.id)).catch(() => undefined)
    })

  return (
    <>
      {fields.map((field) => {
        const value = values[field.id] ?? ''
        const label = field.required ? `${field.name} *` : field.name
        if (field.type === 'file') {
          return (
            <FileAttachment
              key={field.id}
              value={value}
              onChange={(fileId) => set(field.id, fileId)}
              onPreview={preview}
              hint={fileMap.get(value)?.relPath ?? `自定义附件字段「${field.name}」`}
            />
          )
        }
        return (
          <Field key={field.id} label={label} full={field.type === 'textarea'}>
            {field.type === 'textarea' ? (
              <TextArea value={value} onChange={(next) => set(field.id, next)} rows={3} />
            ) : field.type === 'date' ? (
              <DateInput value={value} onChange={(next) => set(field.id, next)} />
            ) : (
              <TextInput
                type={field.type === 'number' ? 'number' : field.type === 'link' ? 'url' : 'text'}
                value={value}
                onChange={(next) => set(field.id, next)}
                placeholder={field.type === 'link' ? 'https://…' : undefined}
              />
            )}
          </Field>
        )
      })}
    </>
  )
}

export function validateExtra(fields: FieldDef[], values: ExtraValues): string | null {
  for (const field of fields) {
    const value = values[field.id]
    if (field.required && !value) {
      return `请填写「${field.name}」`
    }
    if (field.type === 'date' && value && !isValidPartialDate(value)) {
      return `「${field.name}」日期格式不正确，可填 2023、2023-09 或 2023-09-15`
    }
  }
  return null
}

export function extraText(field: FieldDef, value: string, fileMap: Map<string, FileRecord>): string {
  if (!value) return ''
  if (field.type === 'file') return fileMap.get(value)?.originalName ?? '附件缺失'
  if (field.type === 'date') return formatDate(value)
  return value
}

export function ExtraChips({
  fields,
  values,
  onPreview,
}: {
  fields: FieldDef[]
  values: ExtraValues
  onPreview?: (file: FileRecord) => void
}) {
  const { fileMap } = useArchive()
  const visible = fields.filter((field) => field.showInList && values[field.id])
  if (visible.length === 0) return null

  return (
    <div className="chips" style={{ marginTop: 6 }}>
      {visible.map((field) => {
        const value = values[field.id]
        if (field.type === 'file') {
          const record = fileMap.get(value)
          return (
            <button
              key={field.id}
              className="chip"
              style={{ cursor: 'pointer' }}
              onClick={() => {
                if (!record) return
                if (onPreview) onPreview(record)
                else unwrap(window.api.openFile(record.id)).catch(() => undefined)
              }}
            >
              {field.name}：{record?.originalName ?? '附件缺失'}
            </button>
          )
        }
        return (
          <span className="chip" key={field.id}>
            {field.name}：{extraText(field, value, fileMap)}
          </span>
        )
      })}
    </div>
  )
}

export function ExtraFilter({
  fields,
  items,
  value,
  onChange,
}: {
  fields: FieldDef[]
  items: ExtraValues[]
  value: string
  onChange: (value: string) => void
}) {
  const { fileMap } = useArchive()
  const options = new Map<string, string>()
  for (const field of fields) {
    for (const extra of items) {
      const raw = extra[field.id]
      if (!raw) continue
      const token = `${field.id}=${raw}`
      if (!options.has(token)) options.set(token, `${field.name}：${extraText(field, raw, fileMap)}`)
    }
  }
  if (options.size === 0) return null

  return (
    <select value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="all">全部自定义字段</option>
      {[...options.entries()].map(([token, label]) => (
        <option key={token} value={token}>
          {label}
        </option>
      ))}
    </select>
  )
}

export function matchExtra(extra: ExtraValues, token: string): boolean {
  if (token === 'all') return true
  const index = token.indexOf('=')
  if (index < 0) return true
  const fieldId = token.slice(0, index)
  const value = token.slice(index + 1)
  return extra[fieldId] === value
}
