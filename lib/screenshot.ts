import { BROWSER_HEADERS } from "./fetch-meta"
import { assertPublicUrl, readCapped } from "./safe-fetch"

/**
 * Full-page rendering, kept pluggable on purpose.
 *
 * Taking a screenshot needs a real browser, and bundling Chromium would add
 * roughly 300 MB to an image that otherwise doesn't need it. So the renderer is
 * chosen at runtime:
 *
 *   off        (default) — snapshots disabled
 *   http       — POST to an external service; one docker-compose line, our image
 *                stays slim. Speaks the Browserless /screenshot API shape, which
 *                most self-hostable renderers implement.
 *   playwright — use a locally installed `playwright` package. Not a dependency;
 *                install it yourself if you want in-process rendering.
 *
 * Configured with SCREENSHOT_MODE / SCREENSHOT_ENDPOINT / SCREENSHOT_TOKEN.
 */

export type ScreenshotMode = "off" | "http" | "playwright"

/** Capture viewport width. Height is unbounded — these are full-page captures. */
const VIEWPORT_WIDTH = 1280
const VIEWPORT_HEIGHT = 900
const TIMEOUT_MS = 45_000

export interface ScreenshotResult {
  buffer: Buffer
  mimeType: string
}

export function screenshotMode(): ScreenshotMode {
  const raw = (process.env.SCREENSHOT_MODE ?? "").toLowerCase().trim()
  if (raw === "http") return process.env.SCREENSHOT_ENDPOINT ? "http" : "off"
  if (raw === "playwright") return "playwright"
  return "off"
}

export const snapshotsEnabled = () => screenshotMode() !== "off"

/** Why snapshots are unavailable, for the settings UI. Null when they work. */
export function snapshotUnavailableReason(): string | null {
  const raw = (process.env.SCREENSHOT_MODE ?? "").toLowerCase().trim()
  if (!raw || raw === "off") {
    return "SCREENSHOT_MODE n'est pas défini. Mets « http » avec SCREENSHOT_ENDPOINT, ou « playwright »."
  }
  if (raw === "http" && !process.env.SCREENSHOT_ENDPOINT) {
    return "SCREENSHOT_MODE=http mais SCREENSHOT_ENDPOINT est vide."
  }
  if (raw !== "http" && raw !== "playwright") {
    return `SCREENSHOT_MODE=« ${raw} » est inconnu. Valeurs acceptées : off, http, playwright.`
  }
  return null
}

/** A full-page capture of a long page is big, but not this big. */
const MAX_SCREENSHOT_BYTES = 25 * 1024 * 1024

async function captureViaHttp(url: string): Promise<ScreenshotResult> {
  const endpoint = process.env.SCREENSHOT_ENDPOINT!
  const token = process.env.SCREENSHOT_TOKEN

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      url,
      options: {
        fullPage: true,
        type: "webp",
        quality: 80,
      },
      // Browserless honours these; renderers that don't will ignore them.
      viewport: { width: VIEWPORT_WIDTH, height: VIEWPORT_HEIGHT },
      gotoOptions: { waitUntil: "networkidle2", timeout: TIMEOUT_MS },
      setExtraHTTPHeaders: { "Accept-Language": BROWSER_HEADERS["Accept-Language"] },
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS + 5_000),
  })

  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 200)
    throw new Error(`screenshot service ${res.status}: ${detail}`)
  }

  const mimeType = res.headers.get("content-type") ?? "image/webp"
  if (!mimeType.startsWith("image/")) {
    throw new Error(`screenshot service returned ${mimeType}, expected an image`)
  }

  const buffer = await readCapped(res, MAX_SCREENSHOT_BYTES, "La capture")
  if (buffer.byteLength === 0) throw new Error("screenshot service returned an empty body")
  return { buffer, mimeType }
}

/**
 * Structural shape of the slice of Playwright we use. Declared locally rather
 * than imported: `playwright` is an optional runtime dependency, so its types
 * are not installed and `typeof import("playwright")` would fail to compile.
 */
interface PlaywrightChromium {
  launch(options?: { args?: string[] }): Promise<{
    newPage(options?: {
      viewport?: { width: number; height: number }
      locale?: string
    }): Promise<{
      goto(url: string, options?: { waitUntil?: string; timeout?: number }): Promise<unknown>
      screenshot(options?: { fullPage?: boolean; type?: string }): Promise<Buffer | Uint8Array>
    }>
    close(): Promise<void>
  }>
}

async function captureViaPlaywright(url: string): Promise<ScreenshotResult> {
  let chromium: PlaywrightChromium
  try {
    // Resolved through a variable so bundlers don't try to trace the optional module.
    const modulePath = "playwright"
    ;({ chromium } = (await import(modulePath)) as { chromium: PlaywrightChromium })
  } catch {
    throw new Error(
      "SCREENSHOT_MODE=playwright but the `playwright` package is not installed. " +
        "Run `npm i playwright && npx playwright install chromium`, or use SCREENSHOT_MODE=http."
    )
  }

  const browser = await chromium.launch({ args: ["--no-sandbox"] })
  try {
    const page = await browser.newPage({
      viewport: { width: VIEWPORT_WIDTH, height: VIEWPORT_HEIGHT },
      locale: "fr-FR",
    })
    await page.goto(url, { waitUntil: "networkidle", timeout: TIMEOUT_MS })
    const buffer = await page.screenshot({ fullPage: true, type: "png" })
    return { buffer: Buffer.from(buffer), mimeType: "image/png" }
  } finally {
    // Always tear the browser down; a leaked Chromium is 100+ MB of RSS.
    await browser.close().catch(() => {})
  }
}

/**
 * Render a URL to an image. Throws with a readable message when unavailable or
 * when the render fails — callers decide whether that's fatal.
 */
export async function captureScreenshot(url: string): Promise<ScreenshotResult> {
  // The renderer dials whatever it is given, from inside our network: refuse internal addresses first.
  await assertPublicUrl(url)
  const mode = screenshotMode()
  if (mode === "off") {
    throw new Error(snapshotUnavailableReason() ?? "snapshots are disabled")
  }
  // Refuse anything that isn't a normal web URL — this drives a real browser.
  const parsed = new URL(url)
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`refusing to render ${parsed.protocol} URL`)
  }

  return mode === "http" ? captureViaHttp(url) : captureViaPlaywright(url)
}
