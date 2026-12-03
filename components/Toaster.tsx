"use client"

import { AnimatePresence, motion } from "framer-motion"
import { CheckCircle, Info, X, XCircle } from "lucide-react"
import { createContext, useCallback, useContext, useMemo, useState } from "react"

type ToastType = "success" | "error" | "info"
interface Toast { id: string; message: string; type: ToastType }

interface ToastContextValue {
  success: (message: string) => void
  error: (message: string) => void
  info: (message: string) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

const ICONS = {
  success: <CheckCircle className="h-4 w-4 flex-shrink-0 text-muninn-green" />,
  error: <XCircle className="h-4 w-4 flex-shrink-0 text-muninn-coral" />,
  info: <Info className="h-4 w-4 flex-shrink-0 text-muninn-teal" />,
}

const ACCENTS = {
  success: "border-l-muninn-green",
  error: "border-l-muninn-coral",
  info: "border-l-muninn-teal",
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])

  const add = useCallback((message: string, type: ToastType) => {
    const id = Math.random().toString(36).slice(2)
    setToasts((prev) => [...prev, { id, message, type }])
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4000)
  }, [])

  const remove = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  // Must be memoised. Without this the context value is a fresh object on every
  // render, so any consumer with `useCallback(..., [toast])` gets a new callback
  // each time — and an effect depending on that callback re-fires. A component
  // that toasts on fetch failure would then loop: error → toast → provider
  // re-render → new ctx → new callback → effect → fetch → error.
  const ctx = useMemo<ToastContextValue>(
    () => ({
      success: (m) => add(m, "success"),
      error: (m) => add(m, "error"),
      info: (m) => add(m, "info"),
    }),
    [add]
  )

  return (
    <ToastContext.Provider value={ctx}>
      {children}
      <div className="fixed bottom-24 right-4 z-[200] flex flex-col gap-2 sm:bottom-6 sm:right-6" aria-live="polite">
        <AnimatePresence initial={false}>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, x: 48, scale: 0.95 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 48, scale: 0.95 }}
              transition={{ type: "spring", damping: 28, stiffness: 320 }}
              className={`flex w-72 items-start gap-3 rounded-xl border border-l-4 border-muninn-muted bg-muninn-surface px-4 py-3 shadow-lg ${ACCENTS[t.type]}`}
            >
              {ICONS[t.type]}
              <p className="flex-1 text-sm text-muninn-ink">{t.message}</p>
              <button
                onClick={() => remove(t.id)}
                className="mt-0.5 flex-shrink-0 rounded p-0.5 text-muninn-ink/30 hover:text-muninn-ink/60"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error("useToast must be used inside ToastProvider")
  return ctx
}
