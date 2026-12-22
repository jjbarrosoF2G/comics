// Pulp Reader payments: Paddle webhook, POST /api/paddle.
// Paddle (merchant of record: it charges, collects sales tax/VAT/IVA and pays out) calls this when a payment
// completes or is refunded. We record who paid in Supabase table pulp_entitlements (supabase/founders.sql);
// the app and the AI server read the plan from there.
//
// Settings (Cloudflare > Workers & Pages > comics > Settings > Variables and secrets):
//   PADDLE_WEBHOOK_SECRET  secret   the notification destination's secret key (Paddle > Developer tools > Notifications)
//   PADDLE_API_KEY         secret   API key, only to look up the buyer's email when the app did not send it
//   PADDLE_ENV             text     "sandbox" while testing, "production" when live (default production)
//   PADDLE_PRICE_BASIC_MONTH/_YEAR, PADDLE_PRICE_PLUS_MONTH/_YEAR, PADDLE_PRICE_PRO_MONTH/_YEAR  text  price ids (same vars as api/pay.js)
//   PADDLE_PRICE_CREDITS_200, PADDLE_PRICE_CREDITS_450  text  one-time price ids of the AI credit packs (_lib/credits.js):
//                                   a pack goes to pulp_credit_packs (supabase/credits.sql), never to a plan
//   PADDLE_PLANS           text     optional JSON {"pri_...": "plus", ...} for any other price; any price not listed = founder
//   SUPABASE_SECRET_KEY    secret   Supabase secret key (sb_secret_...), Project Settings > API Keys
import { packCredits } from '../_lib/credits.js';
import { planRank, planOfPrice, itemPrice, paddleApi } from '../_lib/plans.js';
import { planOfSub } from '../_lib/upgrade.js';

const SB_URL = 'https://moryktiqumyfhhghcgws.supabase.co';
const GRACE_DAYS = 3; // a late renewal does not switch anyone off at once

const json = (o, status) => new Response(JSON.stringify(o), { status: status || 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

async function hmacHex(secret, text) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(text));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function same(a, b) { if (a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; }

// Paddle-Signature: ts=1671552777;h1=<hex hmac of "ts:rawBody">
export async function verifyPaddle(secret, header, raw, now) {
  if (!secret || !header) return false;
  const p = {}; header.split(';').forEach(kv => { const i = kv.indexOf('='); if (i > 0) { const k = kv.slice(0, i).trim(); (p[k] = p[k] || []).push(kv.slice(i + 1).trim()); } });
  const ts = p.ts && p.ts[0]; if (!ts || !p.h1) return false;
  if (Math.abs((now || Date.now()) / 1000 - +ts) > 3600) return false; // replayed old notification
  const want = await hmacHex(secret, ts + ':' + raw);
  return p.h1.some(h => same(h, want));
}

function sb(env, path, o) {
  const key = env.SUPABASE_SECRET_KEY;
  return fetch((env.SUPABASE_URL || SB_URL) + path, Object.assign({}, o, { headers: Object.assign({ apikey: key, 'Content-Type': 'application/json' }, o.headers || {}) }));
}
async function buyerEmail(env, d) {
  const c = d.custom_data || {};
  if (c.email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.email)) return String(c.email).slice(0, 200);
  if (!env.PADDLE_API_KEY || !d.customer_id) return '';
  const r = await fetch(paddleApi(env) + '/customers/' + encodeURIComponent(d.customer_id), { headers: { Authorization: 'Bearer ' + env.PADDLE_API_KEY } });
  if (!r.ok) throw new Error('paddle customer ' + r.status);
  const j = await r.json(); return (j && j.data && j.data.email) || '';
}
function planOf(env, d) {
  for (const it of d.items || []) { const p = planOfPrice(env, itemPrice(it)); if (p) return p; }
  return 'founder';
}
// A plan change (an upgrade from the app, or an edit in the Paddle dashboard). Its transaction can list the old plan too,
// as a credit, so the plan and the end of the period come from the subscription itself.
async function changedPlan(env, d) {
  const r = env.PADDLE_API_KEY ? await fetch(paddleApi(env) + '/subscriptions/' + encodeURIComponent(d.subscription_id), { headers: { Authorization: 'Bearer ' + env.PADDLE_API_KEY } }) : null;
  const sub = r && r.ok ? (await r.json()).data : null;
  if (sub) return { plan: planOfSub(env, sub) || planOf(env, d), end: sub.current_billing_period && sub.current_billing_period.ends_at, custom: sub.custom_data || {} };
  console.log('paddle: could not read', d.subscription_id, r && r.status);
  const best = (d.items || []).map(it => planOfPrice(env, itemPrice(it))).filter(Boolean).sort((x, y) => planRank(y) - planRank(x))[0];
  return { plan: best || planOf(env, d), end: null, custom: {} };
}

export async function onRequestPost(ctx) {
  const { request, env } = ctx;
  if (!env.PADDLE_WEBHOOK_SECRET || !env.SUPABASE_SECRET_KEY) return json({ ok: false, error: 'payments not set up' }, 503);
  const raw = await request.text();
  if (!(await verifyPaddle(env.PADDLE_WEBHOOK_SECRET, request.headers.get('Paddle-Signature'), raw))) return json({ ok: false, error: 'bad signature' }, 401);
  let ev; try { ev = JSON.parse(raw); } catch (e) { return json({ ok: false, error: 'bad json' }, 400); }
  const type = ev.event_type, d = ev.data || {};
  try {
    if (type === 'transaction.completed') {
      const chg = d.origin === 'subscription_update' && d.subscription_id ? await changedPlan(env, d) : null;
      if (chg && !(d.custom_data && d.custom_data.user_id)) d.custom_data = chg.custom;
      const email = await buyerEmail(env, d);
      if (!email) { console.log('paddle: no email for', d.id); return json({ ok: false, error: 'no email' }, 500); } // Paddle retries
      const c = d.custom_data || {}, uid = /^[0-9a-f-]{36}$/i.test(c.user_id || '') ? c.user_id : null;
      // an AI credit pack (one-time): credits that never expire, not a plan. No
      // expires_at here: the table's default sets it (supabase/credits-forever.sql)
      const credits = packCredits(env, d);
      if (credits) {
        const pk = { ref: d.id, email, credits, source: 'paddle' };
        if (uid) pk.user_id = uid;
        const r = await sb(env, '/rest/v1/pulp_credit_packs?on_conflict=ref', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify(pk) });
        if (!r.ok) throw new Error('supabase packs ' + r.status + ' ' + (await r.text()).slice(0, 200));
        console.log('paddle: credit pack', d.id, credits);
        return json({ ok: true });
      }
      const end = chg && chg.end || d.billing_period && d.billing_period.ends_at;
      if (chg && !end) throw new Error('no period for ' + d.subscription_id); // never "forever" by accident: Paddle retries
      const row = { ref: d.id, email, plan: chg ? chg.plan : planOf(env, d), source: 'paddle', expires_at: end ? new Date(Date.parse(end) + GRACE_DAYS * 864e5).toISOString() : null };
      if (uid) row.user_id = uid;
      const r = await sb(env, '/rest/v1/pulp_entitlements?on_conflict=ref', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(row) });
      if (!r.ok) throw new Error('supabase ' + r.status + ' ' + (await r.text()).slice(0, 200));
      console.log('paddle: paid', d.id, row.plan);
    } else if (type === 'adjustment.created' || type === 'adjustment.updated') {
      // a full refund or a chargeback switches that payment off
      if ((d.action === 'refund' || d.action === 'chargeback') && d.status === 'approved' && d.type !== 'partial' && d.transaction_id) {
        const r = await sb(env, '/rest/v1/pulp_entitlements?ref=eq.' + encodeURIComponent(d.transaction_id), { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ revoked: true }) });
        if (!r.ok) throw new Error('supabase ' + r.status);
        // the same for a credit pack (no row there when it was a plan: nothing happens)
        const r2 = await sb(env, '/rest/v1/pulp_credit_packs?ref=eq.' + encodeURIComponent(d.transaction_id), { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ revoked: true }) });
        if (!r2.ok && r2.status !== 404) throw new Error('supabase packs ' + r2.status);
        console.log('paddle: revoked', d.transaction_id);
      }
    }
  } catch (e) {
    console.log('paddle webhook error', type, e && e.message);
    // only Paddle sees this (the signature was checked), so say what failed: it shows in Paddle's notification log
    return json({ ok: false, error: 'try again', detail: String(e && e.message || e).slice(0, 300) }, 500); // Paddle retries with backoff
  }
  return json({ ok: true });
}

export function onRequest() { return json({ ok: false, error: 'Use POST.' }, 405); }
