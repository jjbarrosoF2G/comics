// AI credits (Joaquin 2026-12-19): one balance for the AI uses that cost real money.
//   translate  one translated page (Sonnet)                       1 credit
//   voice      one page read aloud with the Pulp voices (ElevenLabs) 4 credits
//   card       one issue card (Sonnet + web search)                5 credits
// The small AI uses (identify, explain, quotes, panels: Haiku, under US$0.001) spend no credits; they keep their
// daily limits in limits.js. 1 credit is about US$0.015 of cost.
// Credits each plan gets every calendar month (UTC), unused ones do not carry over:
//   basic 0, plus 20, pro 150, founder 75 (also old standard/lifetime); free = the trial: 20 in total, only during the
//   first AI_TRIAL_DAYS days of the account. Credit packs (Paddle one-time: 200 for US$4.99, 450 for US$9.99) last
//   12 months, work on any plan (Basic too) and are used after the plan's credits.
// Overrides (Cloudflare variables or the admin panel): AI_CREDITS = JSON per plan, e.g. {"pro":200,"free":10};
// AI_CREDIT_COST = JSON per use, e.g. {"voice":3}. Counts live in Supabase (supabase/credits.sql). Until that file is
// run, spend() answers { missing: true } and the server keeps the old per-feature monthly limits.
import { trialDays, checkLimit } from './limits.js';

const SB_URL = 'https://moryktiqumyfhhghcgws.supabase.co';
export const CREDIT_COST = { translate: 1, voice: 4, card: 5 };
export const PLAN_CREDITS = { free: 20, basic: 0, plus: 20, pro: 150, founder: 75 };
// packs sold in Paddle: price id variable -> credits and the price shown (must match Paddle)
export const PACKS = [
  { key: 'PADDLE_PRICE_CREDITS_200', credits: 200, amount: '4.99' },
  { key: 'PADDLE_PRICE_CREDITS_450', credits: 450, amount: '9.99' },
];

function over(base, v) {
  const o = Object.assign({}, base);
  try { const x = v ? JSON.parse(v) : {}; for (const k in x) if (Number.isInteger(x[k]) && x[k] >= 0) o[k] = x[k]; } catch (e) {}
  return o;
}
export const creditCost = env => over(CREDIT_COST, env.AI_CREDIT_COST);
export const planCredits = env => over(PLAN_CREDITS, env.AI_CREDITS);
export const isCreditKind = (env, kind) => (creditCost(env)[kind] || 0) > 0;

// credits a plan gets this period, and the period's name
export function allowanceFor(env, q, now) {
  const P = planCredits(env), plan = q.plan || 'free';
  if (plan === 'free') {
    const joined = q.joined ? Date.parse(q.joined) : NaN;
    const inTrial = !joined || (now || Date.now()) - joined <= trialDays(env) * 86400e3;
    return { period: 'trial', allow: inTrial ? P.free : 0, trialOver: !inTrial };
  }
  const allow = plan in P ? P[plan] : P.founder; // founder, standard, lifetime and any other paid plan
  return { period: new Date(now || Date.now()).toISOString().slice(0, 7), allow };
}

// Accounts with unlimited AI (Joaquin 2026-12-19: his and his wife's): AI_UNLIMITED = emails, comma separated
// (Cloudflare variable or the admin panel; never in the repo). They spend no credits and skip the plan, trial,
// monthly and daily limits; the global daily cap still applies.
export function emailOf(token) {
  try {
    const p = String(token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return String(JSON.parse(atob(p + '==='.slice((p.length + 3) % 4))).email || '').toLowerCase();
  } catch (e) { return ''; }
}
export function isUnlimited(env, token) {
  const e = emailOf(token); if (!e) return false;
  return String(env.AI_UNLIMITED || '').toLowerCase().split(/[\s,;]+/).filter(Boolean).indexOf(e) >= 0;
}

// the person's id from their Supabase access token. Only used after pulp_ai_take answered with that same token,
// so Supabase has already checked it.
export function userOf(token) {
  try {
    const p = String(token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const j = JSON.parse(atob(p + '==='.slice((p.length + 3) % 4)));
    return /^[0-9a-f-]{36}$/i.test(j.sub || '') ? j.sub : null;
  } catch (e) { return null; }
}

async function rpc(env, fn, body) {
  return fetch((env.SUPABASE_URL || SB_URL) + '/rest/v1/rpc/' + fn, {
    method: 'POST', signal: AbortSignal.timeout(4000),
    headers: { apikey: env.SUPABASE_SECRET_KEY, Authorization: 'Bearer ' + env.SUPABASE_SECRET_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

/* Spend the credits of one use. q = pulp_ai_take's answer (plan, joined).
   Answers { missing: true } when credits are not set up (no secret key or no supabase/credits.sql): use the old limits;
   { ok: true, ticket } when spent (pass the ticket to giveBack if the AI then fails);
   { ok: false, status, code: 'credits', error, left, packs } when there are not enough. Throws if Supabase fails. */
export async function spend(env, q, kind, token) {
  const cost = creditCost(env)[kind] || 0;
  if (!cost) return { ok: true, ticket: null };
  if (!env.SUPABASE_SECRET_KEY) return { missing: true };
  const user = userOf(token); if (!user) return { missing: true };
  const a = allowanceFor(env, q);
  const r = await rpc(env, 'pulp_credit_take', { p_user: user, p_cost: cost, p_allow: a.allow, p_period: a.period });
  if (r.status === 404) return { missing: true }; // credits.sql not run yet
  if (!r.ok) throw new Error('credits ' + r.status);
  const d = await r.json();
  if (d && d.ok) return { ok: true, ticket: { user, cost, period: a.period, pack: d.from === 'pack' ? d.pack : null }, left: d.left, packs: d.packs };
  const plan = q.plan || 'free';
  const error = plan === 'free' && a.trialOver
    ? 'Your free trial of the AI has ended. Plus and Pro bring AI credits every month, and credit packs work on any plan.'
    : 'You have no AI credits left' + (plan === 'free' ? ' in your trial' : ' this month') + '. Buy a credit pack in your account' + (a.allow ? ', or wait for the 1st.' : '.');
  return { ok: false, status: 402, code: 'credits', error, cost, left: d && d.left, packs: d && d.packs };
}

// give the credits back when the AI failed after spending them (best effort)
export async function giveBack(env, ticket) {
  if (!ticket || !ticket.cost) return;
  try { await rpc(env, 'pulp_credit_back', { p_user: ticket.user, p_cost: ticket.cost, p_period: ticket.period, p_pack: ticket.pack || '' }); }
  catch (e) { console.log('credits: give back failed', e && e.message); }
}

// for /api/pay: what the app shows
export function creditsConfig(env) {
  return { cost: creditCost(env), plan: planCredits(env), packs: PACKS.filter(p => env[p.key]).map(p => ({ price: env[p.key], credits: p.credits, amount: p.amount })) };
}
// for the Paddle webhook: the credits a transaction bought (0 when it is not a pack)
export function packCredits(env, d) {
  let n = 0;
  for (const it of d.items || []) {
    const id = it.price && it.price.id || it.price_id, p = PACKS.find(x => env[x.key] && env[x.key] === id);
    if (p) n += p.credits * Math.max(1, parseInt(it.quantity, 10) || 1);
  }
  return n;
}

// one allowed use for the total of the day (AI_GLOBAL_DAILY). Before supabase/plan-rank.sql pulp_ai_take did this itself,
// for refused tries too; until that file is run this answers 404 and nothing changes.
async function countUse(env) {
  if (!env.SUPABASE_SECRET_KEY) return;
  try { const r = await rpc(env, 'pulp_ai_count', {}); if (!r.ok && r.status !== 404) throw new Error('HTTP ' + r.status); }
  catch (e) { console.log('ai: total not counted', e && e.message); }
}

/* The check every AI endpoint runs after counting the use (pulp_ai_take) and the global daily cap:
   uses that spend credits -> daily limit + credits; the rest (and everything while credits are not set up) -> the
   old limits in limits.js. Answers { no: { status, code, error, limit?, left?, packs? } } to refuse, or
   { ticket, credits: { left, packs } } to go on (giveBack(env, ticket) if the AI then fails).
   Only a use that goes on counts toward the total for everyone. */
export async function gate(env, q, kind, token) {
  const g = await check(env, q, kind, token);
  if (!g.no) await countUse(env);
  return g;
}
async function check(env, q, kind, token) {
  // only after pulp_ai_take answered with this token (Supabase checked it), so its email can be trusted
  if (isUnlimited(env, token)) return { no: null, ticket: null, credits: { unlimited: true } };
  if (!isCreditKind(env, kind)) return { no: checkLimit(env, q, kind), ticket: null };
  const day = checkLimit(env, q, kind, true);
  if (day) return { no: day, ticket: null };
  let s;
  try { s = await spend(env, q, kind, token); }
  catch (e) { console.log('credits: spend failed', e && e.message); return { no: { status: 502, code: 'usage_down', error: 'Could not check your AI credits. Try again in a moment.' }, ticket: null }; }
  if (s.missing) return { no: checkLimit(env, q, kind), ticket: null };
  if (!s.ok) return { no: s, ticket: null };
  return { no: null, ticket: s.ticket, credits: s.ticket ? { left: s.left, packs: s.packs, cost: s.ticket.cost } : null };
}
