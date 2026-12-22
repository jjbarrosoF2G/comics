// Pulp Reader account self-service: manage/cancel the subscription and delete the account.
// Every call needs a signed-in Pulp Reader account (Supabase access token as Authorization: Bearer ...).
//
//   POST /api/account?op=portal  -> { ok, url } a signed-in link to Paddle's customer portal, where the person cancels,
//                                   changes the card or downloads invoices; { ok, none: true } when Paddle has no
//                                   purchase under this email (free account or a courtesy plan)
//   POST /api/account?op=upgrade-quote { plan: "plus"|"pro" } -> { ok, options: [{ per, today, then, currency, next }] }
//                                   what moving to that plan costs today and at each renewal; { ok, none: true } when there
//                                   is no Paddle subscription to change (the app then opens a normal checkout)
//   POST /api/account?op=upgrade { plan, per: "month"|"year", shown: <today, as quoted> } -> { ok, done: true }
//                                   changes the subscription and charges the difference (_lib/upgrade.js)
//   POST /api/account?op=delete  { confirm: "DELETE" } -> { ok }
//                                   Supabase pulp_delete_me() removes the synced library, AI counts, cloud file list and
//                                   the sign-in itself, then the cloud library files (R2) go. Purchase records
//                                   (pulp_entitlements) stay, unlinked from the account, because tax law asks us to keep them.
//                                   It does NOT cancel a Paddle subscription: the app asks people to cancel first.
//
// Settings (Cloudflare > Workers & Pages > comics > Settings > Variables and secrets):
//   PADDLE_API_KEY       secret  already set; for the portal it needs the permissions Customers: Read and
//                                Customer portal sessions: Write; for upgrades also Transactions: Read, Subscriptions: Read
//                                and Subscriptions: Write (Paddle > Developer tools > Authentication)
//   PADDLE_PORTAL_URL    text    optional fallback, your customer portal login page (Paddle > Checkout > Customer portal),
//                                used if the API key cannot make portal links
//   PADDLE_ENV           text    already set
//   PULP_FILES           R2      already bound (cloud library)
// Run supabase/account.sql once in Supabase > SQL Editor.
import { upgradeQuote, upgradeDo } from '../_lib/upgrade.js';
import { withSettings } from '../_lib/settings.js';

const SB_URL = 'https://moryktiqumyfhhghcgws.supabase.co';
const SB_KEY = 'sb_publishable_olo4fOR9i7YuN5uoWXj7ww_EsJbLZ9t'; // public key, same one the app uses

const json = (o, status) => new Response(JSON.stringify(o), { status: status || 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const fail = (status, code, error) => json({ ok: false, code, error }, status);
const sb = env => (env.SUPABASE_URL || SB_URL);
const paddle = env => (env.PADDLE_API_BASE || (env.PADDLE_ENV === 'sandbox' ? 'https://sandbox-api.paddle.com' : 'https://api.paddle.com'));

// who is calling: Supabase checks the token and answers the account (id, email)
async function me(request, env) {
  const auth = request.headers.get('Authorization') || '';
  if (!/^Bearer\s+\S+/.test(auth)) return null;
  const r = await fetch(sb(env) + '/auth/v1/user', { headers: { apikey: SB_KEY, Authorization: auth } });
  if (!r.ok) return null;
  const u = await r.json().catch(() => null);
  return u && u.id ? { id: u.id, email: String(u.email || '').toLowerCase(), auth } : null;
}

async function portal(u, env) {
  const fallback = env.PADDLE_PORTAL_URL || '';
  if (!env.PADDLE_API_KEY || !u.email) return fallback ? json({ ok: true, url: fallback, login: true }) : fail(503, 'not_set_up', 'Subscription management is not set up yet. Write to hola@pulpreader.com.');
  const H = { Authorization: 'Bearer ' + env.PADDLE_API_KEY, 'Content-Type': 'application/json' };
  const r = await fetch(paddle(env) + '/customers?email=' + encodeURIComponent(u.email), { headers: H });
  if (!r.ok) { console.log('account: paddle customers', r.status); return fallback ? json({ ok: true, url: fallback, login: true }) : fail(502, 'paddle', 'Could not reach the payment system. Try again in a minute.'); }
  const list = ((await r.json().catch(() => ({}))).data || []).filter(c => c && c.id);
  if (!list.length) return json({ ok: true, none: true });
  const s = await fetch(paddle(env) + '/customers/' + encodeURIComponent(list[0].id) + '/portal-sessions', { method: 'POST', headers: H, body: '{}' });
  if (!s.ok) { console.log('account: paddle portal', s.status); return fallback ? json({ ok: true, url: fallback, login: true }) : fail(502, 'paddle', 'Could not open subscription management. Try again in a minute.'); }
  const d = (await s.json().catch(() => ({}))).data || {};
  const url = d.urls && d.urls.general && d.urls.general.overview;
  return url ? json({ ok: true, url }) : fail(502, 'paddle', 'Could not open subscription management. Try again in a minute.');
}

async function remove(u, env, request) {
  const b = await request.json().catch(() => ({}));
  if (b.confirm !== 'DELETE') return fail(400, 'confirm', 'Confirm first.');
  // everything else, and the sign-in, in one step inside Supabase (pulp_delete_me checks the token itself)
  const r = await fetch(sb(env) + '/rest/v1/rpc/pulp_delete_me', { method: 'POST', headers: { apikey: SB_KEY, Authorization: u.auth, 'Content-Type': 'application/json' }, body: '{}' });
  if (!r.ok) {
    const t = (await r.text()).slice(0, 200);
    console.log('account: delete', r.status, t);
    return fail(r.status === 404 ? 503 : 500, r.status === 404 ? 'not_set_up' : 'error', r.status === 404 ? 'Account deletion is not set up yet. Write to hola@pulpreader.com and we delete it by hand.' : 'Could not delete the account. Try again, or write to hola@pulpreader.com.');
  }
  // then the cloud library files, everything under this person's own prefix (after the account, so a failed
  // deletion never leaves an account without its files); a leftover file is only logged, the account is already gone
  if (env.PULP_FILES) try {
    const B = env.PULP_FILES, prefix = 'u/' + u.id + '/';
    let cursor;
    do {
      const page = await B.list({ prefix, cursor, limit: 1000 });
      const keys = page.objects.map(o => o.key);
      if (keys.length) await B.delete(keys);
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
  } catch (e) { console.log('account: R2 cleanup failed for', u.id, e && e.message); }
  return json({ ok: true });
}

export async function onRequestPost({ request, env }) {
  const op = new URL(request.url).searchParams.get('op') || '';
  let u;
  try { u = await me(request, env); } catch (e) { return fail(502, 'auth_unreachable', 'Could not check your account. Try again.'); }
  if (!u) return fail(401, 'signed_out', 'Sign in first.');
  try {
    if (op === 'portal') return await portal(u, env);
    if (op === 'upgrade-quote' || op === 'upgrade') {
      const b = await request.json().catch(() => ({})), e2 = await withSettings(env); // PAY_OPEN may come from the admin panel
      try { return json(Object.assign({ ok: true }, op === 'upgrade' ? await upgradeDo(e2, u, b.plan, b.per, b.shown) : await upgradeQuote(e2, u, b.plan))); }
      catch (e) { if (e && e.code && e.status) return fail(e.status, e.code, 'Could not change the plan.'); throw e; }
    }
    if (op === 'delete') return await remove(u, env, request);
    return fail(400, 'bad_op', 'Unknown request.');
  } catch (e) {
    return fail(500, 'error', 'Something went wrong: ' + String(e && e.message || e).slice(0, 200));
  }
}

export function onRequest() { return json({ ok: false, error: 'Use POST.' }, 405); }
