# comics
## site/app/ — Pulp Reader web beta (app.pulpreader.com)

Installable web app (PWA): PDF, CBZ and CBR comics, kept on the device (IndexedDB), works offline through `sw.js`.
Built from the same source as Pulp Reader Lite with `build-web.sh` (not hand-edited). Served by the same Cloudflare Pages project as the landing (output `site`): `functions/_middleware.js` maps the host app.pulpreader.com to `/app/`.
