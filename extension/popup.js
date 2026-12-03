/* global chrome, Muninn */
/**
 * The toolbar panel: reads the active tab (activeTab + scripting, injected
 * only when the panel opens), shows the same choices as the site's capture
 * window, and saves through /api/capture.
 *
 * Everything from the page or the server is put in the DOM as text
 * (textContent, attributes), never as HTML.
 */
;(function () {
  var $ = function (id) {
    return document.getElementById(id)
  }
  var page = null
  var cfg = null
  var ctx = null
  var chosen = []
  var tagNames = []
  var collectionIds = []
  var listIds = []
  var duplicateOf = null

  function el(tag, attrs, text) {
    var e = document.createElement(tag)
    Object.keys(attrs || {}).forEach(function (k) {
      e.setAttribute(k, attrs[k])
    })
    if (text) e.textContent = text
    return e
  }

  /** A whole-panel message (not configured, expired, unreadable page, done). */
  function showState(text, actionLabel, action) {
    $("form").hidden = true
    $("state").hidden = false
    $("state-text").textContent = text
    var b = $("state-action")
    b.hidden = !actionLabel
    if (actionLabel) {
      b.textContent = actionLabel
      b.onclick = action
    }
  }

  function showError(message) {
    $("error").hidden = !message
    $("error").textContent = message || ""
  }

  /** Emoji icons only: "lucide:…" names need the site's icon sets. */
  function icon(value) {
    return value && value.indexOf(":") === -1 ? value + " " : ""
  }

  function toggle(arr, id) {
    var i = arr.indexOf(id)
    if (i === -1) arr.push(id)
    else arr.splice(i, 1)
  }

  function chip(label, pressed, onClick) {
    var b = el("button", { type: "button", class: "chip raised", "aria-pressed": String(pressed) })
    b.textContent = label
    if (pressed) b.appendChild(el("span", { class: "x" }, " ✕"))
    b.addEventListener("click", onClick)
    return b
  }

  /** The page's video files that were read, as { url, poster, frame }. */
  function pageVideos() {
    return page.videos || []
  }

  function renderImages() {
    var grid = $("grid")
    grid.textContent = ""
    var videos = pageVideos()
    var total = page.images.length + videos.length
    $("images-block").hidden = total === 0
    $("media-label").textContent = videos.length ? "Médias " : "Images "
    $("count").textContent = chosen.length + " / " + total
    $("media-hint").textContent = videos.length
      ? "Une plume par média coché, avec les mêmes tags, collections et listes. Une vidéo cochée est copiée par ton Muninn (2 Go au plus)."
      : "Une plume par image cochée, avec les mêmes tags, collections et listes."
    // The videos first: the poster (or the frame read on the page, or a dark
    // tile) with the play badge of a video plume's card.
    videos.forEach(function (v) {
      var on = chosen.indexOf(v.url) !== -1
      var b = el("button", { type: "button", class: "tile video", "aria-pressed": String(on), title: v.url, "aria-label": "Vidéo" })
      var still = v.poster || v.frame
      if (still) {
        var img = el("img", { src: still, alt: "", referrerpolicy: "no-referrer" })
        img.addEventListener("error", function () {
          img.remove()
        })
        b.appendChild(img)
      }
      b.appendChild(el("span", { class: "play", "aria-hidden": "true" }))
      if (on) b.appendChild(el("span", { class: "tick" }, "✓"))
      b.addEventListener("click", function () {
        toggle(chosen, v.url)
        showError("")
        renderImages()
      })
      grid.appendChild(b)
    })
    page.images.forEach(function (src) {
      var on = chosen.indexOf(src) !== -1
      var b = el("button", { type: "button", class: "tile", "aria-pressed": String(on), title: src, "aria-label": on ? "Retirer cette image" : "Garder cette image" })
      var img = el("img", { src: src, alt: "", referrerpolicy: "no-referrer" })
      img.addEventListener("error", function () {
        // An image the browser cannot show is not worth offering.
        page.images = page.images.filter(function (s) {
          return s !== src
        })
        chosen = chosen.filter(function (s) {
          return s !== src
        })
        renderImages()
      })
      b.appendChild(img)
      if (on) b.appendChild(el("span", { class: "tick" }, "✓"))
      b.addEventListener("click", function () {
        toggle(chosen, src)
        showError("")
        renderImages()
      })
      grid.appendChild(b)
    })
  }

  function renderTags() {
    var box = $("tags")
    box.textContent = ""
    tagNames.forEach(function (name) {
      box.appendChild(
        chip("#" + name, true, function () {
          tagNames = tagNames.filter(function (n) {
            return n !== name
          })
          renderTags()
        })
      )
    })
  }

  function addTag(name) {
    var v = String(name || $("tag-input").value).trim()
    if (v && tagNames.indexOf(v) === -1) tagNames.push(v)
    $("tag-input").value = ""
    $("suggest").hidden = true
    renderTags()
  }

  function renderSuggestions() {
    var q = $("tag-input").value.trim().toLowerCase()
    var box = $("suggest")
    box.textContent = ""
    var found = q
      ? ctx.tags.filter(function (t) {
          return t.name.toLowerCase().indexOf(q) !== -1 && tagNames.indexOf(t.name) === -1
        }).slice(0, 6)
      : []
    found.forEach(function (t) {
      var b = el("button", { type: "button" }, "#" + t.name)
      b.addEventListener("click", function () {
        addTag(t.name)
      })
      box.appendChild(b)
    })
    box.hidden = found.length === 0
  }

  function renderPickers() {
    $("collections").textContent = ""
    ctx.collections.forEach(function (c) {
      $("collections").appendChild(
        chip(icon(c.icon) + c.name, collectionIds.indexOf(c.id) !== -1, function () {
          toggle(collectionIds, c.id)
          renderPickers()
        })
      )
    })
    $("lists").textContent = ""
    ctx.lists.forEach(function (l) {
      $("lists").appendChild(
        chip(icon(l.icon) + l.name + (l.owner ? " · @" + l.owner.username : ""), listIds.indexOf(l.id) !== -1, function () {
          toggle(listIds, l.id)
          renderPickers()
          renderDuplicate()
        })
      )
    })
    $("collections-block").hidden = ctx.collections.length === 0
    $("lists-block").hidden = ctx.lists.length === 0
  }

  function renderDuplicate() {
    $("dup").hidden = !duplicateOf
    $("save").disabled = !!duplicateOf || !ctx
    if (!duplicateOf) return
    $("dup-text").textContent = listIds.length
      ? "Ce lien y est déjà : tu peux l'ajouter aux listes choisies."
      : "Ce lien y est déjà. Choisis des listes plus bas pour l'y ajouter."
    $("dup-lists").hidden = listIds.length === 0
    $("dup-lists").textContent = listIds.length > 1 ? "L'ajouter aux listes" : "L'ajouter à la liste"
  }

  /** Saved: a tick, and why a video was kept as a link only, if one was. */
  function done(text, notices) {
    showState("")
    $("state").textContent = ""
    $("state").appendChild(el("div", { class: "done" }, "✓"))
    $("state").appendChild(el("p", { style: "margin:0;font-weight:700", role: "status" }, text))
    ;(notices || []).forEach(function (n) {
      $("state").appendChild(el("p", { class: "hint", style: "margin:8px 0 0" }, String(n)))
    })
    setTimeout(function () {
      window.close()
    }, notices && notices.length ? 6000 : 900)
  }

  async function save(addExistingToLists) {
    var title = $("title").value.trim()
    if (!title) return showError("Le titre est obligatoire")
    $("save").disabled = true
    $("dup-lists").disabled = true
    showError("")
    $("save").textContent = "Enregistrement…"
    try {
      var pending = $("tag-input").value.trim()
      var videos = pageVideos().filter(function (v) {
        return chosen.indexOf(v.url) !== -1
      })
      var images = chosen.filter(function (u) {
        return !videos.some(function (v) {
          return v.url === u
        })
      })
      if (videos.length) $("save").textContent = "Copie de la vidéo…"
      var result = await Muninn.capture(
        { url: page.url, title: title, description: page.description },
        images,
        {
          tags: pending ? tagNames.concat([pending]) : tagNames,
          collectionIds: collectionIds,
          listIds: listIds,
          addExistingToLists: !!addExistingToLists,
        },
        videos
      )
      if (result.status === 409) {
        duplicateOf = result.body.bookmarkId
        renderDuplicate()
        return
      }
      var n = (result.body.bookmarks || []).length
      done(
        result.body.duplicate ? (listIds.length > 1 ? "Ajoutée aux listes" : "Ajoutée à la liste") : n > 1 ? n + " plumes enregistrées" : "Plume enregistrée",
        result.body.videoNotices || []
      )
    } catch (e) {
      if (e.status === 401) return showState("Connexion expirée. Reconnecte l'extension à ton Muninn.", "Ouvrir les options", openOptions)
      showError(e.message)
    } finally {
      $("save").textContent = "Enregistrer"
      $("dup-lists").disabled = false
      renderDuplicate()
    }
  }

  function openOptions() {
    chrome.runtime.openOptionsPage()
    window.close()
  }

  /** The tab to read: the active one, or ?tabId= when the panel is opened as a page (tests). */
  async function targetTab() {
    var id = Number(new URLSearchParams(location.search).get("tabId"))
    if (id) return chrome.tabs.get(id)
    var tabs = await chrome.tabs.query({ active: true, currentWindow: true })
    return tabs[0]
  }

  async function readTab(tab) {
    try {
      var results = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: self.muninnReadPage })
      var r = results && results[0] && results[0].result
      if (r && r.url) return r
    } catch {
      // Browser pages, the extension store, PDFs: nothing can be injected.
    }
    return /^https?:/.test(tab.url || "") ? { url: tab.url, title: tab.title || "", description: "", images: [], videos: [] } : null
  }

  async function start() {
    cfg = await Muninn.getConfig()
    if (!cfg.server || !cfg.token) return showState("Connecte l'extension à ton serveur Muninn pour enregistrer.", "Ouvrir les options", openOptions)

    var tab = await targetTab()
    page = tab ? await readTab(tab) : null
    if (!page) return showState("Cette page ne peut pas être enregistrée (page du navigateur ou du magasin d'extensions).")

    try {
      $("host").textContent = "depuis " + new URL(page.url).hostname.replace(/^www\./, "")
    } catch {
      $("host").textContent = ""
    }
    $("form").hidden = false
    $("title").value = page.title || new URL(page.url).hostname
    $("url").textContent = page.url
    $("url").title = page.url
    chosen = page.images.slice(0, 1)
    renderImages()

    try {
      ctx = await Muninn.context(page.url)
    } catch (e) {
      if (e.status === 401) return showState("Connexion expirée. Reconnecte l'extension à ton Muninn.", "Ouvrir les options", openOptions)
      $("loading").textContent = e.message
      $("loading").className = "error"
      return
    }
    $("loading").hidden = true
    $("tags-block").hidden = false
    renderPickers()
    if (ctx.existing) duplicateOf = ctx.existing.id
    renderDuplicate()
  }

  $("form").addEventListener("submit", function (e) {
    e.preventDefault()
    save(false)
  })
  $("cancel").addEventListener("click", function () {
    window.close()
  })
  $("all").addEventListener("click", function () {
    chosen = pageVideos()
      .map(function (v) {
        return v.url
      })
      .concat(page.images)
    renderImages()
  })
  $("none").addEventListener("click", function () {
    chosen = []
    renderImages()
  })
  $("tag-input").addEventListener("input", renderSuggestions)
  $("tag-input").addEventListener("keydown", function (e) {
    if (e.key === "Enter") {
      e.preventDefault()
      addTag()
    }
  })
  $("tag-add").addEventListener("click", function () {
    addTag()
  })
  $("dup-lists").addEventListener("click", function () {
    save(true)
  })
  $("dup-open").addEventListener("click", function () {
    chrome.tabs.create({ url: cfg.server + "/bookmark/" + duplicateOf })
  })

  start()
})()
