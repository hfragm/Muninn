/* global self */
/**
 * Read the page the way the « + Muninn » bookmarklet does (lib/bookmarklet.ts
 * on the server side): link, title, description, the images worth keeping,
 * best first, and the video files (og:video, each <video> as played), with
 * their poster — or, when the page gives none, a frame of the video read
 * here (a small JPEG data: URL), when the browser lets the page read it.
 *
 * Injected into the tab with chrome.scripting.executeScript({ func }), which
 * serialises the function's source: it must stay self-contained — no closure
 * over anything outside its own body.
 */
function muninnReadPage() {
  var d = document
  var L = location
  var seen = {}
  var out = []

  function abs(u) {
    if (!u) return ""
    try {
      u = new URL(String(u).trim(), L.href)
    } catch {
      return ""
    }
    return /^https?:$/.test(u.protocol) && u.href.length < 2048 ? u.href : ""
  }
  function add(u) {
    u = abs(u)
    if (u && !seen[u] && out.length < 40) {
      seen[u] = 1
      out.push(u)
    }
  }
  function meta(s) {
    var e = d.querySelector(s)
    return e ? e.getAttribute("content") || e.getAttribute("href") || "" : ""
  }
  // The largest candidate of a srcset ("a.jpg 400w, b.jpg 800w" → b.jpg).
  function best(set) {
    var b = ""
    var bw = -1
    String(set || "")
      .split(/,\s+/)
      .forEach(function (p) {
        var t = p.trim().split(/\s+/)
        var w = parseFloat(t[1]) || 1
        if (t[0] && w > bw) {
          bw = w
          b = t[0]
        }
      })
    return b
  }

  // What the page declares as its picture, most deliberate first.
  ;[
    'meta[property="og:image:secure_url"]',
    'meta[property="og:image"]',
    'meta[name="og:image"]',
    'meta[name="twitter:image"]',
    'meta[name="twitter:image:src"]',
    'link[rel="image_src"]',
  ].forEach(function (s) {
    add(meta(s))
  })

  // Then the page's own images, largest first. Lazy-loaded ones keep their
  // real address in data-* until scrolled to; icons and trackers are too small.
  ;[].slice
    .call(d.images)
    .map(function (i) {
      var r = i.getBoundingClientRect()
      var w = Math.max(i.naturalWidth || 0, r.width, +i.getAttribute("width") || 0)
      var h = Math.max(i.naturalHeight || 0, r.height, +i.getAttribute("height") || 0)
      var lazy =
        i.getAttribute("data-src") ||
        i.getAttribute("data-lazy-src") ||
        i.getAttribute("data-original") ||
        best(i.getAttribute("data-srcset"))
      var src = i.getAttribute("src") || ""
      var u =
        !src || /^data:/.test(src) || (!i.naturalWidth && lazy)
          ? lazy || best(i.getAttribute("srcset"))
          : best(i.getAttribute("srcset")) || i.currentSrc || src
      return { u: u, a: w >= 120 && h >= 120 ? w * h : (!w || !h) && lazy ? 1 : 0 }
    })
    .filter(function (x) {
      return x.u && x.a > 0 && !/^data:/.test(x.u)
    })
    .sort(function (a, b) {
      return b.a - a.a
    })
    .forEach(function (x) {
      add(x.u)
    })

  // Videos: files only. A blob: or data: source (a player fed by script, as
  // YouTube's), an HLS/DASH playlist or a tiny player has no file to hand over.
  var vids = []
  var vseen = {}
  function frame(v) {
    // A still of what is on screen, for a video the page gives no poster.
    // Throws (tainted canvas) when the file comes from another site without
    // CORS: then there is none, and the server keeps the video without one.
    try {
      if (v.readyState < 2 || !v.videoWidth) return null
      var sc = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight))
      var cv = d.createElement("canvas")
      cv.width = Math.round(v.videoWidth * sc)
      cv.height = Math.round(v.videoHeight * sc)
      cv.getContext("2d").drawImage(v, 0, 0, cv.width, cv.height)
      return cv.toDataURL("image/jpeg", 0.85)
    } catch {
      return null
    }
  }
  function addVideo(u, poster, el) {
    u = abs(u)
    if (!u || vseen[u] || vids.length >= 10 || /\.(m3u8|mpd)(\?|$)/i.test(u)) return
    vseen[u] = 1
    var p = abs(poster) || null
    vids.push({ url: u, poster: p, frame: !p && el ? frame(el) : null })
  }
  var ogType = meta('meta[property="og:video:type"]')
  if (!ogType || (/^video\//i.test(ogType) && !/mpegurl|dash/i.test(ogType))) {
    ;['meta[property="og:video:secure_url"]', 'meta[property="og:video:url"]', 'meta[property="og:video"]'].forEach(function (s) {
      var u = meta(s)
      if (u && (ogType || /\.(mp4|m4v|webm|mov|3gp)(\?|$)/i.test(u))) addVideo(u, meta('meta[property="og:image"]'), null)
    })
  }
  ;[].slice.call(d.querySelectorAll("video")).forEach(function (v) {
    var r = v.getBoundingClientRect()
    if (r.width && r.width < 120) return
    var s = v.currentSrc || v.getAttribute("src") || ""
    if (!s || /^blob:/.test(s)) {
      var o = v.querySelector("source[src]")
      s = o ? o.getAttribute("src") : ""
    }
    if (s && !/^(blob|data):/.test(s)) addVideo(s, v.getAttribute("poster"), v)
  })

  // The canonical link when it stays on this site; elsewhere it is often the home page.
  var c = abs(meta('link[rel="canonical"]'))
  var url = L.href
  try {
    if (c && new URL(c).hostname === L.hostname) url = c
  } catch {
    // keep the address bar
  }
  return {
    url: url,
    title: meta('meta[property="og:title"]') || d.title || "",
    description: meta('meta[property="og:description"]') || meta('meta[name="description"]') || "",
    images: out,
    videos: vids,
  }
}

self.muninnReadPage = muninnReadPage
