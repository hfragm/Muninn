"use client"

interface EmptyStateProps {
  title?: string
  description?: string
}

export function EmptyState({
  title = "Aucune plume pour l'instant",
  description = "Ajoute ta première plume pour commencer.",
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <svg width="56" height="56" viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg" className="mb-4 opacity-40">
        <ellipse cx="40" cy="60" rx="18" ry="6" fill="#1A1A1A" opacity="0.1"/>
        <path d="M40 8C28 8 20 18 22 30C24 42 32 46 28 52C24 58 12 58 12 58H68C68 58 56 58 52 52C48 46 56 42 58 30C60 18 52 8 40 8Z" fill="#1A1A1A" opacity="0.15"/>
        <circle cx="32" cy="28" r="3" fill="#1A1A1A" opacity="0.3"/>
        <circle cx="48" cy="28" r="3" fill="#1A1A1A" opacity="0.3"/>
        <path d="M34 38C34 38 37 42 40 42C43 42 46 38 46 38" stroke="#1A1A1A" strokeWidth="2" strokeLinecap="round" opacity="0.3"/>
      </svg>
      <h3 className="text-lg font-semibold text-muninn-ink opacity-60">{title}</h3>
      <p className="mt-1 text-sm text-muninn-ink opacity-40">{description}</p>
    </div>
  )
}
