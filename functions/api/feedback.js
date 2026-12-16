// Pulp Reader feedback: POST /api/feedback  (the app's web/feedback.js sends here).
// Body: one answer or a list of up to 20 (the app keeps them while offline). Each answer: where it was asked
// (menu = "Send feedback" form, first = after the first comic finished, trial = when the trial ended), a face from
// 1 to 5, an optional comment and an optional email for a reply, plus the same anonymous context as /api/ev
// (random device id, trial state, plan, language, phone/tablet/desktop, installed). Never comics or file names.
// We add the country Cloudflare reports and never store the IP. Rows go to Supabase table pulp_feedback
// (supabase/feedback.sql) and show up on the private /api/stats page.
// Settings: SUPABASE_SECRET_KEY (already set). Without it the answers are dropped quietly.
const SB_URL = 'https://moryktiqumyfhhghcgws.supabase.co';
const WHERE = new Set(['menu', 'first', 'trial']);
const ST = new Set(['trial', 'over', 'paid']);
const PLANS = new Set(['free', 'basic', 'founder', 'plus', 'standard', 'pro', 'lifetime']);
const DEV = new Set(['phone', 'tablet', 'desktop']);
const OK_HOST = /(^|\.)pulpreader\.com$|^localhost$|^127\.0\.0\.1$|\.pages\.dev$/;
const EMAIL = /^[^\s@<>()",;]{1,64}@[^\s@<>()",;]+\.[a-z]{2,}$/i;
const int = (v, max) => { const n = Math.floor(+v); return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : null; };
const pick = (set, v) => (set.has(v) ? v : null);
// plain text only: no control characters, at most 2000 characters
const clean = (s, max) => typeof s === 'string' ? s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max) : '';

export function cleanFeedback(e, country, now) {
  if (!e || typeof e !== 'object' || !WHERE.has(e.w)) return null;
  const score = [1, 2, 3, 4, 5].indexOf(+e.s) >= 0 ? +e.s : null, text = clean(e.x, 2000), mail = clean(e.m, 200);
  if (!(score >= 1) && !text) return null;
  const t = +e.t, at = Number.isFinite(t) && t <= now + 6e5 && t > now - 30 * 864e5 ? new Date(t) : new Date(now);
  return {
    at: at.toISOString(),
    device: typeof e.d === 'string' && /^[a-z0-9]{20,40}$/.test(e.d) ? e.d : null,
    asked: e.w,
    score: score >= 1 ? score : null,
    comment: text || null,
    email: EMAIL.test(mail) ? mail.toLowerCase() : null,
    st: pick(ST, e.st),
    plan: pick(PLANS, e.plan),
    td: int(e.td, 3650),
    tc: int(e.tc, 100000),
    lib: int(e.lib, 1000000),
    acct: typeof e.acct === 'boolean' ? e.acct : null,
    pwa: typeof e.pwa === 'boolean' ? e.pwa : null,
    lang: e.lang === 'en' || e.lang === 'es' ? e.lang : null,
    dev: pick(DEV, e.dev),
    country: typeof country === 'string' && /^[A-Z]{2}$/.test(country) ? country : null,
  };
}

export async function onRequestPost({ request, env }) {
  const done = new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  const origin = request.headers.get('Origin');
  if (origin) { try { if (!OK_HOST.test(new URL(origin).hostname)) return done; } catch (e) { return done; } }
  if (!env.SUPABASE_SECRET_KEY) return done;
  const raw = await request.text();
  if (raw.length > 60000) return done;
  let list; try { list = JSON.parse(raw); } catch (e) { return done; }
  if (!Array.isArray(list)) list = [list];
  const now = Date.now(), country = request.cf && request.cf.country;
  const rows = list.slice(0, 20).map(e => cleanFeedback(e, country, now)).filter(Boolean);
  if (!rows.length) return done;
  const key = env.SUPABASE_SECRET_KEY;
  const r = await fetch((env.SUPABASE_URL || SB_URL) + '/rest/v1/pulp_feedback', {
    method: 'POST', body: JSON.stringify(rows),
    headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
  });
  if (!r.ok) return new Response(null, { status: 502 }); // the app keeps them and tries again later
  return done;
}
export function onRequest() { return new Response('Use POST.', { status: 405 }); }
