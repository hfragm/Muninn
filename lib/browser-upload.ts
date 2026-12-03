"use client"

/**
 * Sending a photo or a video from the browser, as the phone app does:
 * images to /api/upload/image (multipart, 10 MB), videos to /api/upload/video
 * (the raw bytes, 2 GB), with a poster image cut from the clip here, since the
 * server has no video decoder.
 *
 * Browser-only: <video>, <canvas>, XMLHttpRequest.
 */

import { isLimitRefusal, LimitReached } from "./billing-client"

/** Mirrors MAX_BYTES in app/api/upload/image. */
export const MAX_IMAGE_UPLOAD = 10 * 1024 * 1024
/** Mirrors MAX_VIDEO_BYTES in lib/media.ts. */
export const MAX_VIDEO_UPLOAD = 2 * 1024 * 1024 * 1024
/** Longest side of an image scaled down to fit under the limit (as in the app). */
const MAX_SIDE = 2560

const IMAGE_EXT = /\.(jpe?g|png|webp|gif|avif|heic|heif|tiff?)$/i
const VIDEO_EXT = /\.(mp4|m4v|mov|webm|3gp)$/i
const VIDEO_MIME = /^video\/(mp4|quicktime|webm|3gpp|x-m4v)$/i

export type PickedKind = "image" | "video"

/** What a dropped or chosen file is, or a sentence saying why it can't be sent. */
export function classifyFile(file: File): { kind: PickedKind } | { error: string } {
  const isVideo = VIDEO_MIME.test(file.type) || (!file.type.startsWith("image/") && VIDEO_EXT.test(file.name))
  const isImage = !isVideo && (file.type.startsWith("image/") || IMAGE_EXT.test(file.name))
  if (file.type === "image/svg+xml" || /\.svg$/i.test(file.name)) {
    return { error: "Les images SVG ne sont pas acceptées : JPEG, PNG, WebP, GIF, AVIF ou HEIF." }
  }
  if (isVideo) {
    if (file.size > MAX_VIDEO_UPLOAD) return { error: `Vidéo trop lourde : ${formatBytes(file.size)} (2 Go maximum).` }
    if (file.size === 0) return { error: "Ce fichier est vide." }
    return { kind: "video" }
  }
  if (isImage) {
    if (file.size === 0) return { error: "Ce fichier est vide." }
    return { kind: "image" }
  }
  if (file.type.startsWith("video/")) {
    return { error: "Format de vidéo non pris en charge : MP4, MOV, WebM ou 3GP." }
  }
  return { error: "Ce fichier n'est ni une photo ni une vidéo prise en charge." }
}

export function formatBytes(n: number): string {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(1).replace(".", ",")} Go`
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1).replace(".", ",")} Mo`
  return `${Math.max(1, Math.round(n / 1024))} Ko`
}

/** "IMG_2024 vacances.final.jpg" → "IMG_2024 vacances.final". */
export function titleFromFileName(name: string): string {
  return name.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[_]+/g, " ").trim() || name
}

interface Stored {
  image: string
  analysis: unknown
}

async function errorOf(res: Response, fallback: string): Promise<string> {
  const d = await res.json().catch(() => null)
  return typeof d?.error === "string" ? d.error : fallback
}

/**
 * A photo too heavy for the server is scaled down here first (longest side
 * 2560 px, JPEG), when the browser can draw it. Anything it can't decode
 * (HEIF in most browsers) goes as is, and the server says if it's too big.
 */
async function fitImage(file: Blob): Promise<Blob> {
  if (file.size <= MAX_IMAGE_UPLOAD || file.type === "image/gif") return file
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" })
  } catch {
    throw new Error(`Image trop lourde : ${formatBytes(file.size)} (10 Mo maximum).`)
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement("canvas")
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const out = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88))
  if (!out || out.size > MAX_IMAGE_UPLOAD) throw new Error(`Image trop lourde : ${formatBytes(file.size)} (10 Mo maximum).`)
  return out
}

/** Store an image; returns what POST /api/bookmarks expects. */
export async function uploadImageFile(file: Blob, name = "image.jpg"): Promise<Stored> {
  const body = new FormData()
  body.append("file", await fitImage(file), name)
  const res = await fetch("/api/upload/image", { method: "POST", body })
  if (!res.ok) throw new Error(await errorOf(res, `Envoi de l'image impossible (${res.status})`))
  return res.json()
}

/**
 * Store a video, reporting progress as a fraction from 0 to 1.
 * XMLHttpRequest, because fetch() still has no upload progress.
 */
export function uploadVideoFile(file: Blob, onProgress?: (fraction: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open("POST", "/api/upload/video")
    xhr.setRequestHeader("Content-Type", "application/octet-stream")
    xhr.responseType = "json"
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total)
    }
    xhr.onload = () => {
      const d = xhr.response as { video?: string; error?: string } | null
      if (xhr.status === 201 && d?.video) resolve(d.video)
      else if (isLimitRefusal(xhr.status, d)) reject(new LimitReached(d.error))
      else reject(new Error(d?.error ?? `Envoi de la vidéo impossible (${xhr.status})`))
    }
    xhr.onerror = () => reject(new Error("Envoi de la vidéo interrompu : le réseau a coupé."))
    xhr.send(file)
  })
}

/**
 * A poster for a video: one frame, a second in (past the black first frame
 * most clips open on), drawn on a canvas and encoded as JPEG. `src` is a blob:
 * URL of a local file or a same-origin /media/... path, so the canvas is never
 * tainted. Null when the browser can't decode the clip (HEVC in some browsers):
 * the video is then saved without a poster rather than refused.
 */
export function videoPoster(src: string, timeoutMs = 15_000): Promise<Blob | null> {
  return new Promise((resolve) => {
    const video = document.createElement("video")
    let done = false
    const finish = (b: Blob | null) => {
      if (done) return
      done = true
      clearTimeout(timer)
      video.removeAttribute("src")
      video.load()
      resolve(b)
    }
    const timer = setTimeout(() => finish(null), timeoutMs)
    video.muted = true
    video.playsInline = true
    video.preload = "auto"
    video.crossOrigin = "anonymous"
    video.onerror = () => finish(null)
    video.onloadedmetadata = () => {
      const d = Number.isFinite(video.duration) ? video.duration : 0
      video.currentTime = Math.min(1, d / 2)
    }
    video.onseeked = () => {
      if (!video.videoWidth || !video.videoHeight) return finish(null)
      const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight))
      const canvas = document.createElement("canvas")
      canvas.width = Math.round(video.videoWidth * scale)
      canvas.height = Math.round(video.videoHeight * scale)
      try {
        canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height)
        canvas.toBlob((b) => finish(b), "image/jpeg", 0.86)
      } catch {
        finish(null)
      }
    }
    video.src = src
  })
}

/** The poster of a video, stored; null when there is none to make. */
export async function uploadPoster(src: string): Promise<Stored | null> {
  const poster = await videoPoster(src)
  if (!poster) return null
  try {
    return await uploadImageFile(poster, "poster.jpg")
  } catch {
    return null
  }
}
