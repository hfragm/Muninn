import { NextResponse } from "next/server"
import { currentUser, unauthorized } from "@/lib/session"
import { storageUsage } from "@/lib/usage"

/** The room my account takes on the server. `?refresh=1` works it out again. */
export async function GET(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()
  const refresh = new URL(request.url).searchParams.get("refresh") === "1"
  return NextResponse.json(await storageUsage(user.id, refresh))
}
