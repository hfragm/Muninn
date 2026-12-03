import { ImportFileError, previewImport } from "@/lib/bookmark-import"
import { readImportUpload } from "@/lib/import-upload"
import { currentUser, unauthorized } from "@/lib/session"
import { NextResponse } from "next/server"

/**
 * What importing this bookmark file would do: links found, already in the
 * account, refused, collections and tags, and how many fit in the free plan.
 * Changes nothing; the import sends the file again (lib/bookmark-import.ts).
 */
export async function POST(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()
  const upload = await readImportUpload(request)
  if (upload instanceof NextResponse) return upload
  try {
    return NextResponse.json(await previewImport(user, upload.bytes, upload.mode))
  } catch (e) {
    if (e instanceof ImportFileError) return NextResponse.json({ error: e.message }, { status: e.status })
    throw e
  }
}
