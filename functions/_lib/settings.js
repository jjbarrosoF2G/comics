// Settings changed from the admin panel (pulpreader.com/admin > Interruptores) without touching Cloudflare.
// They live in the Supabase table pulp_settings (supabase/admin.sql) and win over the Cloudflare variable of the
// same name. withSettings(env) answers a copy of env with them applied; it remembers them for a minute, and if
// Supabase can't be reached it answers env as it is, so the app never breaks because of this.
const SB_URL = 'https://moryktiqumyfhhghcgws.supabase.co';
// the only names the panel may set (and the server reads from the table)
export const SETTING_KEYS = ['FREE_THEMES', 'PAY_OPEN', 'TRIAL_DAYS', 'TRIAL_COMICS', 'CLOUD_GB_PLUS', 'CLOUD_GB_PRO', 'CLOUD_GB_FOUNDER', 'AI_LIMITS_FREE', 'AI_LIMITS_PLUS_MONTH', 'AI_LIMITS_PRO_MONTH', 'AI_LIMITS_MONTH', 'AI_CREDITS', 'AI_CREDIT_COST', 'AI_UNLIMITED'];
let memo = { at: 0, rows: null };

export async function readSettings(env, fresh) {
  if (!env.SUPABASE_SECRET_KEY) return {};
  if (!fresh && memo.rows && Date.now() - memo.at < 60e3) return memo.rows;
  try {
    const r = await fetch((env.SUPABASE_URL || SB_URL) + '/rest/v1/pulp_settings?select=key,value', {
      headers: { apikey: env.SUPABASE_SECRET_KEY, Authorization: 'Bearer ' + env.SUPABASE_SECRET_KEY },
      signal: AbortSignal.timeout(2000),
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const rows = {};
    for (const x of await r.json()) if (SETTING_KEYS.includes(x.key) && typeof x.value === 'string') rows[x.key] = x.value;
    memo = { at: Date.now(), rows };
    return rows;
  } catch (e) {
    console.log('settings: using Cloudflare values only,', e.message);
    return memo.rows || {};
  }
}
export function forgetSettings() { memo = { at: 0, rows: null }; }

export async function withSettings(env) {
  const s = await readSettings(env);
  return Object.keys(s).length ? Object.assign({}, env, s) : env;
}
