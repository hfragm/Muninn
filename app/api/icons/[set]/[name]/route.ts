import fs from "node:fs/promises"
import path from "node:path"
import { lineSvg } from "@/lib/icons"
import { NextResponse } from "next/server"

/**
 * One icon as an SVG file, for the website and the phone app:
 *   /api/icons/lucide/<name>.svg, /api/icons/iconoir/<name>.svg
 *   /api/icons/openmoji/<HEX>.svg  (OpenMoji, CC BY-SA 4.0, from node_modules)
 *
 * Public, like the logo: an icon says nothing about anyone's library, and the
 * home-screen widgets fetch them without a session. Immutable for a year:
 * a name always draws the same icon until the packages are upgraded.
 */
const OPENMOJI_DIR = path.join(process.cwd(), "node_modules/openmoji/color/svg")
const HEADERS = { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=31536000, immutable" }

export async function GET(_request: Request, { params }: { params: Promise<{ set: string; name: string }> }) {
  const { set, name: file } = await params
  const name = file.replace(/\.svg$/, "")

  if (set === "lucide" || set === "iconoir") {
    const svg = lineSvg(set, name)
    return svg ? new NextResponse(svg, { headers: HEADERS }) : NextResponse.json({ error: "Icône inconnue" }, { status: 404 })
  }
  if (set === "openmoji" && /^[0-9A-F]+(-[0-9A-F]+)*$/.test(name)) {
    try {
      return new NextResponse(await fs.readFile(path.join(OPENMOJI_DIR, `${name}.svg`)), { headers: HEADERS })
    } catch {
      // not found below
    }
  }
  return NextResponse.json({ error: "Icône inconnue" }, { status: 404 })
}
