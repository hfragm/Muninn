import { currentUser, unauthorized } from "@/lib/session"
import { snapshotUnavailableReason } from "@/lib/screenshot"
import { captureSnapshot, listSnapshots, DRIFT_THRESHOLD } from "@/lib/snapshots"
import { getDB } from "@/lib/db"
import { BookmarkEntity } from "@/lib/entities/bookmark.entity"
import { NextResponse } from "next/server"

/** Snapshots hang off a bookmark: owning the bookmark is owning its timeline. */
async function owns(userId: string, id: string) {
  const db = await getDB()
  return db.getRepository(BookmarkEntity).existsBy({ id, userId })
}

/** Timeline for one bookmark, oldest first. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const { id } = await params
  if (!(await owns(user.id, id))) return NextResponse.json({ error: "Not found" }, { status: 404 })
  return NextResponse.json({
    snapshots: await listSnapshots(id),
    unavailableReason: snapshotUnavailableReason(),
    driftThreshold: DRIFT_THRESHOLD,
  })
}

/**
 * Capture now. Slow by nature — a real browser has to load the page — so this is
 * a single explicit action rather than something that runs during a normal fetch.
 * Batch captures belong in `npm run snapshot:all` on a schedule.
 */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const { id } = await params
  if (!(await owns(user.id, id))) return NextResponse.json({ error: "Not found" }, { status: 404 })
  const outcome = await captureSnapshot(id)

  if (!outcome.ok) {
    return NextResponse.json({ error: outcome.error }, { status: 422 })
  }
  return NextResponse.json(outcome, { status: 201 })
}
