// Pulp Reader payments: GET /api/pay -> what the app needs to open the Paddle checkout.
// Only public values (Paddle's client-side token is meant for the browser). Change the price in Paddle and
// in these settings; the app needs no new build.
//   PADDLE_CLIENT_TOKEN   text  client-side token (Paddle > Developer tools > Authentication), live_... or test_...
//   PADDLE_PRICE_FOUNDER  text  price id of the founder pass (pri_...)
//   PADDLE_ENV            text  "sandbox" or "production"
//   PAY_LABEL_ES, PAY_LABEL_EN  text  the price as people should read it, e.g. "US$19.99 el primer año"
//   PAY_OPEN              text  "0" hides the button without removing anything (default: open when the token and price exist)
//   PADDLE_PRICE_BASIC_MONTH, PADDLE_PRICE_BASIC_YEAR  text  price ids of Pulp Reader Basic (reader only); without them the app hides Basic
//   PAY_BASIC_LABEL_ES, PAY_BASIC_LABEL_EN  text  e.g. "US$1.49 al mes o US$12.99 al año"
//   TRIAL_DAYS, TRIAL_COMICS  text  the free trial on each device (default 7 days or 10 comics, whichever comes first)
//   FREE_THEMES           text  extra themes open to everyone, comma separated, e.g. "villains" on announcement day.
//                               Cyberpunk and Minimal are always free; the rest need a paid plan. Apps pick it up within minutes.
import { limitsFor, monthLimitsFor } from '../_lib/limits.js';

export function onRequestGet({ env }) {
  const ready = !!(env.PADDLE_CLIENT_TOKEN && env.PADDLE_PRICE_FOUNDER) && env.PAY_OPEN !== '0';
  const body = {
    ready,
    env: env.PADDLE_ENV === 'sandbox' ? 'sandbox' : 'production',
    token: ready ? env.PADDLE_CLIENT_TOKEN : null,
    price: ready ? env.PADDLE_PRICE_FOUNDER : null,
    label: { es: env.PAY_LABEL_ES || '', en: env.PAY_LABEL_EN || '' },
    basic: ready && env.PADDLE_PRICE_BASIC_MONTH ? { month: env.PADDLE_PRICE_BASIC_MONTH, year: env.PADDLE_PRICE_BASIC_YEAR || null, label: { es: env.PAY_BASIC_LABEL_ES || '', en: env.PAY_BASIC_LABEL_EN || '' } } : null,
    trial: { days: +env.TRIAL_DAYS || 7, comics: +env.TRIAL_COMICS || 10 },
    themes: String(env.FREE_THEMES || '').split(',').map(t => t.trim().toLowerCase()).filter(t => /^[a-z]{2,20}$/.test(t)),
    limits: { free: limitsFor(env, 'free'), founder: limitsFor(env, 'founder'), month: { founder: monthLimitsFor(env, 'founder'), pro: monthLimitsFor(env, 'pro') } },
  };
  return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' } });
}
export function onRequest() { return new Response('Use GET.', { status: 405 }); }
