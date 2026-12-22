// Moving a paying person to a higher plan (Plus or Pro) by changing the Paddle subscription they already have, so they
// never pay for two. Called by api/account.js (op=upgrade-quote and op=upgrade) after Supabase checked who is asking.
//
// Paddle charges only the difference for the time left in the period (proration_billing_mode prorated_immediately) and
// leaves the plan as it was if the card fails (on_payment_failure prevent_change). The new plan reaches the account the
// usual way: Paddle sends transaction.completed to api/paddle.js.
// The API key needs Transactions: Read, Subscriptions: Read and Subscriptions: Write.
import { planRank, planOfPrice, priceOf, itemPrice, paddleApi } from './plans.js';

const SB_URL = 'https://moryktiqumyfhhghcgws.supabase.co';
const TARGETS = ['plus', 'pro'];
const stop = (status, code, extra) => Object.assign(new Error(code), { status, code, extra });

async function paddle(env, method, path, body) {
  const r = await fetch(paddleApi(env) + path, { method, headers: { Authorization: 'Bearer ' + env.PADDLE_API_KEY, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (r.ok) return j.data;
  const code = j.error && j.error.code || '';
  console.log('upgrade: paddle', method, path.split('?')[0], r.status, code, j.error && j.error.detail || '');
  if (r.status === 401 || r.status === 403) throw stop(503, 'not_set_up'); // the key lacks a permission
  if (/declin|payment/.test(code)) throw stop(402, 'declined');
  throw stop(502, 'paddle');
}

// this person's live Paddle subscription with the highest plan, or null (free, courtesy plan, already cancelled)
async function findSubscription(env, user) {
  const r = await fetch((env.SUPABASE_URL || SB_URL) + '/rest/v1/pulp_entitlements?select=ref,expires_at&source=eq.paddle&revoked=is.false&user_id=eq.' + encodeURIComponent(user.id) + '&order=created_at.desc&limit=30', { headers: { apikey: env.SUPABASE_SECRET_KEY } });
  if (!r.ok) throw stop(502, 'error');
  const refs = (await r.json()).filter(x => /^txn_\w+$/.test(x.ref) && (!x.expires_at || Date.parse(x.expires_at) > Date.now())).map(x => x.ref);
  if (!refs.length) return null;
  const txns = await paddle(env, 'GET', '/transactions?per_page=30&id=' + refs.join(','));
  const ids = [...new Set((txns || []).map(t => t.subscription_id).filter(Boolean))];
  if (!ids.length) return null;
  const subs = (await paddle(env, 'GET', '/subscriptions?per_page=30&id=' + ids.join(','))) || [];
  const live = subs.filter(s => s.status === 'active' || s.status === 'past_due' || s.status === 'trialing').map(s => ({ sub: s, plan: planOfSub(env, s) }));
  live.sort((a, b) => planRank(b.plan) - planRank(a.plan));
  return live[0] || null;
}
export function planOfSub(env, sub) {
  const plans = (sub.items || []).map(it => planOfPrice(env, itemPrice(it))).filter(Boolean);
  return plans.sort((a, b) => planRank(b) - planRank(a))[0] || null;
}

// the change Paddle gets: the plan's price is swapped, anything else on the subscription stays
function change(env, sub, plan, per) {
  const keep = (sub.items || []).filter(it => !planOfPrice(env, itemPrice(it))).map(it => ({ price_id: itemPrice(it), quantity: it.quantity || 1 }));
  return { items: [{ price_id: priceOf(env, plan, per), quantity: 1 }].concat(keep), proration_billing_mode: 'prorated_immediately', on_payment_failure: 'prevent_change' };
}
// amounts are in the currency's smallest unit (cents), as Paddle sends them
async function quote(env, sub, plan, per) {
  const p = await paddle(env, 'PATCH', '/subscriptions/' + sub.id + '/preview', change(env, sub, plan, per));
  const now = p.immediate_transaction && p.immediate_transaction.details && p.immediate_transaction.details.totals;
  const later = p.recurring_transaction_details && p.recurring_transaction_details.totals;
  if (!now || !later) { console.log('upgrade: preview without totals', sub.id); throw stop(502, 'paddle'); }
  return { per, today: +now.grand_total, then: +later.grand_total, currency: now.currency_code || p.currency_code, next: p.next_billed_at };
}

async function ready(env, user, plan) {
  if (!TARGETS.includes(plan)) throw stop(400, 'bad_plan');
  if (!env.PADDLE_API_KEY || !env.SUPABASE_SECRET_KEY) throw stop(503, 'not_set_up');
  if (env.PAY_OPEN === '0') throw stop(503, 'closed');
  const cur = await findSubscription(env, user);
  if (!cur) return null;
  if (!cur.plan) throw stop(409, 'by_hand'); // a price we do not know: never guess with someone's money
  if (cur.sub.status === 'past_due') throw stop(409, 'past_due');
  if (planRank(cur.plan) >= planRank(plan)) return Object.assign(cur, { done: true });
  if (cur.sub.scheduled_change) throw stop(409, 'scheduled'); // set to cancel or pause: that comes first
  // a yearly subscription stays yearly: going monthly would leave a credit instead of a charge
  cur.pers = (cur.sub.billing_cycle && cur.sub.billing_cycle.interval === 'year' ? ['year'] : ['month', 'year']).filter(per => priceOf(env, plan, per));
  if (!cur.pers.length) throw stop(503, 'closed');
  return cur;
}

// what each way of paying costs today and later. { none: true } = nothing to change, the app opens a normal checkout
export async function upgradeQuote(env, user, plan) {
  const cur = await ready(env, user, plan);
  if (!cur) return { none: true };
  if (cur.done) return { done: true };
  return { from: cur.plan, plan, options: await Promise.all(cur.pers.map(per => quote(env, cur.sub, plan, per))) };
}

// does it. shown = the amount the person agreed to; if today's is higher (the plan renewed meanwhile), ask again
export async function upgradeDo(env, user, plan, per, shown) {
  const cur = await ready(env, user, plan);
  if (!cur) return { none: true };
  if (cur.done) return { done: true };
  if (!cur.pers.includes(per) || !Number.isInteger(shown)) throw stop(400, 'bad_plan');
  const q = await quote(env, cur.sub, plan, per);
  if (q.today > shown + 5) throw stop(409, 'changed');
  await paddle(env, 'PATCH', '/subscriptions/' + cur.sub.id, change(env, cur.sub, plan, per));
  console.log('upgrade:', cur.sub.id, cur.plan, '->', plan, per);
  return { done: true };
}
