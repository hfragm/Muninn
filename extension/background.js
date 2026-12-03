/* global self, chrome, importScripts */
/**
 * Background: the right-click menu, and saving from it without opening anything.
 *
 * Chrome runs this as a service worker, which loads the shared scripts with
 * importScripts(); Firefox runs it as an event page whose manifest lists them
 * before this file (scripts/extension-zip.mjs writes that manifest).
 */
if (typeof importScripts === "function" && !self.Muninn) importScripts("lib/api.js", "lib/read-page.js")

var MENU_IMAGE = "muninn-save-image"
var MENU_PAGE = "muninn-save-page"
var MENU_LINK = "muninn-save-link"

chrome.runtime.onInstalled.addListener(function (details) {
  chrome.contextMenus.removeAll(function () {
    chrome.contextMenus.create({ id: MENU_IMAGE, title: "Enregistrer l'image dans Muninn", contexts: ["image"] })
    chrome.contextMenus.create({ id: MENU_PAGE, title: "Enregistrer la page dans Muninn", contexts: ["page"] })
    chrome.contextMenus.create({ id: MENU_LINK, title: "Enregistrer le lien dans Muninn", contexts: ["link"] })
  })
  // First install: the extension needs a server before it can do anything.
  if (details.reason === "install") chrome.runtime.openOptionsPage()
})

/** Plume pages to open when a notification is clicked. */
var notificationLinks = {}

function notify(title, message, link) {
  var id = "muninn-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7)
  if (link) notificationLinks[id] = link
  return chrome.notifications.create(id, {
    type: "basic",
    iconUrl: chrome.runtime.getURL("icons/icon-128.png"),
    title: title,
    message: message,
  })
}

chrome.notifications.onClicked.addListener(function (id) {
  var link = notificationLinks[id]
  if (link) chrome.tabs.create({ url: link })
  delete notificationLinks[id]
  chrome.notifications.clear(id)
})

/** What the page says about itself, read in the tab; null on pages that cannot be scripted. */
async function readTab(tab) {
  if (!tab || tab.id === undefined) return null
  try {
    var results = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: self.muninnReadPage })
    return (results && results[0] && results[0].result) || null
  } catch {
    return null
  }
}

/**
 * Save from the menu. Exposed on `self` so it can be called directly (the
 * tests do, since a context menu cannot be clicked by automation).
 */
async function saveFromMenu(info, tab) {
  var cfg = await self.Muninn.getConfig()
  if (!cfg.server || !cfg.token) {
    await notify("Muninn n'est pas configuré", "Indique l'adresse de ton serveur et connecte-toi dans les options de l'extension.")
    chrome.runtime.openOptionsPage()
    return { status: 401 }
  }

  var page
  var images = []
  if (info.menuItemId === MENU_LINK) {
    page = { url: info.linkUrl, title: info.linkText || info.linkUrl, description: "" }
  } else {
    var read = await readTab(tab)
    page = {
      url: (read && read.url) || info.pageUrl || (tab && tab.url),
      title: (read && read.title) || (tab && tab.title) || "",
      description: (read && read.description) || "",
    }
    if (info.menuItemId === MENU_IMAGE) images = [info.srcUrl]
    else if (read && read.images.length) images = [read.images[0]]
  }

  try {
    var result = await self.Muninn.capture(page, images, {})
    var body = result.body
    if (result.status === 409) {
      await notify("Déjà dans ta collection", page.title || page.url, cfg.server + "/bookmark/" + body.bookmarkId)
    } else {
      var what = info.menuItemId === MENU_IMAGE ? "Image enregistrée" : "Plume enregistrée"
      await notify(what, page.title || page.url, cfg.server + "/bookmark/" + body.bookmarkId)
    }
    return result
  } catch (e) {
    var message = e && e.status === 401 ? "Connexion expirée : reconnecte-toi dans les options." : (e && e.message) || "Erreur inconnue"
    await notify("Muninn : rien n'a été enregistré", message)
    return { status: (e && e.status) || 0, error: message }
  }
}
self.saveFromMenu = saveFromMenu
self.MENU = { image: MENU_IMAGE, page: MENU_PAGE, link: MENU_LINK }

chrome.contextMenus.onClicked.addListener(function (info, tab) {
  saveFromMenu(info, tab)
})
