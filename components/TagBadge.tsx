"use client"

import { cn, colorToClass } from "@/lib/utils"

interface TagBadgeProps {
  name: string
  color: string
  onClick?: () => void
  onRemove?: () => void
  className?: string
}

export function TagBadge({ name, color, onClick, onRemove, className }: TagBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium",
        colorToClass(color),
        onClick && "cursor-pointer hover:opacity-80",
        className
      )}
      onClick={onClick}
    >
      {name}
      {onRemove && (
        <button
          onClick={(e) => { e.stopPropagation(); onRemove() }}
          className="ml-0.5 opacity-60 hover:opacity-100"
          type="button"
        >
          ×
        </button>
      )}
    </span>
  )
}
