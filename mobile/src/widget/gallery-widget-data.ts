import { Platform } from "react-native"
import { requestPinWidget } from "react-native-android-widget"
import { readStoredSession } from "@/lib/session"
import { getJSON, setJSON } from "@/lib/storage"
import { galleryGrid, type GalleryWidgetData } from "./GalleryWidget"
import { notice } from "@/components/Dialog"

export const GALLERY_WIDGET = "Gallery"

/**
 * Which collection each gallery widget shows, by widget id ("" for all the
 * plumes). As for the list widget, the pin request carries no data: the app
 * notes the choice just before asking and the new widget claims it.
 */
const KEY = "muninn.galleryWidgets"
type Store = { byWidget: Record<string, string>; pending: { collectionId: string; at: number } | null }
const EMPTY: Store = { byWidget: {}, pending: null }
const PENDING_TTL = 5 * 60 * 1000

async function collectionFor(widgetId: number): Promise<string> {
  const store = await getJSON<Store>(KEY, EMPTY)
  if (widgetId in store.byWidget) return store.byWidget[widgetId]
  const pending = store.pending && Date.now() - store.pending.at < PENDING_TTL ? store.pending.collectionId : ""
  await setJSON(KEY, { byWidget: { ...store.byWidget, [widgetId]: pending }, pending: null })
  return pending
}

export async function forgetGalleryWidget(widgetId: number) {
  const store = await getJSON<Store>(KEY, EMPTY)
  if (!(widgetId in store.byWidget)) return
  const byWidget = { ...store.byWidget }
  delete byWidget[widgetId]
  await setJSON(KEY, { ...store, byWidget })
}

/**
 * Draw a fresh set: the 60 newest plumes with an image, shuffled, as many as
 * the widget holds. Always nsfw=0 and lens=none, like the other widgets.
 */
export async function loadGalleryWidget(widgetId: number, width: number, height: number): Promise<GalleryWidgetData> {
  const { server, token } = await readStoredSession()
  if (!server || !token) return { collection: null, tiles: [], message: "Connecte-toi dans Muninn pour voir tes images ici." }
  const get = async <T>(path: string): Promise<T> => {
    const res = await fetch(`${server}${path}`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } })
    if (res.status === 401) throw new Error("Session expirée : reconnecte-toi dans Muninn.")
    if (!res.ok) throw new Error("Serveur injoignable pour l'instant.")
    return (await res.json()) as T
  }
  try {
    const collectionId = await collectionFor(widgetId)
    let collection: GalleryWidgetData["collection"] = null
    if (collectionId) {
      const all = await get<{ id: string; name: string }[]>("/api/collections?nsfw=0")
      const found = all.find((c) => c.id === collectionId)
      if (!found) return { collection: null, tiles: [], message: "Cette collection a été supprimée." }
      collection = { id: found.id, name: found.name }
    }
    const params = new URLSearchParams({ hasImage: "true", limit: "60", nsfw: "0", lens: "none" })
    if (collectionId) params.set("collection", collectionId)
    const items = await get<{ id: string; image?: string | null }[]>(`/api/bookmarks?${params}`)
    const { cols, rows } = galleryGrid(width, height)
    const tiles = items
      .filter((b) => b.image)
      .map((b) => ({ id: b.id, image: /^https?:/i.test(b.image!) ? b.image! : `${server}${b.image}`, k: Math.random() }))
      .sort((a, b) => a.k - b.k)
      .slice(0, cols * rows)
      .map(({ id, image }) => ({ id, image }))
    return { collection, tiles }
  } catch (e) {
    return { collection: null, tiles: [], message: e instanceof Error ? e.message : "Serveur injoignable pour l'instant." }
  }
}

/**
 * Ask the launcher to add a gallery of this collection ("" for all the
 * plumes). Resolves to false when the launcher cannot pin from an app.
 */
export async function pinGalleryWidget(collectionId: string): Promise<boolean> {
  if (Platform.OS !== "android") return false
  const store = await getJSON<Store>(KEY, EMPTY)
  await setJSON(KEY, { ...store, pending: { collectionId, at: Date.now() } })
  try {
    return await requestPinWidget({ widgetName: GALLERY_WIDGET })
  } catch {
    return false
  }
}

/** Pin a gallery of a collection ("" for all the plumes), or explain how to add it by hand. */
export async function pinGallery(collectionId: string) {
  if (!(await pinGalleryWidget(collectionId)))
    void notice(
      "Ajout direct indisponible",
      "Ton écran d'accueil ne permet pas l'ajout depuis une app. Appui long sur l'écran d'accueil, puis Widgets, Muninn, « Galerie Muninn » : elle montrera toutes tes plumes."
    )
}

