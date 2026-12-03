import { currentUser, forbidden, unauthorized } from "@/lib/session"
import { getRawS3Config, setStoredS3Config, type StoredS3Config } from "@/lib/settings"
import {
  invalidateS3Cache,
  resolveS3,
  s3SettingsFromEnv,
  testS3Connection,
  type S3Settings,
} from "@/lib/storage"
import { NextResponse } from "next/server"

/**
 * Object storage configuration.
 *
 * Muninn needs an S3-compatible bucket to be useful — without one, images live on
 * the container filesystem and vanish on redeploy. It can be supplied two ways:
 *
 *   1. the S3_* environment block, which always wins, or
 *   2. this endpoint, backed by the `settings` table, for people who would rather
 *      not redeploy to change a bucket.
 *
 * The secret is never returned. Responses carry `hasSecret` instead, and a PUT
 * that omits `secretAccessKey` keeps the stored one — so the form can round-trip
 * without the browser ever holding the credential.
 */

const SECRET_PLACEHOLDER = "__unchanged__"

interface StoragePayload {
  configured: boolean
  source: "env" | "database" | null
  /** True when the env block is present, which makes the DB config unused and the form read-only. */
  lockedByEnv: boolean
  hasSecret: boolean
  endpoint: string
  region: string
  bucket: string
  accessKeyId: string
  publicBaseUrl: string
  /** Effective public base, including the default derived from endpoint + bucket. */
  effectivePublicBaseUrl: string
  prefix: string
  forcePathStyle: boolean
}

function maskedFrom(config: S3Settings | null, stored: Partial<StoredS3Config> | null) {
  const base = config ?? stored
  return {
    endpoint: base?.endpoint ?? "",
    region: base?.region ?? "us-east-1",
    bucket: base?.bucket ?? "",
    accessKeyId: base?.accessKeyId ?? "",
    publicBaseUrl: stored?.publicBaseUrl ?? config?.publicBaseUrl ?? "",
    prefix: base?.prefix ?? "",
    forcePathStyle: base?.forcePathStyle !== false,
  }
}

async function readState(): Promise<StoragePayload> {
  const [{ config, source }, stored] = await Promise.all([resolveS3(), getRawS3Config()])
  const env = s3SettingsFromEnv()

  return {
    configured: config !== null,
    source,
    lockedByEnv: env !== null,
    hasSecret: !!(config?.secretAccessKey || stored?.secretAccessKey),
    effectivePublicBaseUrl: config?.publicBaseUrl ?? "",
    ...maskedFrom(config, stored),
  }
}

export async function GET() {
  const user = await currentUser()
  if (!user) return unauthorized()
  // The bucket serves every account on the server: only the administrator sets it.
  if (user.role !== "admin") return forbidden()
  return NextResponse.json(await readState())
}

function readBody(body: Record<string, unknown>, previousSecret: string | undefined) {
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "")
  const submitted = str(body.secretAccessKey)

  return {
    endpoint: str(body.endpoint),
    region: str(body.region) || "us-east-1",
    bucket: str(body.bucket),
    accessKeyId: str(body.accessKeyId),
    // Empty or placeholder means "leave the stored secret alone".
    secretAccessKey:
      submitted && submitted !== SECRET_PLACEHOLDER ? submitted : (previousSecret ?? ""),
    publicBaseUrl: str(body.publicBaseUrl),
    prefix: str(body.prefix),
    forcePathStyle: body.forcePathStyle !== false,
  }
}

export async function PUT(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()
  // The bucket serves every account on the server: only the administrator sets it.
  if (user.role !== "admin") return forbidden()

  if (s3SettingsFromEnv()) {
    return NextResponse.json(
      { error: "Storage is configured through environment variables and cannot be edited here." },
      { status: 409 }
    )
  }

  const body = await request.json()

  // Clearing: an explicit null wipes the row and turns storage off.
  if (body === null || body?.clear === true) {
    await setStoredS3Config(null)
    invalidateS3Cache()
    return NextResponse.json(await readState())
  }

  const previous = await getRawS3Config()
  const next = readBody(body, previous?.secretAccessKey)

  const missing = (["endpoint", "bucket", "accessKeyId", "secretAccessKey"] as const).filter(
    (k) => !next[k]
  )
  if (missing.length > 0) {
    return NextResponse.json(
      { error: `Champs obligatoires manquants : ${missing.join(", ")}` },
      { status: 400 }
    )
  }

  await setStoredS3Config(next)
  invalidateS3Cache()
  return NextResponse.json(await readState())
}

/**
 * Test a configuration without saving it, so a bad credential never becomes the
 * live setting. Falls back to the stored secret when the form didn't resend one.
 */
export async function POST(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()
  // The bucket serves every account on the server: only the administrator sets it.
  if (user.role !== "admin") return forbidden()

  const body = await request.json().catch(() => ({}))

  // Empty body means "test whatever is currently active".
  if (!body || Object.keys(body).length === 0) {
    const { config } = await resolveS3()
    if (!config) {
      return NextResponse.json({ ok: false, message: "Aucun stockage configuré." })
    }
    return NextResponse.json(await testS3Connection(config))
  }

  const previous = await getRawS3Config()
  const candidate = readBody(body, previous?.secretAccessKey)

  if (!candidate.endpoint || !candidate.bucket || !candidate.accessKeyId || !candidate.secretAccessKey) {
    return NextResponse.json({
      ok: false,
      message: "Renseigne endpoint, bucket, clé d'accès et clé secrète avant de tester.",
    })
  }

  return NextResponse.json(await testS3Connection(candidate))
}
