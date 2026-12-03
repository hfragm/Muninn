/* global self, chrome */
/**
 * Everything the popup, the options page and the background share: settings,
 * calls to the Muninn server, and sending a capture with its images.
 *
 * Plain script (no modules, no build step): loaded with <script> in the pages,
 * importScripts() in Chrome's service worker, and listed in the manifest's
 * background scripts on Firefox. It hangs one object on `self.Muninn`.
 *
 * Stored in chrome.storage.local: { server, token, username, expiresAt }.
 * Never the password: it is sent once to /api/mobile/token and forgotten.
 */
;(function () {
  var MAX_IMAGE_BYTES = 10 * 1024 * 1024
  var MAX_IMAGES = 20
  var MAX_VIDEOS = 5
  /** Mirrors MAX_FILES in lib/capture.ts: files in one capture. */
  var MAX_FILES = 10

  /** "muninn.example.org" or "https://muninn.example.org/" → "https://muninn.example.org". */
  function normalizeServer(raw) {
    var v = String(raw || "").trim()
    if (!v) return null
    if (!/^https?:\/\//i.test(v)) v = "https://" + v
    try {
      var u = new URL(v)
      if (u.protocol !== "https:" && u.protocol !== "http:") return null
      return (u.origin + u.pathname).replace(/\/+$/, "")
    } catch {
      return null
    }
  }

  function getConfig() {
    return chrome.storage.local.get(["server", "token", "username", "expiresAt"])
  }

  class ApiError extends Error {
    constructor(message, status, body) {
      super(message)
      this.status = status
      this.body = body || {}
    }
  }

  /** A call to the server with the stored token. Rejects with ApiError. */
  async function api(path, init) {
    var cfg = await getConfig()
    if (!cfg.server || !cfg.token) throw new ApiError("Extension non connectée", 401)
    var headers = Object.assign({}, (init && init.headers) || {}, { Authorization: "Bearer " + cfg.token })
    var res
    try {
      // credentials "omit": the token is the only proof sent, never a cookie.
      res = await fetch(cfg.server + path, Object.assign({}, init, { headers: headers, credentials: "omit" }))
    } catch {
      throw new ApiError("Serveur injoignable (" + cfg.server + ")", 0)
    }
    var body = await res.json().catch(function () {
      return {}
    })
    if (!res.ok && res.status !== 409) throw new ApiError(body.error || "Erreur " + res.status, res.status, body)
    return { status: res.status, body: body }
  }

  async function login(serverInput, email, password) {
    var server = normalizeServer(serverInput)
    if (!server) throw new ApiError("Adresse du serveur invalide", 0)
    var res
    try {
      res = await fetch(server + "/api/mobile/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email, password: password }),
        credentials: "omit",
      })
    } catch {
      throw new ApiError("Serveur injoignable : vérifie l'adresse (" + server + ")", 0)
    }
    var body = await res.json().catch(function () {
      return {}
    })
    if (!res.ok || !body.token) throw new ApiError(body.error || "Connexion refusée (" + res.status + ")", res.status)
    await chrome.storage.local.set({ server: server, token: body.token, username: body.username || "", expiresAt: body.expiresAt || "" })
    return { server: server, username: body.username }
  }

  function logout() {
    return chrome.storage.local.remove(["token", "username", "expiresAt"])
  }

  /** Pickers and « already there » for a link. */
  function context(url) {
    return api("/api/capture" + (url ? "?url=" + encodeURIComponent(url) : "")).then(function (r) {
      return r.body
    })
  }

  /**
   * Download an image from the extension itself — with the browser's cookies
   * for that site when it has the permission, which is what gets past a shop
   * that answers the server 403. Null when it cannot (no permission and no
   * CORS, not an image, too heavy): the server will try the address instead.
   */
  async function fetchImageBytes(url) {
    if (!/^(https?|data):/i.test(url)) return null
    var attempts = [{ credentials: "include" }, { credentials: "omit" }]
    for (var i = 0; i < attempts.length; i++) {
      try {
        var res = await fetch(url, Object.assign({ cache: "force-cache" }, attempts[i]))
        if (!res.ok) continue
        var type = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase()
        if (type && !type.startsWith("image/") && type !== "application/octet-stream" && type !== "binary/octet-stream") return null
        if (type === "image/svg+xml") return null
        var declared = Number(res.headers.get("content-length") || "0")
        if (declared > MAX_IMAGE_BYTES) return null
        var blob = await res.blob()
        if (!blob.size || blob.size > MAX_IMAGE_BYTES) return null
        return blob
      } catch {
        // CORS refusal or network error: try the next way, then give up.
      }
    }
    return null
  }

  /** A data: URL (a frame read from the page) as a Blob; null if it is not a JPEG/PNG one. */
  function dataUrlBlob(u) {
    var m = /^data:(image\/(?:jpeg|png));base64,(.+)$/.exec(u || "")
    if (!m) return null
    try {
      var bin = atob(m[2])
      var bytes = new Uint8Array(bin.length)
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
      return new Blob([bytes], { type: m[1] })
    } catch {
      return null
    }
  }

  /**
   * Save a page: `page` is { url, title, description }, `images` the chosen
   * addresses (one plume each), `choices` { collectionIds, tagIds, tags,
   * listIds, addExistingToLists }, `videos` the chosen videos as read on the
   * page ({ url, poster, frame }). Each image's bytes are sent when the
   * extension could download them, its address otherwise (and as well, as
   * a fallback for the server).
   *
   * A video is sent by its address only: the server copies the file itself
   * (up to 2 GB, as for a direct link), never through this request. Its
   * poster goes as bytes when the extension can read them — the poster's
   * file, or the frame read on the page — else as an address.
   *
   * Resolves to { status, body }: 201 saved, 200 existing plume added to
   * lists, 409 already there (body.bookmarkId).
   */
  async function capture(page, images, choices, videos) {
    var form = new FormData()
    var entries = []
    var files = 0
    var list = (images || []).slice(0, MAX_IMAGES)
    var downloaded = await Promise.all(list.map(fetchImageBytes))
    list.forEach(function (url, i) {
      var entry = /^https?:/i.test(url) ? { url: url } : {}
      // Past the server's limit, an image goes by its address only (the server downloads it).
      if (downloaded[i] && files < MAX_FILES) {
        var name = "f" + i
        form.append(name, downloaded[i], "image-" + i)
        entry.file = name
        files++
      }
      if (entry.url || entry.file) entries.push(entry)
    })
    var vlist = (videos || []).filter(function (v) {
      return v && /^https?:/i.test(v.url || "")
    }).slice(0, MAX_VIDEOS)
    var posters = await Promise.all(
      vlist.map(function (v) {
        return v.poster ? fetchImageBytes(v.poster) : Promise.resolve(dataUrlBlob(v.frame))
      })
    )
    var ventries = vlist.map(function (v, i) {
      var entry = { url: v.url }
      if (v.poster) entry.poster = v.poster
      if (posters[i] && files < MAX_FILES) {
        var name = "p" + i
        form.append(name, posters[i], "poster-" + i)
        entry.posterFile = name
        files++
      }
      return entry
    })
    var payload = Object.assign(
      { url: page.url, title: page.title || "", description: page.description || "", images: entries, videos: ventries },
      choices || {}
    )
    form.append("payload", JSON.stringify(payload))
    var result = await api("/api/capture", { method: "POST", body: form })
    result.sentBytes = downloaded.filter(Boolean).length
    return result
  }

  self.Muninn = {
    normalizeServer: normalizeServer,
    getConfig: getConfig,
    login: login,
    logout: logout,
    context: context,
    capture: capture,
    fetchImageBytes: fetchImageBytes,
    ApiError: ApiError,
  }
})()
