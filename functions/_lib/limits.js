// AI limits per plan, shared by the AI server (api/ai.js) and the payment config (api/pay.js).
// Kinds: identify (Haiku), translate (Sonnet, one page), explain (Haiku: explain a page, Pad quotes), card (issue card: Sonnet + web search),
//        voice (one page read aloud with the Pulp voices: ElevenLabs, ~400 ElevenLabs credits, US$0.02-0.07 a comic page;
//        Joaquin 2026-12-19: Pro 40 pages a month, Founder 20, trial 1; api/voice.js, supabase/voice.sql).
// Feature ladder (Joaquin 2026-12-17): Basic = reader; Plus = reader + cloud + basic AI; Pro = cloud + full AI.
//   plus                           basic AI only: identify + explain (Haiku, under US$0.001 a use)  override: AI_LIMITS_PLUS_MONTH
//   pro                            full AI: also balloon translation and issue cards, with a monthly allowance  override: AI_LIMITS_PRO_MONTH
//   founder / standard / lifetime  the AI founders were promised: same allowance as Pro       override: AI_LIMITS_MONTH
//   basic                          no AI (Basic pays for the reader only)
//   free                           the trial: a few uses in total, only during the first TRIAL_DAYS days of the account
//                                  override: AI_LIMITS_FREE (totals), AI_TRIAL_DAYS (default TRIAL_DAYS, then 7)
// Paid plans also have a daily limit (AI_LIMITS) so one day cannot use the whole month.
// Since the AI credits (Joaquin 2026-12-19, _lib/credits.js): translate, voice and card spend credits instead of these monthly
// numbers once supabase/credits.sql is run; the monthly numbers below stay as the fallback until then.
// Each override is JSON with any of the kinds, e.g. {"translate":100}. Costs behind these numbers: see the
// "Pulp Reader: costos y margen por plan" doc (a card is ~US$0.075, a translated page ~US$0.015, the rest < US$0.001).
export const LIMITS = { identify: 100, translate: 40, explain: 30, card: 10, voice: 20 };            // per day, paid plans
export const MONTH_LIMITS = { identify: 1000, translate: 200, explain: 300, card: 10, voice: 20 };      // per calendar month (UTC), founder
export const PLUS_MONTH_LIMITS = { identify: 1000, translate: 0, explain: 300, card: 0, voice: 0 };   // per calendar month (UTC), plus
export const PRO_MONTH_LIMITS = { identify: 1000, translate: 200, explain: 300, card: 10, voice: 40 };  // per calendar month (UTC), pro
export const FREE_LIMITS = { identify: 30, translate: 10, explain: 10, card: 2, voice: 1 };          // in total, during the trial
const NONE = { identify: 0, translate: 0, explain: 0, card: 0, voice: 0 };

function over(base, v) {
  try { if (v) return Object.assign({}, base, JSON.parse(v)); } catch (e) {}
  return Object.assign({}, base);
}
export const trialDays = env => +env.AI_TRIAL_DAYS || +env.TRIAL_DAYS || 7;

// what the app shows: daily numbers for paid plans, trial totals for free, zeros for basic
export function limitsFor(env, plan) {
  if (plan === 'basic') return Object.assign({}, NONE);
  if (plan === 'free' || !plan) return over(FREE_LIMITS, env.AI_LIMITS_FREE);
  return over(LIMITS, env.AI_LIMITS);
}
export function monthLimitsFor(env, plan) {
  if (plan === 'pro') return over(PRO_MONTH_LIMITS, env.AI_LIMITS_PRO_MONTH);
  if (plan === 'plus') return over(PLUS_MONTH_LIMITS, env.AI_LIMITS_PLUS_MONTH);
  return over(MONTH_LIMITS, env.AI_LIMITS_MONTH);
}

/* q = the counter's answer for this use (already counted): { used (today), month, ever, plan, joined }.
   Returns null when the use is allowed, else { status, code, error, limit }.
   credits = true when AI credits are on (supabase/credits.sql, _lib/credits.js) and this kind spends them: then the credits
   decide (plan, trial and monthly limits do not apply to it) and only the daily limit stays, against abuse. */
export function checkLimit(env, q, kind, credits) {
  const plan = q.plan || 'free';
  if (credits) {
    const day = over(LIMITS, env.AI_LIMITS)[kind] || 0;
    return q.used > day ? { status: 429, code: 'limit', limit: day, error: 'You reached today\'s limit for this feature. It resets at midnight UTC.' } : null;
  }
  if (plan === 'basic') return { status: 403, code: 'plan', limit: 0, error: 'Your plan does not include the AI features. Plus and Pro have them.' };
  if (plan === 'free') {
    const L = limitsFor(env, 'free')[kind] || 0;
    if (q.ever == null) {
      // counter from before supabase/ai-limits.sql: no totals yet, so use the trial totals as a daily limit
      return q.used > L ? { status: 429, code: 'limit', limit: L, error: 'You reached today\'s limit for this feature. It resets at midnight UTC.' } : null;
    }
    const joined = q.joined ? Date.parse(q.joined) : NaN;
    if (joined && Date.now() - joined > trialDays(env) * 86400e3) return { status: 403, code: 'trial', limit: L, error: 'Your free trial of the AI features has ended. Plus and Pro have them every month.' };
    return q.ever > L ? { status: 403, code: 'trial', limit: L, error: 'You used the AI included in your free trial. Plus and Pro have it every month.' } : null;
  }
  const month = monthLimitsFor(env, plan)[kind] || 0;
  if (!month) return { status: 403, code: 'plan', limit: 0, error: kind === 'voice' ? 'Read aloud with the Pulp voices comes with Pro.' : kind === 'translate' || kind === 'card' ? 'Balloon translation and issue cards come with Pro.' : 'Your plan does not include this AI feature.' };
  const day = limitsFor(env, plan)[kind] || 0;
  if (q.used > day) return { status: 429, code: 'limit', limit: day, error: 'You reached today\'s limit for this feature. It resets at midnight UTC.' };
  if (q.month != null && q.month > month) return { status: 429, code: 'month', limit: month, error: 'You reached this month\'s limit for this feature. It starts again on the 1st (UTC).' };
  return null;
}

// cloud storage per plan in GB (0 = no uploads), shared by api/files.js and api/pay.js (Joaquin 2026-12-17)
const gbEnv = (v, def) => (parseFloat(v) > 0 ? parseFloat(v) : def);
export function cloudGbFor(env, plan) {
  if (plan === 'pro') return gbEnv(env.CLOUD_GB_PRO || env.CLOUD_GB, 100);
  if (plan === 'plus') return gbEnv(env.CLOUD_GB_PLUS, 20);
  if (plan === 'founder' || plan === 'standard' || plan === 'lifetime') return gbEnv(env.CLOUD_GB_FOUNDER, 20);
  return 0;
}
