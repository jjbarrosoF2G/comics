// Daily AI limits per person, shared by the AI server (api/ai.js) and the payment config (api/pay.js).
// Paid plans (founder, plus): LIMITS, override with the AI_LIMITS variable, e.g. {"identify":100,"translate":60,"explain":30}.
// Free: a taste of each feature, override with AI_LIMITS_FREE.
// Until supabase/founders.sql is run, the counter reports no plan and everyone gets LIMITS (beta behaviour).
export const LIMITS = { identify: 100, translate: 40, explain: 30 };
export const FREE_LIMITS = { identify: 30, translate: 3, explain: 3 };
export function limitsFor(env, plan) {
  // Basic pays for the reader only, so its AI is the free taste
  const free = plan === 'free' || plan === 'basic', base = free ? FREE_LIMITS : LIMITS, v = free ? env.AI_LIMITS_FREE : env.AI_LIMITS;
  try { if (v) return Object.assign({}, base, JSON.parse(v)); } catch (e) {}
  return Object.assign({}, base);
}
