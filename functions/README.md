# Pulp Reader server code (Cloudflare Pages Functions)

- `_middleware.js`: app.pulpreader.com serves the web beta from `site/app/`; `/api/*` passes through on every host. It also sets who may frame the app: only the embed
  reader `/embed` (see `docs/embed.md`), only on the sites in `EMBED_FRAME_ANCESTORS`, loading only from `EMBED_SOURCES`;
  every other app path sends `frame-ancestors 'none'` and `X-Frame-Options: DENY`.
- `api/ai.js`: the AI server, `POST /api/ai`. Tasks `identify`, `explain`, `quote`, `panels` (Claude Haiku 5.5; `panels` = panel boxes for up to 4 pages, one Identify use per request), `translate`
  and `card` (Claude Sonnet 5.5, the card with web search). Needs a signed-in Pulp Reader account (Supabase access token
  as `Authorization: Bearer`). Uses are counted in Supabase (`supabase/ai-limits.sql`) and checked against
  `_lib/limits.js`, plus a cap of 2,000 calls a day for everyone together (`AI_GLOBAL_DAILY`).
- `api/voice.js`: read aloud ("Leer en voz alta"), `POST /api/voice`. Comics: Claude Haiku reads the page (or takes the
  balloon translation on screen) and says who speaks each balloon (narrator, male, female); ElevenLabs speaks each line with
  that voice (`eleven_v4_turbo`, change with `TTS_MODEL`; voices in the file, change with `TTS_VOICES`). Books: the app sends
  the page's paragraphs and the narrator reads them. One `voice` use per page (Pro 40 a month, Founders 20, both up to 20 a day;
  1 page in the free trial; Plus and Basic none). `audio: false` answers only the script for the device's own voices and
  counts as one `explain` use. Needs the secret `ELEVENLABS_API_KEY` and `supabase/voice.sql` (adds the `voice` kind).
- `api/fx.js`: `GET /api/fx`, exchange rates (ExchangeRate-API, open.er-api.com, no key, cached 6 h) and the visitor's country, for the "Ver precios en" currency picker over the plan table on the landing and the pricing page. Approximate only: we always charge in US$ through Paddle.
- `api/pay.js`: `GET /api/pay`, public settings the app needs to open the Paddle checkout (token, price id, price label,
  daily AI limits per plan). Change the price in Paddle and in the variables below; the app needs no new build.
- `api/paddle.js`: `POST /api/paddle`, Paddle webhook. Checks the `Paddle-Signature`, then writes each completed payment
  to Supabase `pulp_entitlements` (plan, buyer email, account, end of the paid period + 3 days) and switches off full
  refunds and chargebacks. Paddle is the merchant of record: it charges and handles sales tax, VAT and IVA.
- `api/files.js`: the Pro cloud library, `/api/files`. Each person's comic files in the private R2 bucket bound as
  `PULP_FILES`, under `u/<user id>/`; the list is the Supabase table `pulp_cloud_files` (`supabase/cloud.sql`). Upload needs
  the Pro plan (a `pulp_entitlements` row with plan `pro`); files go up in 16 MB parts. Reading and deleting work without Pro.
- `api/account.js`: `POST /api/account`, self-service for signed-in people. `op=portal` answers a signed-in link to
  Paddle's customer portal (cancel, change card, invoices), found by the account's email. `op=delete` deletes the account:
  Supabase `pulp_delete_me()` (`supabase/account.sql`) removes the synced library, AI counts, cloud file list and the
  sign-in, then the person's files in R2 go. Purchase records stay, unlinked, because tax law asks us to keep them.
  Deleting does not cancel a Paddle subscription; the app asks people to cancel first.
  `op=upgrade-quote` {plan} and `op=upgrade` {plan, per, shown} move someone who already pays to Plus or Pro by changing
  the Paddle subscription they have (`_lib/upgrade.js`): the quote changes nothing, and the change is refused if today's
  price is above the one shown. The new plan is recorded by `api/paddle.js` when Paddle sends the paid transaction.
- `api/admin.js`: `/api/admin`, the server of the private admin panel at pulpreader.com/admin (page in `site/admin/`).
  Only signed-in accounts listed in `ADMIN_EMAILS` get in. Search people, see plan, expiry, AI use and cloud use, give,
  change or switch off courtesy plans (rows with source `courtesy`/`manual` in `pulp_entitlements`; Paddle rows are
  read-only), dashboard (accounts, plans, trial funnel, AI cost estimate per day and plan, cloud, Paddle sales) and
  feedback with filters, and switches (Interruptores): free themes, purchase open, trial, cloud GB and AI limits per
  plan, stored in `pulp_settings` and applied by `_lib/settings.js` in `api/pay.js`, `api/files.js` and `api/ai.js`
  (a panel value wins over the Cloudflare variable of the same name; seen within ~3 minutes). Paddle discount codes are
  listed read-only (needs Discounts: Read on the API key). Every change goes to `pulp_admin_log`. SQL: `supabase/admin.sql`.
- `api/summary.js`: `POST /api/summary` saves the panel's totals (no emails, names, comments or single sales) as
  `_admin/summary.json` in the private R2 bucket, to read them from the Cloudflare account. The answer only says when it
  was saved. At most one refresh every 10 minutes. No setup beyond what the panel already uses.
- `_lib/limits.js`: AI limits per plan, shared by `api/ai.js` and `api/pay.js`:

  | Plan | identify | translate (pages) | explain + Pad quotes | issue card |
  | --- | --- | --- | --- | --- |
  | Founder / Standard, per day | 100 | 40 | 30 | 10 |
  | Founder / Standard, per month | 1,000 | 400 | 300 | 15 |
  | Pro, per month (same daily) | 1,000 | 800 | 300 | 20 |
  | Basic | 0 | 0 | 0 | 0 |
  | Free (trial), in total, first 7 days of the account | 30 | 10 | 10 | 2 |

  Worst case per month at these limits: Founder ~US$7.50 of AI, Pro ~US$14 + up to US$1.85 of R2, trial ~US$0.30 once.
  Most people never reach them; the Anthropic Console monthly spend limit caps the total.
- `_lib/anthropic.mjs`: the official Anthropic TypeScript SDK (`@anthropic-ai/sdk` 1.20.0) bundled into one file, so
  the Pages project needs no build step. Rebuild: `npm i @anthropic-ai/sdk esbuild`, then
  `echo "export { default } from '@anthropic-ai/sdk';" > entry.js && npx esbuild entry.js --bundle --format=esm --platform=browser --conditions=workerd,worker,browser --target=es2022 --minify --legal-comments=eof --outfile=anthropic.mjs`.

## Settings (Cloudflare > Workers & Pages > comics > Settings > Variables and secrets, Production)

| Name | Type | Needed | What |
| --- | --- | --- | --- |
| `ANTHROPIC_API_KEY` | Secret | yes | Anthropic API key (console.anthropic.com) |
| `GCD_USER`, `GCD_PASS` | Secret | optional | Grand Comics Database account: confirms series/issue (CC BY-SA 4.0 data, 2,000 requests/day per account) |
| `METRON_USER`, `METRON_PASS` | Secret | optional | Metron account, used only if GCD is not set or finds nothing. Commercial terms unpublished. |
| `AI_LIMITS` | Text | optional | paid plans per day, JSON with any of identify/translate/explain/card, e.g. `{"translate":20}` |
| `AI_LIMITS_MONTH` | Text | optional | founder/standard per month, JSON, default `{"identify":1000,"translate":200,"explain":300,"card":10}` |
| `AI_LIMITS_PLUS_MONTH` | Text | optional | plus per month (basic AI: identify + explain), JSON, default `{"identify":1000,"translate":0,"explain":300,"card":0}` |
| `AI_LIMITS_PRO_MONTH` | Text | optional | pro per month (full AI), JSON, default `{"identify":1000,"translate":200,"explain":300,"card":10}` |
| `AI_LIMITS_FREE` | Text | optional | free accounts (trial), totals, JSON, default `{"identify":30,"translate":10,"explain":10,"card":2}` |
| `AI_TRIAL_DAYS` | Text | optional | days after sign-up a free account may use the AI (default `TRIAL_DAYS`, else 7) |
| `AI_GLOBAL_DAILY` | Text | optional | AI calls a day for everyone together (default 2000) |
| `AI_CREDITS` | Text | optional | AI credits per plan per month (free = trial total), JSON, default `{"free":20,"basic":0,"plus":20,"pro":150,"founder":75}` (`_lib/credits.js`; also from the admin panel) |
| `AI_CREDIT_COST` | Text | optional | credits per use, JSON, default `{"translate":1,"voice":4,"card":5}`. Needs `supabase/credits.sql`; before it, translate/voice/card use the monthly `AI_LIMITS_*` above |
| `AI_UNLIMITED` | Text | optional | emails with unlimited AI (no credits, no plan/daily/monthly limits; the global daily cap still applies), comma separated. Set it in Cloudflare or the admin panel, never in the repo |
| `PADDLE_PRICE_CREDITS_200`, `PADDLE_PRICE_CREDITS_450` | Text | optional | one-time price ids of the AI credit packs (200 credits US$4.99, 450 credits US$9.99). The webhook writes them to `pulp_credit_packs`, never as a plan. Packs never expire (`supabase/credits-forever.sql`) |
| `PADDLE_CLIENT_TOKEN` | Text | payments | client-side token (Paddle > Developer tools > Authentication) |
| `PADDLE_PRICE_FOUNDER` | Text | payments | price id of the founder pass (`pri_...`), US$19.99 a year, sold only until `FOUNDER_UNTIL` |
| `FOUNDER_UNTIL` | Text | optional | when the founder pass stops selling, ISO time (default `2027-02-01T06:00:00Z`, end of January 31 in Mexico City). Keep it equal to `FOUNDER_UNTIL` in `site/legal-src/plans.py` |
| `PADDLE_ENV` | Text | payments | `sandbox` while testing, `production` when live |
| `PADDLE_WEBHOOK_SECRET` | Secret | payments | secret key of the notification destination pointing at `https://pulpreader.com/api/paddle` |
| `PADDLE_API_KEY` | Secret | payments | API key with the permissions Customers: Read and Customer portal sessions: Write (reads the buyer's email when the app did not send it, and opens "Manage or cancel subscription"); for plan changes also Transactions: Read, Subscriptions: Read and Subscriptions: Write (without them the app says to write to us) |
| `PADDLE_PLANS` | Text | optional | JSON `{"pri_...":"plus"}` for any extra price; prices not in any variable count as founder |
| `PAY_AMOUNTS` | Text | optional | prices the app shows, only if they change, e.g. `{"plus":{"month":"3.49"}}` (defaults in `api/pay.js`: Basic 1.99/14.99, Plus 2.99/24.99, Pro 4.99/39.99, Founder 19.99). Must match Paddle |
| `PAY_OPEN` | Text | optional | `0` hides every buy button |
| `ADMIN_EMAILS` | Secret | admin panel | emails allowed into pulpreader.com/admin, comma separated. Without it the panel is off |
| `AI_COSTS` | Text | optional | US$ per AI use for the panel's cost estimate, JSON, default `{"identify":0.0005,"explain":0.001,"translate":0.015,"card":0.075}` |
| `FREE_THEMES` | Text | optional | extra themes open to everyone, comma separated (ids: `heroes`, `villains`, `classic`). Cyberpunk and Minimal are always free. Example: `villains` on the Lex Luthor's Lair announcement day |
| `PADDLE_PRICE_BASIC_MONTH`, `PADDLE_PRICE_BASIC_YEAR` | Text | Basic | price ids of Pulp Reader Basic (reader only, no AI), US$1.99 / US$14.99 |
| `PADDLE_PRICE_PLUS_MONTH`, `PADDLE_PRICE_PLUS_YEAR` | Text | Plus | price ids of Pulp Reader Plus (reader + AI + every theme), US$2.99 / US$24.99 |
| `PADDLE_PRICE_PRO_MONTH`, `PADDLE_PRICE_PRO_YEAR` | Text | Pro | price ids of Pulp Reader Pro (Plus + private cloud library), US$4.99 / US$39.99. A plan without its ids shows "coming soon" in the app |
| `EMBED_FRAME_ANCESTORS` | Text | optional | sites that may show the embed reader in an iframe, space separated. Default `https://lexluthorslair.com https://*.lexluthorslair.com https://pulpreader.com https://*.pulpreader.com http://localhost:* http://127.0.0.1:*` |
| `EMBED_SOURCES` | Text | optional | hosts the embed reader may load manifests, images and comics from, besides Pulp. Default `lexluthorslair.com *.lexluthorslair.com` |
| `TRIAL_DAYS`, `TRIAL_COMICS` | Text | optional | free trial per device, default `7` days or `10` comics, whichever comes first |
| `SUPABASE_SECRET_KEY` | Secret | payments | Supabase secret key (`sb_secret_...`); used by the payment webhook, the cloud library and the usage counts |
| `PADDLE_PORTAL_URL` | Text | optional | your customer portal login page (Paddle > Checkout > Customer portal); used only if the API key cannot make portal links |
| `STATS_KEY` | Secret | stats | any long random text; the private usage page is `https://pulpreader.com/api/stats?k=<STATS_KEY>` (off without it) |
| `PULP_FILES` | R2 binding | cloud | Bindings > Add > R2 bucket, bucket `pulp-files` (private, no public access) |
| `CLOUD_GB_PRO` | Text | optional | cloud storage per Pro person in GB (default 100; older name `CLOUD_GB` also works) |
| `CLOUD_GB_PLUS` | Text | optional | cloud storage per Plus person in GB (default 20) |
| `CLOUD_GB_FOUNDER` | Text | optional | cloud storage per founder in GB (default 20) |
| `AI_GLOBAL_DAILY` | Text | optional | total calls a day for everyone (default 20000) |
| `AI_MODEL` | Text | optional | default `claude-haiku-5-5` (identify, explain) |
| `AI_MODEL_PANELS` | Text | optional | default = `AI_MODEL` (AI panel finder in the Panels view) |
| `AI_MODEL_TRANSLATE` | Text | optional | default `claude-sonnet-5-5` (balloon translation) |
| `AI_MODEL_CARD` | Text | optional | default `claude-sonnet-5-5` with web search (issue card; cached 30 days for everyone, counts under the explain limit) |

Discount codes: create them in Paddle > Catalog > Discounts (check "Enable checkout recurring discount code" only if the
discount should repeat on renewals) and turn on "Allow buyers to add a discount code" in Paddle > Checkout > Checkout settings.
The app has a "Have a code?" field under the buy buttons (account sheet and trial wall) and sends it as `discountCode`;
a link like `https://app.pulpreader.com/?codigo=LLL20#fundador` fills it in. A code Paddle refuses closes the checkout
and the app asks to try again without it. No server change: Paddle checks and counts the code.

Courtesy plans (free, no Paddle): Supabase > SQL Editor:
`insert into public.pulp_entitlements (ref, email, plan, source, expires_at) values ('courtesy-<name>', '<email>', 'founder', 'courtesy', now() + interval '1 year');`
The person signs in to the app with that email and gets the plan. To end it early: `update public.pulp_entitlements set revoked = true where ref = 'courtesy-<name>';`

Usage counts (anonymous): the web app sends a few events (first visit, active day, comics added, comic opened, trial
ended, plans wall, checkout opened, paid, sign-in) to `POST /api/ev`, which stores them in `pulp_events` with a random
device id, never comic names, email, account or IP (country comes from Cloudflare). Run `supabase/stats.sql` once, set
`STATS_KEY`, then open `/api/stats?k=...`; or in the SQL Editor `select * from pulp_stats_funnel;` (also
`pulp_stats_daily`, `pulp_stats_where`). `?nostats=1` on the app turns it off on that device (`?nostats=0` back on).
Page visits: Workers & Pages > comics > Metrics > Web Analytics > Enable (no cookies; covers pulpreader.com and app.).

Run `supabase/ai-usage.sql` once in Supabase > SQL Editor (project Pulp_reader) before turning it on.
Run `supabase/cloud.sql` before turning on the cloud library (needs `founders.sql` first).
Run `supabase/account.sql` once for "Delete my account".
Run `supabase/founders.sql` when payments open: from then on, accounts without a paid plan get the free limits.
Run `supabase/plan-rank.sql` last, after `voice.sql`, `credits.sql` and `admin.sql`, and only once the server that calls
`pulp_ai_count` is live: the highest active plan wins when someone has two, and only allowed AI uses count toward
`AI_GLOBAL_DAILY`. Run it again whenever one of those older files is run again.
Run `supabase/credits-forever.sql` once after `credits.sql`, with the server that sends no end date for packs live: packs,
also those already sold, never expire. It does not touch `plan-rank.sql`.
Run `supabase/ai-limits.sql` (after founders.sql) for monthly limits, the trial window and the card counter. Until it
runs, the server still works: cards count as explain and only the daily limits apply.

Local test: `npx wrangler pages dev site --binding ANTHROPIC_API_KEY=... ` (bindings `SUPABASE_URL` and
`ANTHROPIC_BASE_URL` point the function at mocks).
