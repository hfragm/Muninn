# Concepts

Muninn is named after one of Odin's two ravens — the one that carries *memory*.
That is the whole design brief. Most bookmark tools are built around discovery
(Pinterest) or storage (Pocket, Raindrop). Muninn is built around remembering,
and a few features only make sense once you know that.

Read this once and the rest of the app will be obvious.

---

## Bookmarks

A bookmark is a link, an article, an image, or a plain note. Only the **title**
is required — you can save a thought with no URL at all.

When you paste a URL, Muninn fetches the page and extracts the title,
description, preview image, favicon and type. You can overwrite any of it; your
edits are never clobbered by a later refetch.

### Your images become yours

This is the part that differs from every hosted service. When Muninn finds a
preview image it **downloads the bytes and stores them on your own storage**
(an S3 bucket, or the server's disk).
The original site can go down, paywall itself, or hotlink-block you; your grid
still renders.

Configure a bucket under **Settings → Stockage** or via the `S3_*`
environment block. Without one, images are written to `public/uploads` on the
server's disk, which the Docker Compose setup keeps in a volume; a container
without that volume loses them on redeploy. See
[self-hosting.md](self-hosting.md#object-storage-s3).

Favicons are mirrored the same way, rather than hotlinked to Google's icon
service.

Storage keys are the SHA-256 of the file contents. Two consequences worth
knowing:

- Re-fetching an unchanged image writes **nothing**. "Fetch All" is cheap to run.
- The same image saved from two different pages is stored **once**.

---

## Tags, collections, and the NSFW filter

**Tags** are flat labels, colour-assigned automatically to stay visually
balanced. **Collections** are groupings you name and pick an emoji for. A
bookmark can be in any number of both.

In Settings you can mark either **any tag** or **a whole collection** as NSFW.
Whole-collection marking is the point rather than a convenience: flagging twelve
tags one at a time is how something gets missed.

This is not per-browser. It lives in the database, so the filter behaves
identically on your phone, your laptop, and a fresh private window.

### What "hidden" actually means

With the master switch off, anything reachable through an NSFW tag *or* an NSFW
collection is excluded **in the database query** — not hidden with CSS. It never
reaches the browser at all, and a page of 24 results is 24 visible cards rather
than 24-minus-however-many-were-hidden.

Hidden means hidden everywhere, which is more places than it sounds:

| Surface | Behaviour with the filter on |
|---|---|
| Bookmark grid, search, colour filter | excluded from the query |
| Sidebar, dashboard chips, collections page | NSFW collections vanish — name, cover and all |
| Tag list and sidebar tags | NSFW tags don't appear, and counts exclude hidden bookmarks |
| Stats | totals, heatmap, top domains and tag ranking all exclude them |
| Graph, Discover, the wall, the ambient backdrop | excluded |
| Collection covers | a hidden bookmark can't supply cover art for a visible collection |
| A direct `/bookmark/<id>` link | **404**, because history and stale URLs outlive the toggle |

A marked collection disappears entirely rather than being emptied. Leaving
"Private (0)" on screen would defeat the purpose.

**The one deliberate exception** is the login wallpaper. You pick it explicitly
from your own images, and `/api/settings/public` serves it before sign-in so the
page can paint. Choosing it is the consent. Nothing else is exposed there.

Editors are the other necessary exception: Settings, the lens editor and the tag
and collection pickers request the unfiltered list, because a tag that vanishes
the moment you flag it leaves no way to un-flag it.

---

## Colour navigation

Because Muninn holds the actual image bytes, it can look at them.

At fetch time each image gets two fingerprints:

**Dominant colour.** Derived from a 4096-bin histogram, so it reports a colour
that genuinely occupies area — averaging a red-and-green image would give you
muddy brown. Stored as hex plus hue/saturation/lightness.

The spectrum strip on the home page filters by hue. Drag it and the grid
reflows. `Précis / Normal / Large` controls how wide a band of hue counts as a
match. Greyscale images are excluded from hue filtering, since a grey pixel's
hue is meaningless noise.

**Perceptual hash (dHash).** The image is reduced to a 9×8 greyscale grid, and
each pixel is compared to its right-hand neighbour: 64 bits of "where does this
image get lighter and darker". Two visually similar images land a few bits
apart, so **Visuellement similaire** on a bookmark page is just a Hamming
distance sort. No machine learning, no external API, nothing leaves your server.

Flat images (solid colours, blank placeholders) produce a structureless hash and
are deliberately excluded — otherwise every plain grey placeholder would be
reported as identical to every plain red one.

Bookmarks saved before this existed have no fingerprint, and an image without one
matches **no** colour filter — which looks exactly like an empty collection. The
spectrum strip says so and offers an "Analyse N images" button; the equivalent
from a shell is `npm run backfill:colors -- --apply`.

---

## The page archive

Optional, and off until you configure a renderer — see
[self-hosting.md](self-hosting.md#snapshots--the-page-archive).

Muninn can capture a full-page image of a bookmarked URL, then compare each
capture against the one before it. A bookmark accumulates a **timeline** you can
scrub, and when a page changes materially you get told.

> *"This recipe changed. The tutorial you saved lost step 4. That pricing page
> went up."*

Wayback archives the web impersonally. Nothing archives *your* collection and
tells you what moved inside it.

The archive is close to free because storage keys are the hash of the bytes: an
unchanged page re-captures to the object that is already there and costs nothing.
Only genuine change consumes space. A row is still written each time, because
knowing *when* a page was last verified is half the value.

**Drift** is a Hamming distance of **12 or more out of 64 bits** from the previous
capture. That's a lower bar than "visually similar" elsewhere in the app: there
the question is *are these the same subject*, here it's *is this the same page*.
It isn't zero because ads and rotating hero images move a few bits on every load.

Changed captures are marked with an amber tick on the timeline, so a long archive
stays scannable — you jump to the moments that moved instead of scrubbing blindly.

Capture one page from its own card, or run the whole library on a schedule with
`npm run snapshot:all`.

---

## Lenses

A **lens** is a named viewing context: work, evening, research. Each has its own

- tags to keep and tags to hide,
- collections to keep and collections to hide,
- a default sort order,
- optionally a forced light or dark theme,
- optionally a **daily window**, and
- optionally a rule forcing NSFW content on or off.

Activating one rewrites what the entire app shows. The choice lives in the
database, not the tab, so it follows you between devices.

Rules combine, so "everything in **Famille** except anything tagged `#travail`"
is one lens rather than a compromise.

### Schedules

Give a lens a window and it activates itself — no switching required.

- `09h–18h`, weekdays, hide NSFW → a work lens that turns itself on
- `18h–23h` → family photos in the evening
- `22h–06h` → a night lens; `startHour` greater than `endHour` means the window
  crosses midnight, which works as you'd expect

Leave the days empty and it applies every day. A lens with no window only ever
activates when you pick it by hand.

When several windows overlap, the one highest in the list wins. Resolution order
overall is: an explicit choice for this page → a lens whose window contains now →
the last lens you picked by hand.

### Why the NSFW rule is different

Everything else a lens does is a preference. The NSFW rule is **enforced
server-side**, above the request's own parameters.

A scheduled "hide NSFW during work hours" that the client could opt out of would
be decoration. So while such a lens is active the NSFW toggle is disabled and
shows a padlock naming the lens responsible, instead of flipping back and looking
broken.

The two systems remain separate on purpose: a lens is a mood, NSFW is a safety
switch. A lens can *tighten* the gate on a schedule, but selecting "Work" is never
the only thing standing between you and an awkward screen-share.

---

## Provenance trails

When you capture a bookmark while another one is open, Muninn records which one
you came from.

That single link turns the **Graph** view from a tag cloud into a trace of how
you actually moved through the material — the rabbit hole you fell down, in
order. Trail edges are directed: parent → child is the order you saved in.

Nothing else in this category has a concept of *sequence*. They only know about
collections.

---

## The pruning ritual

**Élagage** in the sidebar.

A hosted product's incentive is to make you accumulate; it is paid by engagement.
Self-hosted has no such incentive, so Muninn does the opposite and helps you
throw things away.

The queue shows bookmarks that are:

- older than **30 days** — younger than that and you haven't had a fair chance
- **never opened**, and
- not currently snoozed

Five at a time, deliberately. A queue of 200 gets ignored; a queue of 5 gets
done. Each gets three choices:

| Action | Effect |
|---|---|
| **Garder** | Marks it as read. Leaves the queue permanently. |
| **Plus tard** | Hides it for 90 days. |
| **Jeter** | Deletes it. |

"Opened" means you visited its detail page or followed its outbound link. That
tracking is what separates a link you rely on from one you saved and forgot.

---

## The wall

**Mur** in the sidebar. A full-bleed, slowly crossfading view of your collection,
with controls that fade out after a few seconds of stillness.

It exists for a spare tablet or a TV on a shelf.

**Pin it to a collection** under Settings → Mur. A hallway screen showing family
photos shouldn't also cycle through everything else you've saved. `/wall?collection=<id>`
overrides the pin for one session, which is handy when the same screen shows
different things at different times.

It respects the NSFW filter like everything else, so what appears depends on the
current setting — including one imposed by a scheduled lens.

---

## The core sample

The **Stats** page renders your history as a geological core rather than a bar
chart. One layer per month, oldest at the bottom the way a real core reads,
thickness by how much was deposited, and each band coloured with the dominant
colours of what you actually saved that month.

Months where you saved nothing appear as thin hiatus lines instead of being
dropped — the gaps are part of the record, and removing them would make the depth
axis lie about time.

Layer thickness uses a square root rather than a linear scale: one outlier month
would otherwise flatten every other layer into an invisible sliver.

---

## The ambient backdrop

Behind the **All Bookmarks** grid sits a blurred wash pulled from a few of your
own images, veiled under the paper colour.

Same principle as the palette: the interface has almost no colour of its own, so
where a page needs atmosphere it borrows it from the content. Blurred past
recognition and heavily veiled, it reads as a tint rather than a picture — the
cards stay the subject. It goes through the same gated API as everything else, so
a hidden bookmark can't leak in as scenery.

---

## Discover

A random bookmark, biased toward things older than two weeks, plus an **on this
day** strip showing what you saved on this date in previous years. Reload for
another.

---

## What Muninn is not

- **Not multi-user.** One set of credentials, one collection, no per-user rows.
  Sharing it means sharing the account.
- **Not a public gallery.** Everything except the login wallpaper needs a session.
- **Not a read-it-later reader.** It stores the preview and the link, not the
  article body.

See [architecture.md](architecture.md) for how the pieces fit together, and
[self-hosting.md](self-hosting.md) to deploy it.
