import { NextResponse } from "next/server"
import { MAX_IMPORT_BYTES, parseFolderMode, type FolderMode } from "./bookmark-import"

/**
 * The bookmark file sent to /api/account/import (and its preview), as
 * multipart form data: `file`, and `mode` (folders, single, none). The site
 * and the phone app send it the same way.
 */
export async function readImportUpload(
  request: Request
): Promise<{ bytes: Uint8Array; fileName: string | null; mode: FolderMode; markAdult: boolean } | NextResponse> {
  const tooBig = () =>
    NextResponse.json({ error: `Fichier trop gros : la limite est de ${MAX_IMPORT_BYTES / 1e6} Mo.` }, { status: 413 })
  // Refused before reading: past 10 MB the proxy would hand us a truncated body.
  const declared = Number(request.headers.get("content-length") ?? "")
  if (Number.isFinite(declared) && declared > MAX_IMPORT_BYTES + 64 * 1024) return tooBig()
  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return NextResponse.json({ error: "Envoie le fichier de favoris (.html)." }, { status: 400 })
  }
  const file = form.get("file")
  if (!file || typeof file === "string") return NextResponse.json({ error: "Envoie le fichier de favoris (.html)." }, { status: 400 })
  if (file.size > MAX_IMPORT_BYTES) return tooBig()
  const bytes = new Uint8Array(await file.arrayBuffer())
  const fileName = file.name ? file.name.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 255) : null
  // `markAdult`: the « Marquer comme sensible ? » suggestion accepted for the
  // links on known adult sites (lib/nsfw-sites.ts).
  return { bytes, fileName, mode: parseFolderMode(form.get("mode")), markAdult: form.get("markAdult") === "1" }
}
