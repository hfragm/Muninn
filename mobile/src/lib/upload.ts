import { ImageManipulator, SaveFormat } from "expo-image-manipulator"
import { createUploadTask, FileSystemUploadType, uploadAsync } from "expo-file-system/legacy"
import * as VideoThumbnails from "expo-video-thumbnails"
import { Platform } from "react-native"
import { api, rawEndpoint } from "./session"

/** Longest side sent to the server. Keeps uploads well under its 10 MB limit. */
const MAX_SIDE = 2560

/**
 * Send a local image (a shared photo, a gallery pick) to the server, which
 * stores and fingerprints it. Returns what POST /api/bookmarks expects.
 *
 * Re-encoded as JPEG on the way: phone photos are often HEIC or 12 MP, both
 * bigger than a bookmark needs, and the server's request buffer stops at 10 MB.
 */
export async function uploadImage(uri: string): Promise<{ image: string; analysis: unknown }> {
  const original = await ImageManipulator.manipulate(uri).renderAsync()
  const longest = Math.max(original.width, original.height)
  const ref =
    longest > MAX_SIDE
      ? await ImageManipulator.manipulate(original)
          .resize(original.width >= original.height ? { width: MAX_SIDE } : { height: MAX_SIDE })
          .renderAsync()
      : original
  const saved = await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.86 })

  return postImage("/api/upload/image", saved.uri, "image.jpg")
}

/**
 * POST a local JPEG as the multipart `file` field.
 *
 * The global fetch is Expo's, which cannot send a React Native file
 * descriptor (`{ uri, name, type }`) in a FormData: it fails with
 * "Unsupported FormDataPart implementation". The file system module uploads
 * the file itself instead, as for videos. The browser preview has no file
 * URIs: it sends the bytes as a Blob.
 */
async function postImage<T>(path: string, uri: string, name: string): Promise<T> {
  if (Platform.OS === "web") {
    const form = new FormData()
    form.append("file", await (await fetch(uri)).blob(), name)
    return api(path, { method: "POST", body: form })
  }
  const { url, headers } = rawEndpoint(path)
  const res = await uploadAsync(url, uri, {
    httpMethod: "POST",
    uploadType: FileSystemUploadType.MULTIPART,
    fieldName: "file",
    mimeType: "image/jpeg",
    headers: { ...headers, Accept: "application/json" },
  })
  let data: (T & { error?: string }) | null = null
  try {
    data = JSON.parse(res.body)
  } catch {
    // handled below
  }
  if (res.status < 200 || res.status >= 300 || !data) throw new Error(data?.error ?? `Envoi de l'image impossible (${res.status})`)
  return data
}

/**
 * "file:/data/…" (how the share sheet hands over its copy, from Java's
 * File.toURI) → "file:///data/…": the thumbnail module only treats the
 * three-slash form as a local file.
 */
function fileUri(uri: string): string {
  return uri.replace(/^file:\/(?!\/)/, "file:///")
}

/**
 * Send a local video to the server, raw (not multipart): /api/upload/video
 * streams it to disk. `onProgress` gets the fraction sent, 0 to 1.
 * Returns the /media/… path for POST /api/bookmarks.
 */
export async function uploadVideo(uri: string, onProgress?: (fraction: number) => void): Promise<string> {
  const { url, headers } = rawEndpoint("/api/upload/video")
  let status: number
  let body: string
  if (Platform.OS === "web") {
    // The browser preview: a blob: URL, sent with XMLHttpRequest for its progress events.
    const blob = await (await fetch(uri)).blob()
    ;({ status, body } = await new Promise<{ status: number; body: string }>((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.open("POST", url)
      for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v)
      xhr.setRequestHeader("Content-Type", "application/octet-stream")
      xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total)
      xhr.onload = () => resolve({ status: xhr.status, body: xhr.responseText })
      xhr.onerror = () => reject(new TypeError("Network request failed"))
      xhr.send(blob)
    }))
  } else {
    const task = createUploadTask(
      url,
      fileUri(uri),
      {
        httpMethod: "POST",
        uploadType: FileSystemUploadType.BINARY_CONTENT,
        headers: { ...headers, "Content-Type": "application/octet-stream" },
      },
      (p) => p.totalBytesExpectedToSend > 0 && onProgress?.(p.totalBytesSent / p.totalBytesExpectedToSend)
    )
    const res = await task.uploadAsync()
    if (!res) throw new Error("Envoi de la vidéo annulé")
    ;({ status, body } = res)
  }
  let data: { video?: string; error?: string } = {}
  try {
    data = JSON.parse(body)
  } catch {
    // handled below
  }
  if (status !== 201 || !data.video) throw new Error(data.error ?? `Envoi de la vidéo impossible (${status})`)
  return data.video
}

/**
 * A still of the video, as a local image URI: a second in, past the black
 * first frame most clips open on (or halfway through a shorter one). Null
 * when the clip can't be decoded: the video is then saved without a poster.
 * `durationMs` 0 means unknown (a shared clip): a second in is tried, then
 * the first frame.
 */
export async function videoPoster(uri: string, durationMs = 0): Promise<string | null> {
  const time = durationMs > 0 ? Math.min(1000, durationMs / 2) : 1000
  if (Platform.OS === "web") return webPoster(uri, time / 1000)
  for (const at of durationMs > 0 ? [time] : [time, 0]) {
    try {
      return (await VideoThumbnails.getThumbnailAsync(fileUri(uri), { time: at })).uri
    } catch {
      // next try, or no poster
    }
  }
  return null
}

/** The browser preview has no thumbnail module: draw one frame on a canvas. */
function webPoster(src: string, seconds: number): Promise<string | null> {
  return new Promise((resolve) => {
    const video = document.createElement("video")
    const finish = (v: string | null) => {
      clearTimeout(timer)
      resolve(v)
    }
    const timer = setTimeout(() => finish(null), 15_000)
    video.muted = true
    video.preload = "auto"
    video.crossOrigin = "anonymous"
    video.onerror = () => finish(null)
    video.onloadedmetadata = () => {
      video.currentTime = Math.min(seconds || 1, (Number.isFinite(video.duration) ? video.duration : 0) / 2)
    }
    video.onseeked = () => {
      const canvas = document.createElement("canvas")
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
      try {
        canvas.getContext("2d")!.drawImage(video, 0, 0)
        finish(canvas.toDataURL("image/jpeg", 0.86))
      } catch {
        finish(null)
      }
    }
    video.src = src
  })
}

/**
 * A video and its poster, both sent: what POST /api/bookmarks needs for a
 * plume of type "video". `poster` may already be made (shown as a preview).
 */
export async function uploadVideoWithPoster(
  uri: string,
  { durationMs = 0, poster, onProgress }: { durationMs?: number; poster?: string | null; onProgress?: (fraction: number) => void } = {}
): Promise<{ image: string | null; analysis: unknown; video: string }> {
  const still = poster !== undefined ? poster : await videoPoster(uri, durationMs)
  const [stored, video] = await Promise.all([
    still ? uploadImage(still).catch(() => null) : Promise.resolve(null),
    uploadVideo(uri, onProgress),
  ])
  return { image: stored?.image ?? null, analysis: stored?.analysis ?? null, video }
}

export interface ColorReading {
  dominantColor: string
  colorHue: number
  colorSat: number
}

/**
 * The dominant colour of what the camera was pointed at.
 *
 * Only the middle of the photo is read (40% of each side): that is the object
 * being aimed at, not the table or the wall around it. The server measures it
 * with the same histogram as bookmark images, and stores nothing.
 */
export async function readCameraColor(uri: string): Promise<ColorReading> {
  const photo = await ImageManipulator.manipulate(uri).renderAsync()
  const w = Math.round(photo.width * 0.4)
  const h = Math.round(photo.height * 0.4)
  const centre = await ImageManipulator.manipulate(photo)
    .crop({ originX: Math.round((photo.width - w) / 2), originY: Math.round((photo.height - h) / 2), width: w, height: h })
    .resize({ width: Math.min(w, 400) })
    .renderAsync()
  const saved = await centre.saveAsync({ format: SaveFormat.JPEG, compress: 0.9 })

  const { analysis } = await postImage<{ analysis: ColorReading }>("/api/upload/image?store=0", saved.uri, "colour.jpg")
  return analysis
}
