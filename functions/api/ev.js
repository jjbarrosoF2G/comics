// Pulp Reader anonymous usage counts: POST /api/ev  (the app's web/stats.js sends here).
// Body: one event or a list of up to 60 (the app queues them while offline). Each event has only a random device id
// made in the browser, the event name and a few anonymous fields (trial state, plan, language, phone/tablet/desktop,
// installed or not). No names of comics or files, no email, no account id. We add the country Cloudflare reports
// for the request and never store the IP. Rows go to Supabase table pulp_events (supabase/stats.sql).
// Settings: SUPABASE_SECRET_KEY (already set for payments). Without it the events are dropped quietly.
// Rows older than 24 months are deleted now and then (the privacy page says so).
const SB_URL = 'https://moryktiqumyfhhghcgws.supabase.co';
const KINDS = new Set(['first', 'day', 'add', 'open', 'trial_end', 'wall', 'checkout', 'paid', 'signin', 'sample']);
const ST = new Set(['trial', 'over', 'paid']);
const PLANS = new Set(['free', 'basic', 'founder', 'plus', 'standard', 'pro', 'lifetime']);
const PL = new Set(['founder', 'basic-month', 'basic-year', 'plus-month', 'plus-year', 'pro-month', 'pro-year']);
const DEV = new Set(['phone', 'tablet', 'desktop']);
const OK_HOST = /(^|\.)pulpreader\.com$|^localhost$|^127\.0\.0\.1$|\.pages\.dev$/;
const int = (v, max) => { const n = Math.floor(+v); return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : null; };
const pick = (set, v) => (set.has(v) ? v : null);

export function cleanEvent(e, country, now) {
  if (!e || typeof e !== 'object') return null;
  if (!KINDS.has(e.k) || typeof e.d !== 'string' || !/^[a-z0-9]{20,40}$/.test(e.d)) return null;
  // the app's own clock, kept only if it is within the last 30 days (queued offline events keep their day)
  const t = +e.t, at = Number.isFinite(t) && t <= now + 6e5 && t > now - 30 * 864e5 ? new Date(t) : new Date(now);
  return {
    at: at.toISOString(),
    device: e.d,
    kind: e.k,
    st: pick(ST, e.st),
    plan: pick(PLANS, e.plan),
    td: int(e.td, 3650),
    tc: int(e.tc, 100000),
    lib: int(e.lib, 1000000),
    n: e.k === 'add' ? int(e.n, 10000) : e.k === 'open' ? int(e.nw, 1) : null,
    pl: pick(PL, e.pl),
    why: e.why === 'days' || e.why === 'comics' ? e.why : null,
    old: typeof e.old === 'boolean' ? e.old : null,
    acct: typeof e.acct === 'boolean' ? e.acct : null,
    pwa: typeof e.pwa === 'boolean' ? e.pwa : null,
    lang: e.lang === 'en' || e.lang === 'es' ? e.lang : null,
    dev: pick(DEV, e.dev),
    country: typeof country === 'string' && /^[A-Z]{2}$/.test(country) ? country : null,
  };
}

export async function onRequestPost({ request, env, waitUntil }) {
  const done = new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  const origin = request.headers.get('Origin');
  if (origin) { try { if (!OK_HOST.test(new URL(origin).hostname)) return done; } catch (e) { return done; } }
  if (!env.SUPABASE_SECRET_KEY) return done;
  const raw = await request.text();
  if (raw.length > 40000) return done;
  let list; try { list = JSON.parse(raw); } catch (e) { return done; }
  if (!Array.isArray(list)) list = [list];
  const now = Date.now(), country = request.cf && request.cf.country;
  const rows = list.slice(0, 60).map(e => cleanEvent(e, country, now)).filter(Boolean);
  if (!rows.length) return done;
  const key = env.SUPABASE_SECRET_KEY, base = (env.SUPABASE_URL || SB_URL) + '/rest/v1/pulp_events';
  const headers = { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', Prefer: 'return=minimal' };
  const r = await fetch(base, { method: 'POST', headers, body: JSON.stringify(rows) });
  if (!r.ok) return new Response(null, { status: 502 }); // the app keeps them and tries again later
  if (Math.random() < 0.01) { // now and then, drop rows older than 24 months
    const old = new Date(now - 730 * 864e5).toISOString();
    const del = fetch(base + '?at=lt.' + encodeURIComponent(old), { method: 'DELETE', headers }).catch(() => {});
    if (waitUntil) waitUntil(del);
  }
  return done;
}
export function onRequest() { return new Response('Use POST.', { status: 405 }); }
