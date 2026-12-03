import * as BackgroundTask from "expo-background-task"
import * as Notifications from "expo-notifications"
import { AndroidImportance } from "expo-notifications"
import * as TaskManager from "expo-task-manager"
import { Platform } from "react-native"
import { readStoredSession } from "./session"
import { getJSON, setJSON } from "./storage"

/**
 * The Élagage reminder: a background check, scheduled by Android, that posts a
 * notification when the pruning queue has grown past a threshold.
 *
 * At most one notification a week, and it only gives a count — never a title,
 * which could be NSFW and would show on the lock screen.
 */

export const REVIEW_TASK = "muninn-review-reminder"
const CHANNEL = "elagage"
const STATE_KEY = "muninn.reminder"
const PREFS_KEY = "muninn.prefs"
const WEEK = 7 * 24 * 60 * 60 * 1000

export interface ReminderPrefs {
  enabled: boolean
  /** Notify once at least this many bookmarks wait in Élagage. */
  threshold: 10 | 25 | 50
}

export const DEFAULT_REMINDER: ReminderPrefs = { enabled: false, threshold: 25 }

/** Shared by the background task and the "test" path: check and maybe notify. */
export async function checkReviewQueue(): Promise<"notified" | "below" | "recent" | "off" | "signed-out"> {
  const prefs = await getJSON<{ reminder?: ReminderPrefs }>(PREFS_KEY, {})
  const reminder = { ...DEFAULT_REMINDER, ...prefs.reminder }
  if (!reminder.enabled) return "off"

  const { server, token } = await readStoredSession()
  if (!server || !token) return "signed-out"

  const res = await fetch(`${server}/api/bookmarks/review?limit=1&nsfw=0&lens=none`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
  })
  if (!res.ok) throw new Error(`review ${res.status}`)
  const { totalStale = 0 } = (await res.json()) as { totalStale?: number }
  if (totalStale < reminder.threshold) return "below"

  const state = await getJSON<{ lastNotifiedAt: number }>(STATE_KEY, { lastNotifiedAt: 0 })
  if (Date.now() - state.lastNotifiedAt < WEEK) return "recent"

  await Notifications.scheduleNotificationAsync({
    content: {
      title: "Élagage",
      body: `${totalStale} plumes attendent d'être triées.`,
      data: { url: "/review" },
    },
    trigger: Platform.OS === "android" ? { channelId: CHANNEL } : null,
  })
  await setJSON(STATE_KEY, { lastNotifiedAt: Date.now() })
  return "notified"
}

// A reminder that lands while the app is open still shows.
if (Platform.OS !== "web") {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  })
}

// Must be defined at startup, in the global scope: Android runs the task with
// the app closed, loading only the JS bundle's entry.
if (Platform.OS !== "web") {
  TaskManager.defineTask(REVIEW_TASK, async () => {
    try {
      await checkReviewQueue()
      return BackgroundTask.BackgroundTaskResult.Success
    } catch {
      return BackgroundTask.BackgroundTaskResult.Failed
    }
  })
}

/**
 * Turn the reminder on: ask for notification permission, create the channel and
 * schedule the check (Android decides when, at least twelve hours apart).
 * Returns false if permission was refused.
 */
export async function enableReviewReminder(): Promise<boolean> {
  if (Platform.OS === "web") return false
  const perm = await Notifications.requestPermissionsAsync()
  if (!perm.granted) return false
  await Notifications.setNotificationChannelAsync(CHANNEL, {
    name: "Rappel d'Élagage",
    importance: AndroidImportance.DEFAULT,
  })
  if (!(await TaskManager.isTaskRegisteredAsync(REVIEW_TASK))) {
    await BackgroundTask.registerTaskAsync(REVIEW_TASK, { minimumInterval: 12 * 60 })
  }
  return true
}

export async function disableReviewReminder(): Promise<void> {
  if (Platform.OS === "web") return
  if (await TaskManager.isTaskRegisteredAsync(REVIEW_TASK)) await BackgroundTask.unregisterTaskAsync(REVIEW_TASK)
}
