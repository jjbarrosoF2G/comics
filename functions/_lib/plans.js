// Which plan a Paddle price belongs to, and which plan is higher. Used by the webhook (api/paddle.js) and by plan
// changes (_lib/upgrade.js). The order is the same as pulp_plan_rank() in supabase/plan-rank.sql.
export function planRank(plan) {
  if (!plan || plan === 'free') return 0;
  return { basic: 1, plus: 2, pro: 4 }[plan] || 3; // founder, and old standard / lifetime
}
const VARS = { basic: 'PADDLE_PRICE_BASIC', plus: 'PADDLE_PRICE_PLUS', pro: 'PADDLE_PRICE_PRO' };
export const priceOf = (env, plan, per) => env[VARS[plan] + (per === 'year' ? '_YEAR' : '_MONTH')] || null;

// the plan of a price id, or null when no setting names it
export function planOfPrice(env, id) {
  if (!id) return null;
  let map = {}; try { if (env.PADDLE_PLANS) map = JSON.parse(env.PADDLE_PLANS); } catch (e) {}
  if (map[id]) return map[id];
  for (const p in VARS) if (id === priceOf(env, p, 'month') || id === priceOf(env, p, 'year')) return p;
  return id === env.PADDLE_PRICE_FOUNDER ? 'founder' : null;
}
export const itemPrice = it => it && (it.price && it.price.id || it.price_id) || null;

export const paddleApi = env => env.PADDLE_API_BASE || (env.PADDLE_ENV === 'sandbox' ? 'https://sandbox-api.paddle.com' : 'https://api.paddle.com');
