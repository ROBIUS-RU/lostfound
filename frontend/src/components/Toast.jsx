import React, { createContext, useContext, useState, useCallback, useRef } from 'react'
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react'

const ToastContext = createContext(null)

let idCounter = 0

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const timers = useRef({})

  const dismiss = useCallback((id) => {
    setToasts((t) => t.filter((x) => x.id !== id))
    if (timers.current[id]) {
      clearTimeout(timers.current[id])
      delete timers.current[id]
    }
  }, [])

  const toast = useCallback(
    (message, type = 'info', duration = 4000) => {
      const id = ++idCounter
      setToasts((t) => [...t, { id, message, type }])
      if (duration > 0) {
        timers.current[id] = setTimeout(() => dismiss(id), duration)
      }
      return id
    },
    [dismiss],
  )

  return (
    <ToastContext.Provider value={{ toast, dismiss }}>
      {children}
      <ToastContainer toasts={toasts} dismiss={dismiss} />
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used within ToastProvider')
  return ctx.toast
}

const TYPE_STYLES = {
  success: {
    icon: CheckCircle2,
    classes: 'bg-emerald-600 text-white',
    iconClasses: 'text-emerald-100',
  },
  error: {
    icon: AlertTriangle,
    classes: 'bg-rose-600 text-white',
    iconClasses: 'text-rose-100',
  },
  info: {
    icon: Info,
    classes: 'bg-slate-800 text-white',
    iconClasses: 'text-slate-200',
  },
}

function ToastContainer({ toasts, dismiss }) {
  return (
    <div
      className="fixed inset-x-0 top-3 z-50 flex flex-col items-center gap-2 px-3"
      role="status"
      aria-live="polite"
    >
      {toasts.map((t) => {
        const style = TYPE_STYLES[t.type] || TYPE_STYLES.info
        const Icon = style.icon
        return (
          <div
            key={t.id}
            className={`animate-toast-in flex w-full max-w-sm items-start gap-3 rounded-2xl px-4 py-3 shadow-lg ${style.classes}`}
          >
            <Icon size={20} className={`mt-0.5 shrink-0 ${style.iconClasses}`} />
            <p className="flex-1 text-sm leading-snug">{t.message}</p>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              className="shrink-0 rounded-full p-0.5 opacity-70 transition hover:opacity-100"
              aria-label="Закрыть"
            >
              <X size={16} />
            </button>
          </div>
        )
      })}
    </div>
  )
}