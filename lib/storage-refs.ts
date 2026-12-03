/**
 * What the database still points at, across every place this server stores
 * files: the S3 bucket, public/uploads and the video directory (lib/media.ts).
 *
 * Shared by the storage sweep (scripts/gc-storage.ts) and by account deletion
 * (deleteUnreferencedFiles in lib/storage.ts), so the two can never disagree on
 * what counts as "in use".
 *
 * Files are content-addressed (`<sha256>.<ext>`), and the same bytes are
 * stored once for everyone: a file is shared between bookmarks, accounts,
 * snapshots and the login wallpaper as soon as the pictures are identical.
 * That is why nothing here is per account.
 */
import type { DataSource } from "typeorm"

/**
 * Every column that can hold, or mention, a stored file. Forgetting one makes
 * the sweep delete live data, so when a column that stores a file URL is added
 * anywhere, it goes here.
 *
 * The free-text columns (url, description, notes, bio, icons) are not meant to
 * hold our files; they are scanned anyway because a stored URL pasted there by
 * hand is cheap to keep and costly to lose. Icons are lucide:/iconoir:/
 * openmoji: names or emoji (lib/icons parseIcon refuses anything else), listed
 * for the same reason. Settings are read whole: `loginBackground` is the one
 * file today, but a personal `<userId>:…` key holding an image tomorrow is
 * covered without touching this list.
 *
 * Read with raw SQL on purpose: a table or column that has gone missing must
 * make the query fail, not read as "nothing referenced".
 */
export const REFERENCE_COLUMNS: readonly { table: string; column: string }[] = [
  { table: "bookmarks", column: "image" },
  { table: "bookmarks", column: "video" },
  { table: "bookmarks", column: "favicon" },
  { table: "bookmarks", column: "url" },
  { table: "bookmarks", column: "description" },
  { table: "bookmarks", column: "notes" },
  { table: "bookmarks", column: "icon" },
  { table: "snapshots", column: "imageUrl" },
  { table: "users", column: "avatar" },
  { table: "users", column: "bio" },
  { table: "settings", column: "value" },
  { table: "collections", column: "icon" },
  { table: "lists", column: "icon" },
  { table: "lenses", column: "icon" },
]

/** A content-addressed file name, as storeImage and storeVideo write them. */
export const STORED_NAME = /^([0-9a-f]{64})\.([a-z0-9]+)$/

export interface References {
  /** Exact S3 keys, from URLs under `<publicBaseUrl>/`. */
  s3Keys: Set<string>
  /** File names under public/uploads, from `/uploads/<name>`. */
  uploads: Set<string>
  /** File names in the video directory, from `/media/<name>`. */
  media: Set<string>
  /**
   * Every sha256 mentioned anywhere. A safety net: a file whose digest appears
   * in a reference that does not point at its location exactly (an old public
   * base URL, a prefix that changed) is kept, not deleted.
   */
  digests: Set<string>
}

export function emptyReferences(): References {
  return { s3Keys: new Set(), uploads: new Set(), media: new Set(), digests: new Set() }
}

/** Characters that end a URL inside free text or JSON. */
const URL_END = /["'\s<>()\\?#]/

/**
 * Record what one stored value refers to. Pure, so it can be tested alone.
 *
 * `publicBaseUrl` is compared followed by « / »: a neighbouring host or
 * bucket sharing the same leading characters (…/muninn-old/…) is not ours.
 */
export function addReferences(refs: References, value: string | null | undefined, publicBaseUrl: string | null): void {
  if (!value) return

  if (publicBaseUrl) {
    const base = `${publicBaseUrl}/`
    for (let at = value.indexOf(base); at !== -1; at = value.indexOf(base, at + 1)) {
      const rest = value.slice(at + base.length)
      const end = rest.search(URL_END)
      const key = end === -1 ? rest : rest.slice(0, end)
      if (key) refs.s3Keys.add(key)
    }
  }

  for (const m of value.matchAll(/\/uploads\/([0-9a-f]{64}\.[a-z0-9]+)/g)) refs.uploads.add(m[1])
  for (const m of value.matchAll(/\/media\/([0-9a-f]{64}\.[a-z0-9]+)/g)) refs.media.add(m[1])
  for (const m of value.matchAll(/[0-9a-f]{64}/g)) refs.digests.add(m[0])
}

export type Verdict = "referenced" | "kept-by-digest" | "orphan" | "unrecognised"

/**
 * Whether a stored file is still in use. `name` is the file's own name (the
 * last segment of an S3 key); `exact` is whether its exact location is
 * referenced. Names this server did not write are never orphans: they may
 * belong to someone else (a shared bucket, demo images in public/uploads).
 */
export function verdict(refs: References, name: string, exact: boolean): Verdict {
  const m = STORED_NAME.exec(name)
  if (!m) return "unrecognised"
  if (exact) return "referenced"
  if (refs.digests.has(m[1])) return "kept-by-digest"
  return "orphan"
}

/**
 * An S3 key this server could have written under `prefix`:
 * `<prefix>/<2 hex>/<sha256>.<ext>`. Returns the file name, or null.
 */
export function s3StoredName(key: string, prefix: string): string | null {
  const head = prefix ? `${prefix}/` : ""
  if (!key.startsWith(head)) return null
  const parts = key.slice(head.length).split("/")
  if (parts.length !== 2) return null
  const [shard, name] = parts
  const m = STORED_NAME.exec(name)
  return m && m[1].startsWith(shard) && shard.length === 2 ? name : null
}

/**
 * Read every reference in the database. Throws when a table or column in
 * REFERENCE_COLUMNS does not exist.
 */
export async function collectReferences(
  db: DataSource,
  publicBaseUrl: string | null
): Promise<{ refs: References; rows: number }> {
  const refs = emptyReferences()
  let rows = 0
  for (const { table, column } of REFERENCE_COLUMNS) {
    const result: { v: string | null }[] = await db.query(
      `SELECT "${column}"::text AS v FROM "${table}" WHERE "${column}" IS NOT NULL`
    )
    rows += result.length
    for (const { v } of result) addReferences(refs, v, publicBaseUrl)
  }
  return { refs, rows }
}
