import { useEffect, useState } from 'react'
import { isDateDraftFor, isValidPartialDate, normalizeDateInput } from '../../shared/date'

export function DateInput({
  value,
  onChange,
  placeholder = '2023 / 2023-09 / 2023-09-15',
}: {
  value: string
  onChange: (value: string) => void
  placeholder?: string
}) {
  const [text, setText] = useState(value)
  const [touched, setTouched] = useState(false)

  useEffect(() => {
    setText((current) => (isDateDraftFor(current, value) ? current : value))
  }, [value])

  const invalid = text.trim() !== '' && !isValidPartialDate(text)

  const change = (raw: string) => {
    setText(raw)
    setTouched(true)
    onChange(normalizeDateInput(raw))
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <input
        type="text"
        inputMode="numeric"
        value={text}
        placeholder={placeholder}
        aria-invalid={invalid}
        style={invalid ? { borderColor: 'var(--danger)' } : undefined}
        onChange={(event) => change(event.target.value)}
        onBlur={() => {
          const normalized = normalizeDateInput(text)
          setText(normalized)
          if (normalized !== value) onChange(normalized)
        }}
      />
      {invalid && touched ? (
        <span className="small" style={{ color: 'var(--danger)' }}>
          可填 2023、2023-09 或 2023-09-15
        </span>
      ) : null}
    </div>
  )
}
