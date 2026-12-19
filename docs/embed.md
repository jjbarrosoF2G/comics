# Pulp Reader embed mode (`app.pulpreader.com/embed`)

A small reader that other sites put in an `<iframe>`. First use: the preview pages of Lex Luthor's Lair
(lexluthorslair.com), with covers, variants and DC's preview pages.

- Files: `site/app/embed.html` + `site/app/embed.js` (about 30 KB, no build step), test page `site/app/embed-demo.html`
  (`app.pulpreader.com/embed-demo`), sample manifest `site/app/embed-sample/`.
- It is **not** the app bundle: no library, account, trial, update notice, stats, cookies, localStorage, IndexedDB or
  service worker. Nothing is saved on the visitor's device. The app's service worker lets `/embed*` pass untouched.
- Server rules live in `functions/_middleware.js` (see "Who may embed it" below).

## How it opens

| Parameter | What |
| --- | --- |
| `m=<url>` | a JSON manifest (preferred, format below) |
| `src=<url>` | a CBZ or PDF instead. CBZ is read in pieces (HTTP Range): the index, then each page when needed. If the server ignores Range, the whole file is downloaded once. PDF uses pdf.js range loading. |
| `p=<n>` | open on page n (1 = first page, the cover) |
| `lang=en\|es` | interface language; default from the browser |
| `mode=auto\|page\|spread\|panel\|scroll` | reading mode to start in (default `auto`). Same modes as the app: Auto, 1 page, 2 pages, Panels, Infinite scroll. Readers can change it from the toolbar. |
| `flip=0` | no page-curl animation (it is also off when the device asks for reduced motion) |
| `dl=1` | show "Download images": a list of every page with View / Download |
| `nostats=1` | accepted; the embed never sends stats anyway |

Reading: one page at a time (or two in "2 pages", or panel by panel in "Panels"), swipe, tap the left/right 30 %,
arrow keys, Home/End, 1-5 to switch mode, Previous/Next buttons, counter `3 / 10`, full screen (`F`).
Only the current page and the next one are loaded; pages far from the reader are freed.
Page turns use the app's paper curl in 1 page and 2 pages (tap, swipe with the curl following the finger, arrows,
buttons); Panels and Infinite scroll don't curl, like the app. Off with `prefers-reduced-motion` (then no slide either)
or `&flip=0`.

## Manifest

```json
{
  "title": "Superman #32",
  "pages": [
    { "src": "https://img.lexluthorslair.com/previews/superman-32/cover-a.jpg", "label": "Cover A · Dan Mora" },
    { "src": "variant-b.jpg", "label": "Variant B · Artist" },
    { "src": "page-1.jpg", "label": "Page 1" }
  ],
  "end": {
    "kicker": "End of the preview",
    "title": "Want the rest of the issue?",
    "note": "On sale Dec 17.",
    "logo": "https://img.lexluthorslair.com/brand/lll-logo.png",
    "style": "lair",
    "brand": "large",
    "links": [
      { "text": "Read it on DC Universe Infinite", "href": "https://www.dcuniverseinfinite.com/" },
      { "text": "Find your local comic shop", "href": "https://www.comicshoplocator.com/" }
    ]
  },
  "credit": "Preview pages released by DC. © DC."
}
```

- `src` may be relative to the manifest's own URL. Every `src` must be on an allowed host, or nothing is shown.
- `label` is the caption under each page. `credit` shows under the captions and on the end page.
- `end` adds a closing page; its links open in a new tab, outside the iframe (up to 5 links, first one highlighted).
- `end.logo` (optional): URL of an image, ideally a transparent PNG, shown centred above the kicker at 42 % of the
  end page's width (max 190 px) with a 4 px hard shadow in #12021A. It must be on an allowed host, or it is left out.
- `end.style` (optional): `"lair"` gives the end page the Lex Luthor's Lair look: purple #370A44 with a #4D1560 dot
  pattern (two `radial-gradient(#4D1560 30%, transparent 33%)`, 14 px, at 0 0 and 7px 7px), green #3CBE38 kicker,
  white title in Bowlby One (self-hosted, `site/app/bowlby-one-latin.woff2`, SIL OFL), green main button and white
  second button with a #12021A border and hard shadow. Without `style`, the Pulp design.
- `end.brand` (optional): size of the "Read with Pulp Reader" credit at the bottom of the end page. `"large"`
  (default): Pulp logo 30 px tall on phones and 38 px from 600 px wide, text 13/14 px; on screens under 340 px the
  logo sits above the text. `"small"`: logo 20/24 px, text 11/12 px. Logo and text are one link to pulpreader.com
  (new tab, `utm_source=embed&utm_medium=end_page`). With `style: "lair"` it uses a dark tile and white text.
- Text is shown as plain text (no HTML). Up to 300 pages.

## Code for the host page

```html
<iframe class="pulp-embed"
  src="https://app.pulpreader.com/embed?m=https%3A%2F%2Flexluthorslair.com%2Fpreviews%2Fsuperman-32.json&lang=en"
  title="Superman #32 preview · Pulp Reader"
  width="100%" height="720"
  style="display:block;width:100%;max-width:760px;aspect-ratio:2/3;height:auto;max-height:88vh;min-height:460px;margin:0 auto;border:0;border-radius:12px;background:#07060f"
  allow="fullscreen" allowfullscreen loading="lazy"
  referrerpolicy="strict-origin-when-cross-origin"></iframe>
```

- The manifest URL goes URL-encoded in `m=` (`encodeURIComponent`).
- `aspect-ratio:2/3` makes the frame the shape of a comic page at any width (a 360 px phone gets ~540 px of height,
  a 760 px column ~1,140 px capped at 88 % of the screen). `min-height` keeps it usable on short screens; `height="720"`
  is the fallback for old browsers. A portrait frame opens in 1 page; a landscape one in 2 pages (Auto).

Optional helper, once per page (for example in the theme footer). It gives iPhone a real full screen (iPhone has no
Fullscreen API for pages: without the helper, full screen opens the comic in a new tab at the same page) and passes
on the reading events:

```html
<style>.pulp-embed.pulp-fs{position:fixed!important;inset:0!important;width:100%!important;height:100%!important;max-width:none!important;max-height:none!important;border-radius:0!important;z-index:2147483647!important}</style>
<script>
addEventListener('message', function (e) {
  if (e.origin !== 'https://app.pulpreader.com' || !e.data || !e.data.pulp) return;
  var f = [].find.call(document.querySelectorAll('iframe.pulp-embed'), function (x) { return x.contentWindow === e.source; });
  if (!f) return;
  var d = e.data;
  if (d.pulp === 'ready') e.source.postMessage({ pulp: 'host', fullscreen: true }, e.origin);
  if (d.pulp === 'fullscreen') {
    f.classList.toggle('pulp-fs', !!d.on);
    document.documentElement.style.overflow = d.on ? 'hidden' : '';
    e.source.postMessage({ pulp: 'fullscreen-ok', on: !!d.on }, e.origin);
  }
  // reading stats, for example with Google Analytics:
  // if (d.pulp === 'page') gtag('event', 'preview_page', { page: d.n, total: d.total, title: f.title });
  // if (d.pulp === 'end')  gtag('event', 'preview_end', { title: f.title });
});
</script>
```

Messages the reader sends to the host page (`postMessage`):

| Message | When |
| --- | --- |
| `{pulp:"ready", total, title}` | the comic opened |
| `{pulp:"page", n, total}` | the page being read changed (n starts at 1) |
| `{pulp:"end", total}` | the end page (or the last page when there is none) was reached, once per visit |
| `{pulp:"mode", mode}` | the reader picked another reading mode |
| `{pulp:"fullscreen", on}` | asks the helper to pin or release the iframe (iPhone) |

The host page may send `{pulp:"goto", n}` and `{pulp:"mode", mode}`.

## Who may embed it, and what it may load

Set in Cloudflare (Workers & Pages > comics > Settings > Variables, Production), no new build needed:

| Variable | Default | What |
| --- | --- | --- |
| `EMBED_FRAME_ANCESTORS` | `https://lexluthorslair.com https://*.lexluthorslair.com https://pulpreader.com https://*.pulpreader.com http://localhost:* http://127.0.0.1:*` | sites that may show `/embed` in an iframe (CSP `frame-ancestors`) |
| `EMBED_SOURCES` | `lexluthorslair.com *.lexluthorslair.com` | hosts manifests, images and comic files may come from, besides Pulp itself. `*.host` = every subdomain |

The middleware sends both lists as `Content-Security-Policy` on `/embed`, so the browser enforces them (a page on
any other site gets a blank frame, a manifest or image from any other host is refused) and the page shows a clear
notice. Every other path of the app now sends `frame-ancestors 'none'` and `X-Frame-Options: DENY`: nobody can
frame the app itself.

## What the image host has to send (CORS)

Pictures shown in the reader are plain `<img>`, which need **no** CORS headers. CORS is needed for anything Pulp has to
*read*:

| What | Needs CORS |
| --- | --- |
| the manifest JSON | yes, always |
| CBZ and PDF files (`src=`) | yes, plus Range (below) |
| manifest images, just to show them | no |
| manifest images in Panels mode | yes to find the panels (without it, Panels shows whole pages) |
| manifest images with "Download images" | yes to save the file directly (without it, the image opens in a new tab to save by hand) |

Headers for the manifest, images and comic files:

```
Access-Control-Allow-Origin: https://app.pulpreader.com
Access-Control-Allow-Methods: GET, HEAD, OPTIONS
Access-Control-Allow-Headers: Range
Access-Control-Expose-Headers: Content-Range, Accept-Ranges, Content-Length
Vary: Origin
```

(`Access-Control-Allow-Origin: *` also works: these are public previews and no cookies are sent.) The server must
answer `OPTIONS` with those headers and status 204/200, and support `Range` requests (status 206) for CBZ/PDF;
Cloudflare, R2, S3, Apache and nginx do by default.

- Cloudflare Pages / Workers static files, `_headers` file:
  ```
  /previews/*
    Access-Control-Allow-Origin: https://app.pulpreader.com
    Access-Control-Allow-Methods: GET, HEAD, OPTIONS
    Access-Control-Allow-Headers: Range
    Access-Control-Expose-Headers: Content-Range, Accept-Ranges, Content-Length
  ```
- Cloudflare R2 bucket, Settings > CORS policy:
  ```json
  [{ "AllowedOrigins": ["https://app.pulpreader.com"], "AllowedMethods": ["GET", "HEAD"],
     "AllowedHeaders": ["Range"], "ExposeHeaders": ["Content-Range", "Accept-Ranges", "Content-Length"], "MaxAgeSeconds": 86400 }]
  ```
- Apache `.htaccess`: `Header set Access-Control-Allow-Origin "https://app.pulpreader.com"` (+ the other three lines).
- WordPress media on the same server: the same `.htaccess` rule in `wp-content/uploads/`.

## Tests (2026-12-16, Chromium with Playwright, stand-in server running the real middleware)

80 checks passed: counter, captions, title; only the current + next image requested at open; next/previous buttons,
arrow keys, edge taps, mouse drag and touch swipe; end page, links in a new tab, `ready`/`page`/`end` messages
(end once); Download sheet and file names; nothing stored (localStorage, sessionStorage, IndexedDB, service worker,
cookies all empty); real full screen on desktop; iPhone 13 emulation at 300×450 and 375×560 frames with no
horizontal overflow, full screen through the helper covering the whole screen and back, new tab at the same page
without the helper; CBZ (deflate) and PDF read in pieces (well under 75 % of the bytes for 3 pages); a manifest from
another host and an image from another host refused; CSP blocks fetches to other hosts; a site not on the list gets
a blocked frame; the app itself can't be framed even from an allowed site; demo page without errors; screenshots at
768×1000, 1024×700, 1440×900; opening `/embed` top-level. Reading modes: Auto gives 2 pages on a wide frame and in
desktop full screen, 1 page on a tall one; the menu lists the 5 modes; switching keeps the page; Panels finds the
panels and steps through them, goes to the next page after the last panel and back to the last panel; Infinite scroll
loads only around the page being read, reaches the end page and sends `end`; `?mode=panel&p=3`; every mode inside
desktop full screen and inside the iPhone full-screen layer.

Not tested here: real iPhone/iPad Safari, Firefox, and the live Cloudflare deploy.
