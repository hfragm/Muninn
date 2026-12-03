import type { WidgetTaskHandlerProps } from "react-native-android-widget"
import { readStoredSession } from "@/lib/session"
import { GalleryWidget } from "./GalleryWidget"
import { forgetGalleryWidget, GALLERY_WIDGET, loadGalleryWidget } from "./gallery-widget-data"
import { ListWidget } from "./ListWidget"
import { checkFromWidget, forgetListWidget, LIST_WIDGET, loadListWidget } from "./list-widget-data"
import { MemoryWidget, type Memory } from "./MemoryWidget"

export const MEMORY_WIDGET = "Memory"

function savedAgo(iso: string): string {
  const months = Math.floor((Date.now() - new Date(iso).getTime()) / (30 * 86400000))
  if (months < 1) return "Sauvegardé ce mois-ci"
  if (months < 12) return `Sauvegardé il y a ${months} mois`
  const years = Math.floor(months / 12)
  return `Sauvegardé il y a ${years} an${years > 1 ? "s" : ""}`
}

/**
 * Pick the memory to show. Runs in the background, outside the app, so it
 * reads the session from storage and calls the API itself.
 *
 * Always nsfw=0 and lens=none: a home screen is seen by anyone nearby, so the
 * widget never shows NSFW, whatever the app's or the website's setting, and
 * no lens can force it on. Prefers a bookmark with an image: tries a few draws.
 */
async function pickMemory(): Promise<{ memory: Memory | null; message?: string }> {
  const { server, token } = await readStoredSession()
  if (!server || !token) return { memory: null, message: "Connecte-toi dans Muninn pour voir un souvenir ici." }

  let fallback: Memory | null = null
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(`${server}/api/bookmarks/discover?nsfw=0&lens=none`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    })
    if (res.status === 401) return { memory: null, message: "Session expirée : reconnecte-toi dans Muninn." }
    if (!res.ok) return { memory: null, message: "Serveur injoignable pour l'instant." }
    const { bookmark } = (await res.json()) as { bookmark: { id: string; title: string; image?: string | null; createdAt: string } | null }
    if (!bookmark) return { memory: null }
    const image = bookmark.image ? (/^https?:/i.test(bookmark.image) ? bookmark.image : `${server}${bookmark.image}`) : null
    const memory = { id: bookmark.id, title: bookmark.title, image, savedAgo: savedAgo(bookmark.createdAt) }
    if (image) return { memory }
    fallback ??= memory
  }
  return { memory: fallback }
}

async function listTaskHandler(props: WidgetTaskHandlerProps) {
  const { widgetInfo, widgetAction, clickAction, clickActionData } = props
  if (widgetAction === "WIDGET_DELETED") return forgetListWidget(widgetInfo.widgetId)
  // Plain taps open the app natively; only ✓ and ↻ come back here.
  if (widgetAction === "WIDGET_CLICK" && clickAction !== "TOGGLE" && clickAction !== "REFRESH") return
  if (clickAction === "TOGGLE" && clickActionData) {
    await checkFromWidget(String(clickActionData.listId), String(clickActionData.itemId))
  }
  props.renderWidget(ListWidget({ data: await loadListWidget(widgetInfo.widgetId), width: widgetInfo.width, height: widgetInfo.height }))
}

async function galleryTaskHandler(props: WidgetTaskHandlerProps) {
  const { widgetInfo: w, widgetAction, clickAction } = props
  if (widgetAction === "WIDGET_DELETED") return forgetGalleryWidget(w.widgetId)
  // Taps on an image or the title open the app natively; only ↻ comes back here.
  if (widgetAction === "WIDGET_CLICK" && clickAction !== "REFRESH") return
  props.renderWidget(GalleryWidget({ data: await loadGalleryWidget(w.widgetId, w.width, w.height), width: w.width, height: w.height }))
}

export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  const { widgetInfo, widgetAction, clickAction } = props
  if (widgetInfo.widgetName === LIST_WIDGET) return listTaskHandler(props)
  if (widgetInfo.widgetName === GALLERY_WIDGET) return galleryTaskHandler(props)
  if (widgetInfo.widgetName !== MEMORY_WIDGET) return
  if (widgetAction === "WIDGET_DELETED") return
  // Plain taps open the app or the bookmark natively; only ↻ comes back here.
  if (widgetAction === "WIDGET_CLICK" && clickAction !== "REFRESH") return

  let result: { memory: Memory | null; message?: string }
  try {
    result = await pickMemory()
  } catch {
    result = { memory: null, message: "Serveur injoignable pour l'instant." }
  }
  props.renderWidget(MemoryWidget({ ...result, width: widgetInfo.width, height: widgetInfo.height }))
}
