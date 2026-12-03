"use client"

import { useSyncExternalStore } from "react"

/** The look of the « + » that creates a plume, as in the app (Plus, Apparence, « Bouton + »). */
export type FabStyle = "neu" | "paper" | "discs"

const KEY = "muninn.fab"
const listeners = new Set<() => void>()

function read(): FabStyle {
  try {
    const v = localStorage.getItem(KEY)
    return v === "paper" || v === "discs" ? v : "neu"
  } catch {
    return "neu"
  }
}

/** This browser's choice (stored locally, like the phone's), default « Relief ». */
export function useFabStyle(): [FabStyle, (s: FabStyle) => void] {
  const style = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    read,
    () => "neu" as FabStyle
  )
  const set = (s: FabStyle) => {
    try {
      localStorage.setItem(KEY, s)
    } catch {
      // Not stored: the choice lasts this visit.
    }
    listeners.forEach((l) => l())
  }
  return [style, set]
}
