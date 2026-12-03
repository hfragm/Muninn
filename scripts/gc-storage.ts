/**
 * Delete stored files that nothing in the database points at any more.
 *
 *   npm run gc:storage            # dry run: lists what it would delete
 *   npm run gc:storage -- --apply # actually delete
 *
 * Deleting a bookmark has never deleted its image. The naive fix — remove the
 * file when the row goes — is wrong here: files are content-addressed, so two
 * bookmarks (or two accounts) that saved the same picture point at the same
 * bytes, and deleting one would blank the other. What is safe is the opposite
 * direction: list what exists, list what is referenced, remove the difference.
 *
 * Three places are swept:
 *   - the S3 bucket, when one is configured (environment or Settings →
 *     Stockage), and only under its prefix: the bucket may be shared;
 *   - public/uploads, where images land without S3 (or when S3 fails);
 *   - the video directory, MUNINN_MEDIA_DIR (./data/media when unset), plus
 *     the `.upload-*` temporaries an interrupted video upload leaves behind.
 *
 * What counts as a reference is lib/storage-refs.ts REFERENCE_COLUMNS, read in
 * raw SQL so a missing table or column stops the sweep instead of reading as
 * "nothing referenced". Only files named the way this server names them
 * (`<sha256>.<ext>`) can be deleted; anything else is left and reported.
 */
import "reflect-metadata"
import { config } from "dotenv"
import { readdir, stat, unlink } from "fs/promises"
import path from "path"

config({ path: ".env.local" })
config()

const APPLY = process.argv.includes("--apply")

/**
 * Files younger than this are never deleted. The phone app sends an image or a
 * video first and creates the bookmark after, so for a moment a fresh file is
 * legitimately unreferenced.
 */
const MIN_AGE_MS = 60 * 60 * 1000

/** A `.upload-*` temporary is a video still being received until proven stale. */
const TEMP_MIN_AGE_MS = 24 * 60 * 60 * 1000

/** S3 deletes in batches of 1000; the API refuses more in one call. */
const DELETE_BATCH = 1000

interface Candidate {
  /** Shown to the operator: S3 key or file path. */
  label: string
  bytes: number
  /** S3 key, or absolute file path. */
  target: string
}

interface Tally {
  place: string
  listed: number
  referenced: number
  keptByDigest: number
  recent: number
  unrecognised: number
  orphans: Candidate[]
}

function newTally(place: string): Tally {
  return { place, listed: 0, referenced: 0, keptByDigest: 0, recent: 0, unrecognised: 0, orphans: [] }
}

function formatBytes(n: number): string {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(2)} Gio`
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1)} Mio`
  if (n >= 1024) return `${(n / 1024).toFixed(1)} Kio`
  return `${n} o`
}

const sum = (c: Candidate[]) => c.reduce((s, x) => s + x.bytes, 0)

async function main() {
  // Imported after dotenv: lib/db reads DATABASE_URL when it is first loaded.
  const { getDB } = await import("../lib/db")
  const { getClient, resolveS3 } = await import("../lib/storage")
  const { mediaDir } = await import("../lib/media")
  const { collectReferences, s3StoredName, verdict } = await import("../lib/storage-refs")

  const db = await getDB()
  const { config: cfg, source } = await resolveS3()

  /*
    Read the references first, list the storage second.

    A file written between the two would otherwise appear in the listing
    without appearing in the references, and be deleted while a request was
    still on its way to writing the row that points at it. In this order the
    race falls the safe way. The age floor covers the longer gap of the phone
    app, which uploads before it creates the bookmark.
  */
  const { refs, rows } = await collectReferences(db, cfg?.publicBaseUrl ?? null)
  const now = Date.now()
  const tallies: Tally[] = []

  // ── S3 ────────────────────────────────────────────────────────────────
  const s3 = newTally(cfg ? `S3 ${cfg.bucket}/${cfg.prefix ? `${cfg.prefix}/` : ""} (${source === "env" ? "environnement" : "réglages"})` : "S3")
  if (cfg) {
    const client = await getClient(cfg)
    const { ListObjectsV2Command } = await import("@aws-sdk/client-s3")
    let token: string | undefined
    do {
      const page = await client.send(
        new ListObjectsV2Command({
          Bucket: cfg.bucket,
          // Only our own prefix: the bucket may not be ours alone.
          Prefix: cfg.prefix ? `${cfg.prefix}/` : undefined,
          ContinuationToken: token,
        })
      )
      for (const object of page.Contents ?? []) {
        if (!object.Key) continue
        s3.listed++
        const name = s3StoredName(object.Key, cfg.prefix)
        const v = name ? verdict(refs, name, refs.s3Keys.has(object.Key)) : "unrecognised"
        if (v === "unrecognised") s3.unrecognised++
        else if (v === "referenced") s3.referenced++
        else if (v === "kept-by-digest") s3.keptByDigest++
        else if (object.LastModified && now - object.LastModified.getTime() < MIN_AGE_MS) s3.recent++
        else s3.orphans.push({ label: object.Key, bytes: object.Size ?? 0, target: object.Key })
      }
      token = page.IsTruncated ? page.NextContinuationToken : undefined
    } while (token)
    tallies.push(s3)
  }

  // ── Local directories ────────────────────────────────────────────────
  async function sweepDir(place: string, dir: string, exact: Set<string>, temporaries: boolean) {
    const t = newTally(`${place} ${dir}`)
    let names: string[]
    try {
      names = await readdir(dir)
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        tallies.push(t)
        return
      }
      throw err
    }
    for (const name of names) {
      const file = path.join(dir, name)
      const st = await stat(file)
      if (!st.isFile()) continue
      t.listed++
      const age = now - st.mtimeMs
      if (temporaries && name.startsWith(".upload-")) {
        if (age < TEMP_MIN_AGE_MS) t.recent++
        else t.orphans.push({ label: file, bytes: st.size, target: file })
        continue
      }
      const v = verdict(refs, name, exact.has(name))
      if (v === "unrecognised") t.unrecognised++
      else if (v === "referenced") t.referenced++
      else if (v === "kept-by-digest") t.keptByDigest++
      else if (age < MIN_AGE_MS) t.recent++
      else t.orphans.push({ label: file, bytes: st.size, target: file })
    }
    tallies.push(t)
  }

  await sweepDir("Images locales", path.join(process.cwd(), "public", "uploads"), refs.uploads, false)
  await sweepDir("Vidéos", mediaDir(), refs.media, true)

  // ── Report ───────────────────────────────────────────────────────────
  console.log(`${rows} valeurs lues dans la base, ${refs.digests.size} empreintes référencées.`)
  if (!cfg) console.log("S3 : aucun stockage configuré, rien à balayer de ce côté.")
  for (const t of tallies) {
    console.log(
      `\n${t.place}\n` +
        `  ${t.listed} fichiers : ${t.referenced} référencés, ${t.recent} récents (gardés), ` +
        `${t.unrecognised} au nom non reconnu (ignorés), ${t.orphans.length} orphelins — ${sum(t.orphans)} octets (${formatBytes(sum(t.orphans))})`
    )
    if (t.keptByDigest > 0) {
      console.log(
        `  ${t.keptByDigest} gardés parce que leur empreinte est citée ailleurs dans la base ` +
          `sans pointer exactement ici (ancienne adresse publique, autre préfixe ?).`
      )
    }
    for (const o of t.orphans) console.log(`  ${APPLY ? "supprime" : "supprimerait"} ${o.label} (${o.bytes} octets)`)
  }

  const all = tallies.flatMap((t) => t.orphans)
  const total = sum(all)
  console.log(`\nTotal : ${all.length} orphelins, ${total} octets (${formatBytes(total)}).`)

  if (!APPLY) {
    if (all.length > 0) console.log("Rien n'a été supprimé. Relance avec --apply pour appliquer.")
    await db.destroy()
    return
  }

  // ── Delete ───────────────────────────────────────────────────────────
  let deleted = 0
  let freed = 0
  if (cfg && s3.orphans.length > 0) {
    const client = await getClient(cfg)
    const { DeleteObjectsCommand } = await import("@aws-sdk/client-s3")
    for (let i = 0; i < s3.orphans.length; i += DELETE_BATCH) {
      const batch = s3.orphans.slice(i, i + DELETE_BATCH)
      const res = await client.send(
        new DeleteObjectsCommand({
          Bucket: cfg.bucket,
          Delete: { Objects: batch.map((o) => ({ Key: o.target })), Quiet: true },
        })
      )
      const failed = new Set((res.Errors ?? []).map((e) => e.Key))
      for (const err of res.Errors ?? []) console.error(`  échec ${err.Key}: ${err.Message}`)
      for (const o of batch) {
        if (failed.has(o.target)) continue
        deleted++
        freed += o.bytes
      }
    }
  }
  for (const t of tallies) {
    if (t === s3) continue
    for (const o of t.orphans) {
      try {
        await unlink(o.target)
        deleted++
        freed += o.bytes
      } catch (err) {
        console.error(`  échec ${o.target}: ${err instanceof Error ? err.message : err}`)
      }
    }
  }

  console.log(`${deleted} fichiers supprimés, ${freed} octets libérés (${formatBytes(freed)}).`)
  await db.destroy()
  if (deleted < all.length) process.exitCode = 1
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
