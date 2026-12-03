import { readFile } from "fs/promises"
import { NextResponse } from "next/server"
import path from "path"

/** Only images are served, each with its own type: anything else is a 404, never a download or a page. */
const MIME: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png",
  webp: "image/webp", gif: "image/gif", avif: "image/avif", svg: "image/svg+xml",
}

/**
 * Files under /uploads came from other sites. Opened directly, an SVG is a
 * document that can run script on our origin: the sandbox and the empty
 * policy keep it inert, nosniff stops the browser guessing a type.
 */
const HEADERS = {
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "public, max-age=31536000, immutable",
}

const UPLOADS = path.join(process.cwd(), "public", "uploads")

export async function GET(
  _: Request,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const { path: segments } = await params
  const filename = segments.join("/")
  const ext = filename.split(".").pop()?.toLowerCase() ?? ""
  const type = MIME[ext]
  if (!type || segments.some((s) => !s || s === "." || s.includes("..") || s.includes("\0") || s.includes("\\"))) {
    return new NextResponse("Not found", { status: 404 })
  }
  // Resolve and check it is still inside the folder, whatever the segments decoded to.
  const filePath = path.resolve(UPLOADS, filename)
  if (!filePath.startsWith(UPLOADS + path.sep)) return new NextResponse("Not found", { status: 404 })
  try {
    const buffer = await readFile(filePath)
    return new NextResponse(buffer, { headers: { ...HEADERS, "Content-Type": type } })
  } catch {
    return new NextResponse("Not found", { status: 404 })
  }
}
