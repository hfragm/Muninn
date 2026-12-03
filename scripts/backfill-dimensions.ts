/**
 * Record the size of every plume image that has none yet: plumes saved before
 * sizes were recorded, or by a client that does not send them.
 *
 *   npm run backfill:dimensions
 *
 * The server does the same in the background (shortly after it starts, then
 * every quarter of an hour), so this is only for doing it now, from a shell.
 * Safe to re-run: measured rows are skipped, unreadable ones are parked at
 * 0×0 and not read again.
 */
import "reflect-metadata"
import { config } from "dotenv"

config({ path: ".env.local" })
config()

async function main() {
  // Imported after dotenv: lib/db reads DATABASE_URL when it is first loaded.
  const { getDB } = await import("../lib/db")
  const { fillImageDimensions } = await import("../lib/image-dimensions")
  const db = await getDB()
  const r = await fillImageDimensions(db, { log: (line) => console.log(line) })
  console.log(`\nmeasured: ${r.measured}   unreadable (parked 0×0): ${r.parked}   retry later: ${r.deferred}`)
  await db.destroy()
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
