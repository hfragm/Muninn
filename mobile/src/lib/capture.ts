import * as IntentLauncher from "expo-intent-launcher"
import { whileAway } from "@/lib/away"
import * as ImagePicker from "expo-image-picker"
import * as MediaLibrary from "expo-media-library/legacy"
import { Platform } from "react-native"
import { photoPlace } from "./place"
import { api } from "./session"
import { uploadImage, uploadVideoWithPoster } from "./upload"

/**
 * A photo session: open the phone's own camera app (all its modes and
 * settings), take as many photos and videos as wanted, come back, and find
 * exactly those — nothing else — ready to import.
 *
 * The camera app saves to the phone's gallery as usual, so every shot is kept
 * there too. Reading them back needs the gallery permission, which on Android
 * covers the whole library; Muninn holds itself to the session instead: the
 * only query it ever makes is "created after the session started", see
 * takenSince(). It never lists, scans or keeps anything older.
 */

export interface Shot {
  id: string
  uri: string
  kind: "photo" | "video"
  takenAt: number
  /** Seconds, for videos. */
  duration: number
}

/** A margin for clocks: the camera stamps a shot when it starts, not when it is saved. */
const CLOCK_SLACK_MS = 3_000
/** No real session takes more; a ceiling so a wrong timestamp can't open the library. */
const MAX_SHOTS = 300

/**
 * "limited": Android 14's "select photos" answer. New shots are then invisible
 * to Muninn, so the session would come back empty — say so instead.
 */
export async function askGalleryAccess(): Promise<"full" | "limited" | "denied"> {
  const res = await MediaLibrary.requestPermissionsAsync(false, ["photo", "video"])
  if (!res.granted) return "denied"
  return res.accessPrivileges === "limited" ? "limited" : "full"
}

/**
 * Open the camera app and wait until the person comes back to Muninn.
 * Returns the moment the session started, to pass to takenSince().
 */
export async function openCamera(): Promise<number> {
  const startedAt = Date.now()
  if (Platform.OS === "android") {
    try {
      // The camera in its normal mode: shoot freely, switch to video, leave
      // with Back. Resolves when the person returns.
      await IntentLauncher.startActivityAsync("android.media.action.STILL_IMAGE_CAMERA")
      return startedAt
    } catch {
      // No camera app answers that intent: fall through to one-shot capture.
    }
  }
  await whileAway(() => ImagePicker.launchCameraAsync({ mediaTypes: ["images", "videos"], quality: 1 }))
  return startedAt
}

/** The photos and videos taken since `startedAt` — and only those. */
export async function takenSince(startedAt: number): Promise<Shot[]> {
  const page = await MediaLibrary.getAssetsAsync({
    mediaType: [MediaLibrary.MediaType.photo, MediaLibrary.MediaType.video],
    createdAfter: startedAt - CLOCK_SLACK_MS,
    sortBy: [[MediaLibrary.SortBy.creationTime, true]],
    first: MAX_SHOTS,
  })
  return page.assets
    .filter((a) => a.creationTime >= startedAt - CLOCK_SLACK_MS)
    .map((a) => ({
      id: a.id,
      uri: a.uri,
      kind: a.mediaType === MediaLibrary.MediaType.video ? "video" : "photo",
      takenAt: a.creationTime,
      duration: a.duration,
    }))
}

function shotTitle(s: Shot): string {
  const d = new Date(s.takenAt)
  const day = d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" })
  const time = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })
  return `${s.kind === "video" ? "Vidéo" : "Photo"} du ${day} · ${time}`
}

/**
 * A file path for the shot (a content:// URI can't be read by every module)
 * and the position the camera wrote into it, if any.
 *
 * Reading the asset info opens the photo's EXIF; on Android 10+ a photo
 * tagged with its location then needs ACCESS_MEDIA_LOCATION. Should that
 * still be refused, import the shot anyway, without its position.
 */
async function readShot(s: Shot): Promise<{ uri: string; location: { latitude: number; longitude: number } | null }> {
  try {
    const info = await MediaLibrary.getAssetInfoAsync(s.id)
    return { uri: info.localUri ?? s.uri, location: info.location ?? null }
  } catch {
    return { uri: s.uri, location: null }
  }
}

/**
 * Send one shot to the server and file it as a bookmark in `collectionIds`.
 * With `withPlace`, the plume keeps where it was taken (see lib/place.ts);
 * with `nsfw`, it is marked « Sensible » on its own.
 */
export async function importShot(s: Shot, collectionIds: string[], withPlace = false, nsfw = false): Promise<void> {
  const { uri, location } = await readShot(s)
  const where = withPlace ? await photoPlace(location) : null
  const place = where ? { latitude: where.latitude, longitude: where.longitude, place: where.place } : {}
  if (s.kind === "photo") {
    const { image, analysis } = await uploadImage(uri)
    await api("/api/bookmarks", { method: "POST", json: { title: shotTitle(s), type: "image", image, analysis, collectionIds, nsfw, ...place } })
    return
  }
  const { image, analysis, video } = await uploadVideoWithPoster(uri, { durationMs: s.duration * 1000 })
  await api("/api/bookmarks", { method: "POST", json: { title: shotTitle(s), type: "video", image, analysis, video, collectionIds, nsfw, ...place } })
}
