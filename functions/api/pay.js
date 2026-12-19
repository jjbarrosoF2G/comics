// Pulp Reader payments: GET /api/pay -> what the app needs to open the Paddle checkout and show the plans.
// Only public values (Paddle's client-side token is meant for the browser). Change prices in Paddle and in these
// settings; the app needs no new build.
//   PADDLE_CLIENT_TOKEN   text  client-side token (Paddle > Developer tools > Authentication), live_... or test_...
//   PADDLE_ENV            text  "sandbox" or "production"
//   PAY_OPEN              text  "0" hides every buy button without removing anything
//   Price ids (pri_...) of each plan; a plan without its ids shows as "coming soon" in the app:
//     PADDLE_PRICE_BASIC_MONTH, PADDLE_PRICE_BASIC_YEAR   Basic: the reader only
//     PADDLE_PRICE_PLUS_MONTH,  PADDLE_PRICE_PLUS_YEAR    Plus: the reader + AI + every theme
//     PADDLE_PRICE_PRO_MONTH,   PADDLE_PRICE_PRO_YEAR     Pro: Plus + private cloud library
//     PADDLE_PRICE_FOUNDER                                 founder pass (yearly), sold only until FOUNDER_UNTIL
//   FOUNDER_UNTIL         text  when the founder pass stops selling, ISO time (default 2027-02-01T06:00:00Z = end of
//                               January 31 in Mexico City). Founders who already paid keep their plan and price.
//   PAY_AMOUNTS           text  optional JSON to change the prices the app SHOWS, e.g. {"plus":{"month":"3.49"}}.
//                               Must match the Paddle prices (Paddle charges its own amount, this is only the label).
//   PADDLE_PRICE_CREDITS_200, PADDLE_PRICE_CREDITS_450  text  AI credit packs (one-time); without them no pack is on sale
//   TRIAL_DAYS, TRIAL_COMICS  text  the free trial on each device (default 7 days or 10 comics, whichever comes first)
//   (FREE_THEMES, PAY_OPEN, TRIAL_*, CLOUD_GB_*, AI_LIMITS_* can also be set from the admin panel, which wins)
//   FREE_THEMES           text  extra themes open to everyone, comma separated, e.g. "villains" on announcement day.
//                               Cyberpunk and Minimal are always free; the rest need Plus, Pro or Founder.
// The app shows yearly prices as their monthly equivalent ("US$1.25/mes, cobrado al año") with the yearly total small.
import { limitsFor, monthLimitsFor, cloudGbFor } from '../_lib/limits.js';
import { withSettings } from '../_lib/settings.js';
import { creditsConfig } from '../_lib/credits.js';

// Joaquin 2026-12-16. Same numbers as site/legal-src/plans.py.
export const AMOUNTS = { basic: { month: '1.99', year: '14.99' }, plus: { month: '2.99', year: '24.99' }, pro: { month: '4.99', year: '39.99' }, founder: { year: '19.99' } };
export const FOUNDER_UNTIL = '2027-02-01T06:00:00Z';

export function founderUntil(env) { const t = Date.parse(env.FOUNDER_UNTIL || FOUNDER_UNTIL); return isNaN(t) ? Date.parse(FOUNDER_UNTIL) : t; }
export function amounts(env) {
  const a = JSON.parse(JSON.stringify(AMOUNTS));
  try { const o = env.PAY_AMOUNTS ? JSON.parse(env.PAY_AMOUNTS) : {}; for (const k in a) if (o[k]) for (const p of ['month', 'year']) if (/^\d{1,4}\.\d\d$/.test(o[k][p] || '')) a[k][p] = o[k][p]; } catch (e) {}
  return a;
}
const pair = (m, y) => (m || y) ? { month: m || null, year: y || null } : null;

export function payConfig(env, now) {
  const plans = {
    basic: pair(env.PADDLE_PRICE_BASIC_MONTH, env.PADDLE_PRICE_BASIC_YEAR),
    plus: pair(env.PADDLE_PRICE_PLUS_MONTH, env.PADDLE_PRICE_PLUS_YEAR),
    pro: pair(env.PADDLE_PRICE_PRO_MONTH, env.PADDLE_PRICE_PRO_YEAR),
  };
  const until = founderUntil(env);
  const ready = !!(env.PADDLE_CLIENT_TOKEN && (env.PADDLE_PRICE_FOUNDER || plans.basic || plans.plus || plans.pro)) && env.PAY_OPEN !== '0';
  const founderOpen = ready && !!env.PADDLE_PRICE_FOUNDER && (now || Date.now()) < until;
  const a = amounts(env);
  return {
    ready,
    env: env.PADDLE_ENV === 'sandbox' ? 'sandbox' : 'production',
    token: ready ? env.PADDLE_CLIENT_TOKEN : null,
    price: founderOpen ? env.PADDLE_PRICE_FOUNDER : null, // the founder pass; null once it closes
    founder: { open: founderOpen, until: new Date(until).toISOString() },
    amounts: a,
    // labels for app versions from before these plans (they read label and basic.label)
    label: { es: founderOpen ? 'US$' + a.founder.year + ' al año' : '', en: founderOpen ? 'US$' + a.founder.year + ' a year' : '' },
    basic: ready && plans.basic ? Object.assign({ label: { es: 'US$' + a.basic.year + ' al año o US$' + a.basic.month + ' al mes', en: 'US$' + a.basic.year + ' a year or US$' + a.basic.month + ' a month' } }, plans.basic) : null,
    plus: ready ? plans.plus : null,
    pro: ready ? plans.pro : null,
    trial: { days: +env.TRIAL_DAYS || 7, comics: +env.TRIAL_COMICS || 10 },
    themes: String(env.FREE_THEMES || '').split(',').map(t => t.trim().toLowerCase()).filter(t => /^[a-z]{2,20}$/.test(t)),
    limits: { free: limitsFor(env, 'free'), founder: limitsFor(env, 'founder'), month: { founder: monthLimitsFor(env, 'founder'), plus: monthLimitsFor(env, 'plus'), pro: monthLimitsFor(env, 'pro') } },
    cloud: { plus: cloudGbFor(env, 'plus'), pro: cloudGbFor(env, 'pro'), founder: cloudGbFor(env, 'founder') },
    // AI credits: what each use costs, what each plan gets a month (free = the trial, in total) and the packs on sale
    credits: Object.assign(creditsConfig(env), { packs: ready ? creditsConfig(env).packs : [] }),
  };
}

export async function onRequestGet({ env }) {
  // switches from the admin panel (pulp_settings) win over the Cloudflare variables
  return new Response(JSON.stringify(payConfig(await withSettings(env))), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=120' } });
}
export function onRequest() { return new Response('Use GET.', { status: 405 }); }
