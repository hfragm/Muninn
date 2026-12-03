import { In } from "typeorm"
import { getDB } from "./db"
import { BookmarkEntity } from "./entities/bookmark.entity"
import { SettingEntity } from "./entities/setting.entity"
import { SnapshotEntity } from "./entities/snapshot.entity"
import { UserEntity } from "./entities/user.entity"
import { mediaFile } from "./media"
import { storedSize } from "./storage"

export interface StorageUsage {
  /** Everything below, in bytes. */
  bytes: number
  images: { count: number; bytes: number }
  videos: { count: number; bytes: number }
  captures: { count: number; bytes: number }
  /** Pictures still on their original site: shown, but taking no room here. */
  external: number
  computedAt: string
}

/** How long a computed figure is served before being worked out again. */
const FRESH_MS = 6 * 3600_000
const cacheKey = (userId: string) => `${userId}:storageUsage`

/** Run `fn` over `items`, `n` at a time: one HEAD per S3 object adds up. */
async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++
        out[i] = await fn(items[i])
      }
    })
  )
  return out
}

/**
 * The room an account takes on this server: the files its plumes use
 * (pictures, videos, page captures) and its profile photo. Files are stored
 * by content, so one picture saved by two people is one file; each account
 * counts every file it uses once. Pictures still on their original site
 * are counted apart, as they take no room here.
 */
export async function computeUsage(userId: string): Promise<StorageUsage> {
  const db = await getDB()
  const marks = await db.getRepository(BookmarkEntity).find({ where: { userId }, select: { id: true, image: true, video: true } })
  const shots = marks.length
    ? await db.getRepository(SnapshotEntity).find({ where: { bookmarkId: In(marks.map((m) => m.id)) }, select: { imageUrl: true } })
    : []
  const user = await db.getRepository(UserEntity).findOne({ where: { id: userId }, select: { id: true, avatar: true } })

  const images = new Set<string>()
  for (const m of marks) if (m.image) images.add(m.image)
  if (user?.avatar) images.add(user.avatar)
  const videos = new Set(marks.map((m) => m.video).filter((v): v is string => !!v))
  const captures = new Set(shots.map((s) => s.imageUrl).filter((u) => u && !images.has(u)))

  const measure = async (urls: Set<string>) => {
    const sizes = await pool([...urls], 8, (u) => storedSize(u))
    const kept = sizes.filter((s): s is number => s !== null)
    return { count: kept.length, bytes: kept.reduce((a, b) => a + b, 0), external: sizes.length - kept.length }
  }
  const [img, cap] = await Promise.all([measure(images), measure(captures)])
  const vid = await pool([...videos], 8, async (v) => (await mediaFile(v.replace(/^\/media\//, "")))?.size ?? null)
  const vidKept = vid.filter((s): s is number => s !== null)

  return {
    bytes: img.bytes + cap.bytes + vidKept.reduce((a, b) => a + b, 0),
    images: { count: img.count, bytes: img.bytes },
    videos: { count: vidKept.length, bytes: vidKept.reduce((a, b) => a + b, 0) },
    captures: { count: cap.count, bytes: cap.bytes },
    external: img.external,
    computedAt: new Date().toISOString(),
  }
}

/** The account's figure, from the cache while fresh unless `refresh`. */
export async function storageUsage(userId: string, refresh = false): Promise<StorageUsage> {
  const db = await getDB()
  const repo = db.getRepository(SettingEntity)
  const row = await repo.findOne({ where: { key: cacheKey(userId) } })
  const cached = row?.value as StorageUsage | undefined
  if (!refresh && cached?.computedAt && Date.now() - new Date(cached.computedAt).getTime() < FRESH_MS) return cached
  const fresh = await computeUsage(userId)
  const save = row ?? repo.create({ key: cacheKey(userId) })
  save.value = fresh
  await repo.save(save)
  return fresh
}
