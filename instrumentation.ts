/**
 * Runs once when the server starts (Next.js instrumentation). Only schedules
 * background work: nothing here is awaited, so the start never waits on the
 * database or on an image.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return
  // `next build` loads this file too: no background work there.
  if (process.env.NEXT_PHASE === "phase-production-build") return
  // Image sizes for plumes saved before they were recorded (lib/image-dimensions.ts).
  const { startDimensionFill } = await import("./lib/image-dimensions")
  startDimensionFill()
  // Pages of imported plumes still to read, after a restart (lib/import-queue.ts).
  const { startImportQueue } = await import("./lib/import-queue")
  startImportQueue()
}
