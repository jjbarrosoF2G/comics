// Pulp Reader totals snapshot: POST /api/summary  ->  { ok, at, fresh }
//
// Saves the admin panel's totals as one JSON file in the private R2 bucket (key _admin/summary.json), so they can be
// read from the Cloudflare account without opening Supabase. Anyone may ask for a refresh, but the numbers are never in
// the answer, and a snapshot younger than MIN_AGE is kept as it is.
//
// Only the fields named in totals() are saved. No emails, names, references, comments or single sales: a field added
// to pulp_admin_dashboard() later stays out until it is listed here.
//
// Uses what is already set: PULP_FILES, SUPABASE_SECRET_KEY, PADDLE_API_KEY. Nothing new to run or add.
// People's own files live under u/<user id>/ (api/files.js), so nobody can reach this key from the app.

import { revenue } from './admin.js';

const SB_URL = 'https://moryktiqumyfhhghcgws.supabase.co';
export const KEY = '_admin/summary.json';
const MIN_AGE = 10 * 60e3;
let lastTry = 0; // also slows down retries while something is failing

const json = (o, status) => new Response(JSON.stringify(o), { status: status || 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });

const pick = (o, keys) => { const r = {}; for (const k of keys) if (o && o[k] !== undefined) r[k] = o[k]; return r; };
const rows = (l, keys) => (Array.isArray(l) ? l : []).map(x => pick(x, keys));

const FUNNEL = ['people', 'added_a_comic', 'read_1_or_more', 'read_3_or_more', 'came_back_another_day', 'signed_in', 'trial_ended', 'saw_plans_wall', 'opened_checkout', 'paid'];
const DAILY = ['day', 'new_people', 'active_people', 'people_reading', 'comics_opened', 'comics_added', 'trials_ended', 'saw_plans_wall', 'opened_checkout', 'payments', 'sign_ins'];
const WHERE = ['country', 'people', 'phone', 'tablet', 'desktop', 'installed', 'english', 'paid'];
const FEEDBACK = ['asked', 'answers', 'avg_score', 'unhappy', 'happy', 'with_comment'];

export function totals(d, daily, where, fb, sales) {
  d = d || {};
  return {
    accounts: pick(d.accounts, ['total', 'new_7', 'new_30', 'seen_7', 'seen_30']),
    new_accounts_daily: rows(d.new_accounts_daily, ['day', 'n']),
    plans: rows(d.plans, ['plan', 'total', 'paid', 'given']),
    plans_without_account: d.pending_emails,
    plans_expiring_21_days: (d.expiring || []).length,
    funnel: pick(d.funnel, FUNNEL),
    daily: rows(daily, DAILY),
    where: rows(where, WHERE),
    ai_daily: rows(d.ai_daily, ['day', 'kind', 'plan', 'n']),
    ai_cost_30_days: rows(d.ai_cost, ['task', 'n', 'usd', 'each']),
    ai_cost_daily: rows(d.ai_cost_daily, ['day', 'usd']),
    cloud: pick(d.cloud, ['people', 'files', 'bytes']),
    feedback: pick(d.feedback, ['answers', 'avg', 'last_7']),
    feedback_by_place: rows(fb, FEEDBACK),
    sales: pick(sales, ['days', 'n', 'by', 'daily', 'error']),
  };
}

async function sb(env, path, post) {
  const r = await fetch((env.SUPABASE_URL || SB_URL) + '/rest/v1/' + path, { method: post ? 'POST' : 'GET', body: post ? '{}' : undefined,
    headers: { apikey: env.SUPABASE_SECRET_KEY, Authorization: 'Bearer ' + env.SUPABASE_SECRET_KEY, 'Content-Type': 'application/json' } });
  if (!r.ok) throw new Error(path.split('?')[0] + ' ' + r.status);
  return r.json();
}

export async function onRequestPost({ env }) {
  if (!env.PULP_FILES || !env.SUPABASE_SECRET_KEY) return json({ ok: false, code: 'off' }, 503);
  try {
    const old = await env.PULP_FILES.head(KEY);
    if (old && Date.now() - old.uploaded.getTime() < MIN_AGE) return json({ ok: true, at: old.uploaded.toISOString(), fresh: false });
    if (Date.now() - lastTry < 60e3) return json({ ok: false, code: 'wait' }, 429);
    lastTry = Date.now();
    const [d, daily, where, fb, sales] = await Promise.all([
      sb(env, 'rpc/pulp_admin_dashboard', true),
      sb(env, 'pulp_stats_daily?limit=90'),
      sb(env, 'pulp_stats_where?limit=60'),
      sb(env, 'pulp_feedback_summary').catch(() => []),
      revenue(env, 90).catch(() => ({ error: 'Paddle no respondió.' })),
    ]);
    const at = new Date().toISOString();
    await env.PULP_FILES.put(KEY, JSON.stringify(Object.assign({ at }, totals(d, daily, where, fb, sales))), { httpMetadata: { contentType: 'application/json' } });
    return json({ ok: true, at, fresh: true });
  } catch (e) {
    console.log('summary:', e.message);
    return json({ ok: false, code: 'error' }, 502);
  }
}
export function onRequest() { return new Response('Use POST.', { status: 405 }); }
