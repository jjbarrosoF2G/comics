# Pulp Reader server code (Cloudflare Pages Functions)

- `_middleware.js`: app.pulpreader.com serves the web beta from `site/app/`; `/api/*` passes through on every host.
- `api/ai.js`: the AI server, `POST /api/ai`. Tasks `identify`, `translate`, `explain`. Model Claude Haiku 5.5.
  Needs a signed-in Pulp Reader account (Supabase access token as `Authorization: Bearer`). Daily limits per person
  (identify 100, translate 40, explain 30) are counted in Supabase by `supabase/ai-usage.sql`, plus a cap of 20,000
  calls a day for everyone together.
- `_lib/anthropic.mjs`: the official Anthropic TypeScript SDK (`@anthropic-ai/sdk` 1.20.0) bundled into one file, so
  the Pages project needs no build step. Rebuild: `npm i @anthropic-ai/sdk esbuild`, then
  `echo "export { default } from '@anthropic-ai/sdk';" > entry.js && npx esbuild entry.js --bundle --format=esm --platform=browser --conditions=workerd,worker,browser --target=es2022 --minify --legal-comments=eof --outfile=anthropic.mjs`.

## Settings (Cloudflare > Workers & Pages > comics > Settings > Variables and secrets, Production)

| Name | Type | Needed | What |
| --- | --- | --- | --- |
| `ANTHROPIC_API_KEY` | Secret | yes | Anthropic API key (console.anthropic.com) |
| `GCD_USER`, `GCD_PASS` | Secret | optional | Grand Comics Database account: confirms series/issue (CC BY-SA 4.0 data, 2,000 requests/day per account) |
| `METRON_USER`, `METRON_PASS` | Secret | optional | Metron account, used only if GCD is not set or finds nothing. Commercial terms unpublished. |
| `AI_LIMITS` | Text | optional | JSON, e.g. `{"identify":100,"translate":40,"explain":30}` |
| `AI_GLOBAL_DAILY` | Text | optional | total calls a day for everyone (default 20000) |
| `AI_MODEL` | Text | optional | default `claude-haiku-5-5` (identify, explain) |
| `AI_MODEL_TRANSLATE` | Text | optional | default `claude-sonnet-5-5` (balloon translation) |
| `AI_MODEL_CARD` | Text | optional | default `claude-sonnet-5-5` with web search (issue card; cached 30 days for everyone, counts under the explain limit) |

Run `supabase/ai-usage.sql` once in Supabase > SQL Editor (project Pulp_reader) before turning it on.

Local test: `npx wrangler pages dev site --binding ANTHROPIC_API_KEY=... ` (bindings `SUPABASE_URL` and
`ANTHROPIC_BASE_URL` point the function at mocks).
