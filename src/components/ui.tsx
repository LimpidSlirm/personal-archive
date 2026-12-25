import { useEffect, type ReactNode } from 'react'
import { X } from 'lucide-react'

export function Modal({
  title,
  children,
  footer,
  onClose,
  size = 'normal',
  closeOnOverlay = true,
}: {
  title: ReactNode
  children: ReactNode
  footer?: ReactNode
  onClose: () => void
  size?: 'narrow' | 'normal' | 'wide'
  closeOnOverlay?: boolean
}) {
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])

  const className = size === 'narrow' ? 'modal narrow' : size === 'wide' ? 'modal wide' : 'modal'

  return (
    <div
      className="overlay"
      onMouseDown={(event) => closeOnOverlay && event.target === event.currentTarget && onClose()}
    >
      <div className={className} role="dialog" aria-modal="true">
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn close" onClick={onClose} title="关闭">
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-foot">{footer}</div> : null}
      </div>
    </div>
  )
}

export function Field({
  label,
  children,
  full,
  hint,
}: {
  label: string
  children: ReactNode
  full?: boolean
  hint?: string
}) {
  return (
    <div className={full ? 'field full' : 'field'}>
      <label>{label}</label>
      {children}
      {hint ? <span className="small muted">{hint}</span> : null}
    </div>
  )
}

export function TextInput({
  value,
  onChange,
  placeholder,
  type = 'text',
}: {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  type?: string
}) {
  return (
    <input
      type={type}
      value={value}
      placeholder={placeholder}
      onChange={(event) => onChange(event.target.value)}
    />
  )
}

export function TextArea({
  value,
  onChange,
  placeholder,
  rows = 3,
}: {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  rows?: number
}) {
  return (
    <textarea
      value={value}
      rows={rows}
      placeholder={placeholder}
      onChange={(event) => onChange(event.target.value)}
    />
  )
}

export function Select({
  value,
  onChange,
  options,
}: {
  value: string
  onChange: (value: string) => void
  options: Array<{ value: string; label: string }>
}) {
  return (
    <select value={value} onChange={(event) => onChange(event.target.value)}>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  )
}

export function LevelDots({ level }: { level: number }) {
  return (
    <span className="level-dots" title={`熟练度 ${level}/5`}>
      {[1, 2, 3, 4, 5].map((value) => (
        <i key={value} className={value <= level ? 'on' : undefined} />
      ))}
    </span>
  )
}

export function EmptyState({
  icon,
  title,
  hint,
  action,
}: {
  icon?: ReactNode
  title: string
  hint?: string
  action?: ReactNode
}) {
  return (
    <div className="empty">
      {icon}
      <strong>{title}</strong>
      {hint ? <p>{hint}</p> : null}
      {action ? <div style={{ marginTop: 8 }}>{action}</div> : null}
    </div>
  )
}

export function PageHead({
  title,
  description,
  actions,
}: {
  title: string
  description?: string
  actions?: ReactNode
}) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
      </div>
      {actions ? <div className="actions">{actions}</div> : null}
    </div>
  )
}

export function ConfirmDialog({
  title,
  message,
  confirmText = '删除',
  onConfirm,
  onClose,
}: {
  title: string
  message: string
  confirmText?: string
  onConfirm: () => void
  onClose: () => void
}) {
  return (
    <Modal
      title={title}
      size="narrow"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            取消
          </button>
          <button className="btn btn-danger" onClick={onConfirm}>
            {confirmText}
          </button>
        </>
      }
    >
      <p style={{ margin: 0 }}>{message}</p>
    </Modal>
  )
}

export function TagsEditor({
  tags,
  onChange,
}: {
  tags: string[]
  onChange: (tags: string[]) => void
}) {
  return (
    <div className="chips">
      {tags.map((tag) => (
        <span className="chip" key={tag}>
          {tag}
          <button type="button" onClick={() => onChange(tags.filter((item) => item !== tag))} title="移除">
            <X size={11} />
          </button>
        </span>
      ))}
      <input
        type="text"
        placeholder="添加标签后回车"
        style={{ width: 130, padding: '2px 8px', fontSize: 12 }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return
          event.preventDefault()
          const value = event.currentTarget.value.trim()
          if (value && !tags.includes(value)) onChange([...tags, value])
          event.currentTarget.value = ''
        }}
      />
    </div>
  )
}
