import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { CheckCircle2, XCircle } from 'lucide-react'

interface Toast {
  id: number
  text: string
  kind: 'ok' | 'error'
}

interface ToastContextValue {
  notify(text: string): void
  fail(error: unknown): void
}

const ToastContext = createContext<ToastContextValue | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])

  const push = useCallback((text: string, kind: 'ok' | 'error') => {
    const id = Date.now() + Math.random()
    setToasts((current) => [...current.slice(-2), { id, text, kind }])
    window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id))
    }, kind === 'error' ? 5200 : 2400)
  }, [])

  const value = useMemo<ToastContextValue>(
    () => ({
      notify: (text) => push(text, 'ok'),
      fail: (error) => push(error instanceof Error ? error.message : String(error), 'error'),
    }),
    [push],
  )

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-wrap">
        {toasts.map((toast) => (
          <div key={toast.id} className={toast.kind === 'error' ? 'toast error' : 'toast'}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
              {toast.kind === 'error' ? <XCircle size={14} /> : <CheckCircle2 size={14} />}
              {toast.text}
            </span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext)
  if (!context) throw new Error('useToast 必须在 ToastProvider 内使用')
  return context
}
