/**
 * `fetch` + `res.json()`, with the failure actually raised.
 *
 * `fetch` only rejects on a transport error, so every caller written as
 * `const data = await (await fetch(url)).json()` treats a 500 as success and
 * then hands the error body — `{ error: "…" }` — to code expecting a list.
 * The pages that did this set `loading = false` after the parse, so an HTML
 * error page threw inside the effect and the spinner never stopped.
 *
 * Throwing here means a page can have one `catch` and one error state instead
 * of a shape check at every call site.
 */
export async function fetchJson<T>(input: string, init?: RequestInit): Promise<T> {
  const res = await fetch(input, init)
  if (!res.ok) {
    // The body is usually { error: "…" } from our own routes; fall back to the
    // status when it is an upstream HTML page or an empty response.
    let detail = `HTTP ${res.status}`
    try {
      const body = await res.json()
      if (body && typeof body.error === "string") detail = body.error
    } catch {
      // Not JSON. The status is all we have, and it is enough.
    }
    throw new Error(detail)
  }
  return res.json() as Promise<T>
}
