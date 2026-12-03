/* global chrome, Muninn */
;(function () {
  var $ = function (id) {
    return document.getElementById(id)
  }
  var ALL = { origins: ["<all_urls>"] }

  async function render() {
    var cfg = await Muninn.getConfig()
    var on = !!(cfg.server && cfg.token)
    $("connected").hidden = !on
    $("login").hidden = on
    if (on) {
      $("who").textContent = cfg.username ? "@" + cfg.username : "toi"
      $("where").textContent = cfg.server
    } else if (cfg.server) {
      $("server").value = cfg.server
    }
    $("all-sites").checked = await chrome.permissions.contains(ALL)
  }

  $("login").addEventListener("submit", async function (e) {
    e.preventDefault()
    $("login-error").textContent = ""
    $("submit").disabled = true
    try {
      await Muninn.login($("server").value, $("email").value.trim(), $("password").value)
      $("password").value = ""
      await render()
    } catch (err) {
      $("login-error").textContent = err.message
    } finally {
      $("submit").disabled = false
    }
  })

  $("logout").addEventListener("click", async function () {
    await Muninn.logout()
    await render()
  })

  // An optional permission, asked from this click (browsers require a user gesture).
  $("all-sites").addEventListener("change", async function (e) {
    var want = e.target.checked
    var ok = want ? await chrome.permissions.request(ALL) : await chrome.permissions.remove(ALL)
    if (!ok) e.target.checked = !want
  })

  render()
})()
