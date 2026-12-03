import { currentUser, unauthorized } from "@/lib/session"
import { buildPlaylist, describeWallSchedule, resolveWallProgram } from "@/lib/wall"
import { NextResponse } from "next/server"

/**
 * What the wall should be showing right now.
 *
 * The display polls this and swaps playlist when `programId` changes, which is
 * how a screen left running unattended moves from one time slot to the next
 * without anyone touching it.
 *
 * The whole decision happens here: the response is a finished list of images, so
 * a stale or misbehaving client can't put something on a shared screen that the
 * programme excluded.
 */
export async function GET() {
  const user = await currentUser()
  if (!user) return unauthorized()

  const program = await resolveWallProgram(user.id)
  const slides = await buildPlaylist(user.id, program)

  return NextResponse.json({
    programId: program?.id ?? null,
    programName: program?.name ?? null,
    schedule: program ? describeWallSchedule(program) : null,
    slideSeconds: program?.slideSeconds ?? 20,
    shuffle: program?.shuffle ?? true,
    nsfwMode: program?.nsfwMode ?? "hide",
    count: slides.length,
    slides,
  })
}
