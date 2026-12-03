import { mediaFile } from "@/lib/media"
import { createReadStream } from "fs"
import { Readable } from "stream"

/**
 * Serve a stored video, honouring Range so players can seek and start
 * playing before the whole file has arrived.
 *
 * Public like /uploads: names are sha256 hashes, unguessable, and players
 * (the web <video> tag, the phone's native player) do not send our cookie or
 * bearer token. Left out of proxy.ts's matcher for the same reason.
 */
export async function GET(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params
  const media = await mediaFile(name)
  if (!media) return new Response("Not found", { status: 404 })

  const headers: Record<string, string> = {
    "Content-Type": media.type,
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=31536000, immutable",
  }

  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "")
  if (range && (range[1] || range[2])) {
    let start: number
    let end: number
    if (range[1]) {
      start = Number(range[1])
      end = range[2] ? Math.min(Number(range[2]), media.size - 1) : media.size - 1
    } else {
      // "bytes=-500": the last 500 bytes.
      start = Math.max(0, media.size - Number(range[2]))
      end = media.size - 1
    }
    if (start > end || start >= media.size) {
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${media.size}` } })
    }
    const stream = Readable.toWeb(createReadStream(media.file, { start, end })) as ReadableStream
    return new Response(stream, {
      status: 206,
      headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${media.size}`, "Content-Length": String(end - start + 1) },
    })
  }

  const stream = Readable.toWeb(createReadStream(media.file)) as ReadableStream
  return new Response(stream, { status: 200, headers: { ...headers, "Content-Length": String(media.size) } })
}
