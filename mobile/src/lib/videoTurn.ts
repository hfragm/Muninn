import { useEffect, useSyncExternalStore } from "react"
import { AccessibilityInfo, AppState } from "react-native"

/*
  The home grid's silent video loop, as on the website (lib/video-autoplay.ts
  there) — one video at a time.

  The grid tells this module which video cards are seen (60 % of the card on
  screen, from FlashList's viewability), already in reading order: top to
  bottom, then left to right. Of those, exactly one has the turn: it alone
  creates a player (the others keep their poster and load nothing). When its
  video ends it hands the turn to the next card seen, the last back to the
  first; alone on screen, it starts over: a loop.

  A long video gives up the turn after TURN_CAP seconds when another card is
  waiting, so the queue keeps moving; alone, it plays to its end.

  A card that leaves the screen loses the turn and its player is released
  (memory: a phone cannot keep a decoder per card). Its next turn starts from
  the beginning, like a loop of a few seconds should.

  No turn at all with the system's « reduce motion »; the current video
  pauses while the app is in the background or the grid is covered by
  another screen, and resumes where it was.
*/

/** Share of a card that must be on screen for it to count as seen (FlashList's percent). */
export const SEEN_PERCENT = 60
/** Seconds after which a video gives up its turn when another one is waiting. */
export const TURN_CAP = 15
/** Points within which two cards' tops count as the same row. */
export const ROW = 48

export type TurnState = "idle" | "play" | "pause"

let seen: string[] = []
const broken = new Set<string>()
let current: string | null = null
let reduced = false
let background = AppState.currentState === "background"
let covered = false
const listeners = new Set<() => void>()
let started = false

function emit() {
  for (const l of listeners) l()
}

function queue() {
  return seen.filter((id) => !broken.has(id))
}

function settle() {
  const next = reduced ? null : current && queue().includes(current) ? current : (queue()[0] ?? null)
  if (next !== current) {
    current = next
    emit()
  }
}

function start() {
  if (started) return
  started = true
  AccessibilityInfo.isReduceMotionEnabled()
    .then((on) => {
      reduced = on
      settle()
    })
    .catch(() => {})
  AccessibilityInfo.addEventListener("reduceMotionChanged", (on) => {
    reduced = on
    settle()
  })
  AppState.addEventListener("change", (s) => {
    background = s !== "active"
    emit()
  })
}

/** The video cards seen now, in reading order. */
export function setSeenVideos(ids: string[]) {
  start()
  seen = ids
  settle()
}

/** The grid is covered by another screen (or uncovered). */
export function setGridCovered(value: boolean) {
  covered = value
  emit()
}

/**
 * The video of `id` reached its end (or its cap). Returns "again" when it is
 * the only card seen and should start over, "done" otherwise (the turn moved).
 */
export function finishTurn(id: string): "again" | "done" {
  if (id !== current) return "done"
  const q = queue()
  if (!q.some((k) => k !== id)) return "again"
  const at = q.indexOf(id)
  current = at === -1 ? q[0] : q[(at + 1) % q.length]
  emit()
  return "done"
}

/** Whether another card is waiting for the turn. */
export function hasCompany(id: string) {
  return queue().some((k) => k !== id)
}

/** The video of `id` cannot play: skip it from now on. */
export function dropTurn(id: string) {
  broken.add(id)
  settle()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Whether the card of `id` has the turn, and whether to play or hold. */
export function useVideoTurn(id: string, enabled: boolean): TurnState {
  useEffect(start, [])
  const state = useSyncExternalStore(subscribe, () => (current !== id ? "idle" : background || covered ? "pause" : "play"))
  return enabled ? state : "idle"
}
