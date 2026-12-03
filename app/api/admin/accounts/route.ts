import { accountJournal, findAccounts } from "@/lib/password-reset"
import { currentUser, forbidden, unauthorized } from "@/lib/session"
import { NextResponse } from "next/server"

/**
 * Administrators only. `?q=` finds accounts by handle or address (two
 * characters at least, twenty answers at most), for the password reset;
 * `?view=log` is the journal of password changes and resets.
 */
export async function GET(request: Request) {
  const me = await currentUser()
  if (!me) return unauthorized()
  if (me.role !== "admin") return forbidden()
  const params = new URL(request.url).searchParams
  if (params.get("view") === "log") return NextResponse.json(await accountJournal())
  return NextResponse.json(await findAccounts(params.get("q") ?? ""))
}
