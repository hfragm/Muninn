/*
  A failure counter for the sign-in form, kept in the server's memory.

  Muninn had one account when this was written, and until this file existed, nothing anywhere counted
  wrong passwords. proxy.ts has to wave /api/auth through unauthenticated, the
  sign-in endpoint cannot require a session, so /api/auth/callback/credentials
  accepted as many guesses per second as the network could carry. A password
  strong enough for a human typing it into a form is not strong enough for a
  script trying a wordlist against it all night.

  Be clear about what this is not, because a security control that is trusted
  further than it deserves is worse than none:

  - It is not persistent. The counters live in a Map inside the process, so a
    restart forgives every lockout. Anyone who can make the app restart at will
    can reset the delay at will, though anyone with that power already has a
    bigger lever than the login form.
  - It is not shared between processes. Two containers behind a load balancer,
    or a process manager running several workers, each throttle only what they
    personally saw, so an attacker gets one allowance per process. Limiting that
    survives restarts and replicas needs shared state, Postgres is already
    here, Redis would suit it better, and that is a deliberate non-goal: this
    file stays dependency-free, and a self-hosted single-user instance is nearly
    always exactly one process.
  - It is not a defence against a distributed attack. The key is the client
    address, so a thousand addresses buy a thousand allowances.

  What it does stop is the attack that actually reaches self-hosted apps: one
  host hammering one endpoint, unattended.
*/

/** Guesses allowed before any delay applies at all. */
const FREE_ATTEMPTS = 5
/** Delay imposed by the first failure past the allowance; each one after doubles it. */
const BASE_DELAY_MS = 30_000
/** Ceiling on that doubling. */
const MAX_DELAY_MS = 15 * 60_000
/** A client that has stopped failing for this long starts over with a clean count. */
const FORGET_AFTER_MS = 60 * 60_000
/** Hard ceiling on tracked clients, see the note on spoofed addresses below. */
const MAX_TRACKED_CLIENTS = 1_000

type Attempt = {
  failures: number
  /** Epoch milliseconds until which this client is refused, or 0. */
  blockedUntil: number
  /** Epoch milliseconds of the last failure, for expiry and eviction order. */
  touchedAt: number
}

const attempts = new Map<string, Attempt>()

/**
 * The client address as seen through whatever sits in front of the app.
 *
 * auth.ts sets trustHost:true, so this deployment already trusts the reverse
 * proxy's forwarding headers to derive its own URLs; reading the client from
 * the same headers keeps one trust model instead of inventing a second. The
 * first entry of X-Forwarded-For is the address recorded by the hop nearest the
 * client.
 *
 * Exposed straight to the internet with nothing in front, those headers are
 * written by the attacker, and every spoofed value looks like a brand new
 * client, the delay is escaped. That case cannot be fixed from here, but it
 * must not become unbounded memory growth either, hence MAX_TRACKED_CLIENTS.
 *
 * With no forwarding header at all, everything shares one bucket. For a
 * single-account app that trade is right: "nobody signs in for thirty seconds
 * because somebody is guessing" beats "everybody guesses freely".
 */
export function loginClientKey(request: Request): string {
  // The last entry is the one our own reverse proxy (Traefik) appended; the
  // first is whatever the client chose to send, so never key on it.
  const forwarded = request.headers.get("x-forwarded-for")?.split(",").map((s) => s.trim()).filter(Boolean).pop()
  if (forwarded) return forwarded
  const real = request.headers.get("x-real-ip")?.trim()
  if (real) return real
  return "unknown-client"
}

/** Milliseconds this client must still wait before a guess is even looked at, or 0. */
export function loginLockoutRemaining(key: string): number {
  const attempt = attempts.get(key)
  if (!attempt) return 0
  const remaining = attempt.blockedUntil - Date.now()
  return remaining > 0 ? remaining : 0
}

/** Counts one wrong answer and returns the delay it just earned, in milliseconds. */
export function recordLoginFailure(key: string): number {
  const now = Date.now()
  prune(now)

  const previous = attempts.get(key)
  const carried = previous && now - previous.touchedAt < FORGET_AFTER_MS ? previous.failures : 0
  const failures = carried + 1
  const past = failures - FREE_ATTEMPTS
  /*
    2 ** past goes to Infinity long before it goes wrong; Math.min turns that
    into the ceiling rather than into a NaN or a negative deadline.
  */
  const delay = past > 0 ? Math.min(BASE_DELAY_MS * 2 ** (past - 1), MAX_DELAY_MS) : 0

  /*
    Delete before setting: a Map keeps insertion order, and re-setting an
    existing key does not refresh it. Removing it first makes the iteration
    order "least recently failed first", which is what the eviction in prune()
    assumes when the table is full.
  */
  attempts.delete(key)
  attempts.set(key, { failures, blockedUntil: now + delay, touchedAt: now })
  return delay
}

/** Wipes a client's record after a successful sign-in. */
export function forgetLoginFailures(key: string): void {
  attempts.delete(key)
}

function prune(now: number): void {
  for (const [key, attempt] of attempts) {
    if (attempt.blockedUntil <= now && now - attempt.touchedAt >= FORGET_AFTER_MS) {
      attempts.delete(key)
    }
  }
  while (attempts.size >= MAX_TRACKED_CLIENTS) {
    const oldest = attempts.keys().next()
    if (oldest.done) break
    attempts.delete(oldest.value)
  }
}

/**
 * The keys one sign-in attempt counts against: the client address, and the
 * account it targets, so neither one host nor many hosts on one account get
 * unlimited guesses.
 */
export function loginKeys(request: Request | undefined, email: unknown): string[] {
  const keys = [`ip:${request ? loginClientKey(request) : "unknown-client"}`]
  if (typeof email === "string" && email.trim()) keys.push(`account:${email.trim().toLowerCase()}`)
  return keys
}

/** Milliseconds before any of these keys may try again, 0 when free. */
export function lockoutRemaining(keys: string[]): number {
  return Math.max(0, ...keys.map(loginLockoutRemaining))
}
