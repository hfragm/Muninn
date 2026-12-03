import { currentUser } from "@/lib/session"
import { Sidebar, SidebarSkeleton } from "@/components/Sidebar"
import { SidebarBoundary } from "@/components/SidebarBoundary"
import { MobileNav } from "@/components/MobileNav"
import { KeyboardShortcuts } from "@/components/KeyboardShortcuts"
import { ConsentGate } from "@/components/ConsentGate"
import { TermsGate } from "@/components/TermsGate"
import { PasswordGate } from "@/components/PasswordGate"
import { PlanBanner } from "@/components/PlanBanner"
import { getDB } from "@/lib/db"
import { BookmarkEntity } from "@/lib/entities/bookmark.entity"
import { CollectionEntity } from "@/lib/entities/collection.entity"
import { TagEntity } from "@/lib/entities/tag.entity"
import { excludeNsfw, resolveNsfwView } from "@/lib/nsfw"
import { hostedService } from "@/lib/legal"
import { redirect } from "next/navigation"
import { Suspense } from "react"

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser()
  // A cookie the server no longer accepts still looks signed in to proxy.ts:
  // /login?ended clears it instead of sending it back here.
  if (!user) redirect("/login?ended=1")

  const db = await getDB()

  // This is a server component, so there is no query string to read: the
  // stored setting decides, through resolveNsfwView like every route, so a lens
  // and the lock (lib/nsfw-lock.ts: is this browser's window still open?) count
  // too. It previously queried both tables ungated, which meant NSFW
  // collections stayed in the sidebar and shipped in the HTML source. The
  // Sidebar also filters client-side so toggling feels instant; this is what
  // stops the data reaching the browser at all.
  const includeNsfw = (await resolveNsfwView(user.id, new URLSearchParams())) === "show"

  const rawCollections = await db.getRepository(CollectionEntity).find({
    where: includeNsfw ? { userId: user.id } : { userId: user.id, nsfw: false },
    order: { updatedAt: "DESC" },
    take: 3,
  })

  // Covers in one query, one row per collection, instead of a query per
  // collection that loaded every one of its bookmarks to keep the first image
  // it happened to meet. DISTINCT ON keeps the first row of each collection
  // under the ORDER BY, so the cover is the newest visible plume with an image:
  // the rule /api/collections already uses, so both agree.
  const covers = new Map<string, string>()
  if (rawCollections.length > 0) {
    const qb = db
      .getRepository(BookmarkEntity)
      .createQueryBuilder("b")
      .innerJoin("b.collections", "col")
      .distinctOn(["col.id"])
      .select("col.id", "colId")
      .addSelect("b.image", "image")
      .where("col.id IN (:...ids)", { ids: rawCollections.map((c) => c.id) })
      .andWhere("b.image IS NOT NULL AND b.image != ''")
      .orderBy("col.id", "ASC")
      .addOrderBy("b.createdAt", "DESC")

    // A hidden bookmark must not supply the cover art for a visible collection.
    if (!includeNsfw) excludeNsfw(qb, "b")

    for (const row of await qb.getRawMany<{ colId: string; image: string }>()) covers.set(row.colId, row.image)
  }
  const collections = rawCollections.map((c) => ({ ...c, coverImage: covers.get(c.id) ?? null }))

  const tags = await db.getRepository(TagEntity).find({
    where: includeNsfw ? { userId: user.id } : { userId: user.id, nsfw: false },
    order: { name: "ASC" },
  })

  // The hosted service's legal pages are linked only where they apply.
  const hosted = hostedService()

  return (
    <div className="flex h-full">
      {/*
        Sidebar calls useSearchParams(), which needs a Suspense boundary. Without
        one its subtree never finishes hydrating, and the whole navigation stayed
        stuck on its server-rendered markup.
      */}
      {/* The sidebar from 768 px; under that, MobileNav's bottom bar and drawer. */}
      <div className="hidden h-full md:flex">
        <SidebarBoundary>
          <Suspense fallback={<SidebarSkeleton />}>
            <Sidebar collections={collections} tags={tags} hosted={hosted} />
          </Suspense>
        </SidebarBoundary>
      </div>
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden pb-[96px] md:pb-0">
        {/* The plan, when there is something to say (hosted service only). */}
        <PlanBanner />
        <div className="min-h-0 flex-1">{children}</div>
      </main>
      <SidebarBoundary>
        <MobileNav collections={collections} tags={tags} hosted={hosted} />
      </SidebarBoundary>
      {/* Global key handling. Renders nothing until a shortcut is used. */}
      <Suspense fallback={null}>
        <KeyboardShortcuts />
      </Suspense>
      {/* The 18+ notice, until the account has answered it. */}
      <ConsentGate />
      {/* The terms to accept again (hosted service), above everything else. */}
      <TermsGate />
      {/* A temporary password from an administrator: a new one first. */}
      <PasswordGate />
    </div>
  )
}
