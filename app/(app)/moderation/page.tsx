import { notFound } from "next/navigation"
import { ModerationBoard } from "@/components/ModerationBoard"
import { PasswordResets } from "@/components/PasswordResets"
import { currentUser } from "@/lib/session"

export const metadata = { title: "Modération · Muninn" }

/**
 * The moderators' page (administrators only, website only): the open
 * reports and appeals, the decisions to take, and the journal; below, the
 * temporary passwords for forgotten ones. Anyone else
 * gets a 404, as for a page that does not exist.
 */
export default async function ModerationPage() {
  const user = await currentUser()
  if (user?.role !== "admin") notFound()
  // Below the cases: forgotten passwords, a temporary one set by an administrator.
  return <ModerationBoard selfId={user.id} footer={<PasswordResets selfId={user.id} />} />
}
