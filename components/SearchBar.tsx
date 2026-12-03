"use client"

import { Search, X } from "lucide-react"
import { useEffect, useRef, useState } from "react"

interface SearchBarProps {
  value: string
  onChange: (v: string) => void
  placeholder?: string
}

export function SearchBar({ value, onChange, placeholder = "Rechercher" }: SearchBarProps) {
  const [local, setLocal] = useState(value)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => onChange(local), 300)
    return () => clearTimeout(timer.current)
  }, [local, onChange])

  return (
    <div className="relative flex items-center">
      <Search className="absolute left-4 h-4 w-4 text-muninn-sub" />
      <input
        type="text"
        value={local}
        onChange={(e) => setLocal(e.target.value)}
        placeholder={placeholder}
        className="inset h-11 w-full rounded-full pl-10 pr-9 text-sm text-muninn-ink placeholder:text-muninn-sub/70 focus:outline-none focus:ring-2 focus:ring-muninn-teal/40"
      />
      {local && (
        <button
          onClick={() => { setLocal(""); onChange("") }}
          className="absolute right-3 text-muninn-ink/40 hover:text-muninn-ink"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  )
}
