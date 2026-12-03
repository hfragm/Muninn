"use client"

import { useEffect, useId, useState, useSyncExternalStore } from "react"

/*
  The home grid's silent video loop, as on Pinterest — one video at a time.

  Every video card on screen registers its photo area here. A card counts as
  seen once 60 % of it is in the viewport. Of the cards seen, exactly one has
  the turn: it alone mounts a <video> (the others keep their poster and load
  nothing). When its video ends it hands the turn to the next card seen, in
  reading order (top to bottom, then left to right), and the last hands back
  to the first. Alone on screen, it simply starts over: a loop.

  A long video gives up the turn after TURN_CAP seconds when another card is
  waiting, so the queue keeps moving; alone, it plays to its end.

  A card that leaves the screen loses the turn and its <video> is unmounted,
  which stops the download and frees the decoder. Its next turn starts from
  the beginning: a loop of a few seconds reads better from its start, and
  keeping a position would mean keeping the element alive off screen.

  No turn at all under prefers-reduced-motion; the current one pauses while
  the tab is hidden and resumes where it was.
*/

/** How much of a card must be on screen for it to count as seen. */
export const SEEN = 0.6
/** Seconds after which a video gives up its turn when another one is waiting. */
export const TURN_CAP = 15
/** Pixels within which two cards' tops count as the same row. */
const ROW = 48

export type TurnState = "idle" | "play" | "pause"

interface Slot {
  el: HTMLElement
  seen: boolean
  /** Its video failed to load: never given the turn again. */
  broken: boolean
}

const slots = new Map<string, Slot>()
const byElement = new Map<Element, string>()
const listeners = new Set<() => void>()
let current: string | null = null
let hidden = false
let reduced = false
let observer: IntersectionObserver | null = null
let started = false

function emit() {
  for (const l of listeners) l()
}

function setCurrent(key: string | null) {
  if (key === current) return
  current = key
  emit()
}

/** The cards seen, in reading order: top to bottom, then left to right. */
function queue(): string[] {
  const seen: { key: string; top: number; left: number }[] = []
  for (const [key, slot] of slots) {
    if (!slot.seen || slot.broken) continue
    const r = slot.el.getBoundingClientRect()
    seen.push({ key, top: Math.round(r.top), left: Math.round(r.left) })
  }
  // Masonry cards side by side rarely share a top to the pixel: tops within
  // ROW of the row's first card count as one row, read left to right.
  seen.sort((a, b) => a.top - b.top)
  const rows: (typeof seen)[] = []
  for (const s of seen) {
    const row = rows[rows.length - 1]
    if (row && s.top - row[0].top < ROW) row.push(s)
    else rows.push([s])
  }
  return rows.flatMap((row) => row.sort((a, b) => a.left - b.left)).map((s) => s.key)
}

/** Keeps the turn where it is if it can, else gives it to the first card seen. */
function settle() {
  if (reduced) return setCurrent(null)
  const slot = current ? slots.get(current) : undefined
  if (slot && slot.seen && !slot.broken) return
  setCurrent(queue()[0] ?? null)
}

function start() {
  if (started || typeof window === "undefined") return
  started = true
  hidden = document.hidden
  document.addEventListener("visibilitychange", () => {
    hidden = document.hidden
    emit()
  })
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)")
  reduced = motion.matches
  motion.addEventListener("change", () => {
    reduced = motion.matches
    settle()
  })
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const key = byElement.get(entry.target)
        const slot = key ? slots.get(key) : undefined
        if (slot) slot.seen = entry.isIntersecting && entry.intersectionRatio >= SEEN - 0.001
      }
      settle()
    },
    { threshold: [0, SEEN] }
  )
}

function register(key: string, el: HTMLElement) {
  start()
  slots.set(key, { el, seen: false, broken: false })
  byElement.set(el, key)
  observer?.observe(el)
  return () => {
    observer?.unobserve(el)
    byElement.delete(el)
    slots.delete(key)
    settle()
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/**
 * The video of `key` reached its end (or its cap). Returns "again" when it is
 * the only card seen and should start over, "done" otherwise (the turn moved).
 */
export function finishTurn(key: string): "again" | "done" {
  if (key !== current) return "done"
  const q = queue()
  const others = q.filter((k) => k !== key)
  if (others.length === 0) return "again"
  const at = q.indexOf(key)
  setCurrent(at === -1 ? q[0] : q[(at + 1) % q.length])
  return "done"
}

/** Whether another card is waiting for the turn. */
export function hasCompany(key: string) {
  return queue().some((k) => k !== key)
}

/** The video of `key` cannot play: skip it from now on. */
export function dropTurn(key: string) {
  const slot = slots.get(key)
  if (slot) slot.broken = true
  if (key === current) {
    current = null
    settle()
    emit()
  }
}

/**
 * Registers a card's photo area while `enabled`. `ref` goes on that area;
 * `state` says whether this card has the turn (and whether to play or hold).
 */
export function useVideoTurn(enabled: boolean) {
  const key = useId()
  const [el, setEl] = useState<HTMLElement | null>(null)
  useEffect(() => {
    if (!enabled || !el) return
    return register(key, el)
  }, [enabled, el, key])
  const state = useSyncExternalStore<TurnState>(
    subscribe,
    () => (current !== key ? "idle" : hidden ? "pause" : "play"),
    () => "idle"
  )
  return { key, ref: setEl, state: enabled ? state : ("idle" as TurnState) }
}
