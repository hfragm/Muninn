import { ImportFileError, importProgress, runImport, stopImport } from "@/lib/bookmark-import"
import { readImportUpload } from "@/lib/import-upload"
import { currentUser, unauthorized } from "@/lib/session"
import { NextResponse } from "next/server"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The account's last imports, and how far the reading of their pages is. */
export async function GET() {
  const user = await currentUser()
  if (!user) return unauthorized()
  return NextResponse.json({ imports: await importProgress(user.id) })
}

/**
 * Import a bookmark file (multipart: `file`, `mode`). Answers the report;
 * the pages of the new plumes are read afterwards, in the background
 * (lib/import-queue.ts). A 402 `plume_limit` when the free plan has no room
 * left at all (lib/plan.ts).
 */
export async function POST(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()
  const upload = await readImportUpload(request)
  if (upload instanceof NextResponse) return upload
  try {
    const result = await runImport(user, upload.bytes, upload.mode, upload.fileName, upload.markAdult)
    if ("refusal" in result) return NextResponse.json(result.refusal.body, { status: result.refusal.status })
    return NextResponse.json(result.report, { status: 201 })
  } catch (e) {
    if (e instanceof ImportFileError) return NextResponse.json({ error: e.message }, { status: e.status })
    throw e
  }
}

/** Stop reading the pages of one import (`?id=`): its plumes stay as imported. */
export async function DELETE(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()
  const id = new URL(request.url).searchParams.get("id") ?? ""
  if (!UUID.test(id) || !(await stopImport(user.id, id))) return NextResponse.json({ error: "Import introuvable." }, { status: 404 })
  return NextResponse.json({ stopped: true })
}
