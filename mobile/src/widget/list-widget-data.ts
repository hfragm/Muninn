import { Platform } from "react-native"
import { requestPinWidget, requestWidgetUpdate } from "react-native-android-widget"
import { readStoredSession } from "@/lib/session"
import { getJSON, setJSON } from "@/lib/storage"
import { ListWidget, type ListWidgetData, type WidgetList } from "./ListWidget"

export const LIST_WIDGET = "List"

/**
 * Which list each widget shows, by widget id. Android's pin request carries
 * no data, so the app writes the chosen list to `pending` just before asking,
 * and the widget claims it when it is first drawn. A widget added from the
 * launcher's picker instead shows the first list.
 */
const KEY = "muninn.listWidgets"
type Store = {
  byWidget: Record<string, string>
  pending: { listId: string; at: number } | null
}
const EMPTY: Store = { byWidget: {}, pending: null }
const PENDING_TTL = 5 * 60 * 1000

async function listIdFor(widgetId: number): Promise<string | null> {
  const store = await getJSON<Store>(KEY, EMPTY)
  const known = store.byWidget[widgetId]
  if (known) return known
  if (store.pending && Date.now() - store.pending.at < PENDING_TTL) {
    await setJSON(KEY, {
      byWidget: { ...store.byWidget, [widgetId]: store.pending.listId },
      pending: null,
    })
    return store.pending.listId
  }
  return null
}

async function claim(widgetId: number, listId: string) {
  const store = await getJSON<Store>(KEY, EMPTY)
  await setJSON(KEY, {
    ...store,
    byWidget: { ...store.byWidget, [widgetId]: listId },
  })
}

export async function forgetListWidget(widgetId: number) {
  const store = await getJSON<Store>(KEY, EMPTY)
  if (!(widgetId in store.byWidget)) return
  const byWidget = { ...store.byWidget }
  delete byWidget[widgetId]
  await setJSON(KEY, { ...store, byWidget })
}

function domain(url?: string | null) {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, "") : ""
  } catch {
    return ""
  }
}

/**
 * Fetch what a widget shows. Runs in the background, outside the app: reads
 * the session from storage and calls the API itself. Always nsfw=0 and
 * lens=none, like the Souvenir widget: a home screen is seen by anyone nearby.
 */
export async function loadListWidget(widgetId: number): Promise<ListWidgetData> {
  const { server, token } = await readStoredSession()
  if (!server || !token)
    return {
      list: null,
      entries: [],
      message: "Connecte-toi dans Muninn pour voir ta liste ici.",
    }
  const get = async <T>(path: string): Promise<T> => {
    const res = await fetch(`${server}${path}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    })
    if (res.status === 401) throw new Error("Session expirée : reconnecte-toi dans Muninn.")
    if (!res.ok) throw new Error("Serveur injoignable pour l'instant.")
    return (await res.json()) as T
  }
  try {
    const lists = await get<WidgetList[]>("/api/lists?nsfw=0&lens=none")
    const wanted = await listIdFor(widgetId)
    const list = lists.find((l) => l.id === wanted) ?? (wanted ? null : (lists[0] ?? null))
    if (!list)
      return {
        list: null,
        entries: [],
        message: wanted ? "Cette liste a été supprimée." : "Aucune liste pour l'instant.",
      }
    // A widget from the launcher's picker settles on the first list, so it never
    // claims a later pin request meant for another widget.
    if (!wanted) await claim(widgetId, list.id)
    const items = await get<
      {
        id: string
        title: string
        url?: string | null
        type?: string
        done: boolean
      }[]
    >(`/api/lists/${list.id}/items?nsfw=0&lens=none`)
    const entries = items
      .filter((e) => !e.done)
      .map((e) => ({
        id: e.id,
        title: e.title,
        meta: domain(e.url) || e.type || "",
      }))
    return { list, entries }
  } catch (e) {
    return {
      list: null,
      entries: [],
      message: e instanceof Error ? e.message : "Serveur injoignable pour l'instant.",
    }
  }
}

/** Tick an entry off from the home screen. */
export async function checkFromWidget(listId: string, itemId: string) {
  const { server, token } = await readStoredSession()
  if (!server || !token) return
  await fetch(`${server}/api/lists/${listId}/items/${itemId}`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ done: true }),
  }).catch(() => {})
}

/** Redraw every list widget, after the app changed a list. */
export function refreshListWidgets() {
  if (Platform.OS !== "android") return
  void requestWidgetUpdate({
    widgetName: LIST_WIDGET,
    renderWidget: async (info) =>
      ListWidget({
        data: await loadListWidget(info.widgetId),
        width: info.width,
        height: info.height,
      }),
  }).catch(() => {})
}

/**
 * Ask the launcher to add a widget showing this list. Resolves to false when
 * the launcher cannot pin from an app (the user then adds it by hand).
 */
export async function pinListWidget(listId: string): Promise<boolean> {
  if (Platform.OS !== "android") return false
  const store = await getJSON<Store>(KEY, EMPTY)
  await setJSON(KEY, { ...store, pending: { listId, at: Date.now() } })
  try {
    return await requestPinWidget({ widgetName: LIST_WIDGET })
  } catch {
    return false
  }
}
