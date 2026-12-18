// Pulp Reader admin panel server: /api/admin?op=...  (the page is site/admin/, at pulpreader.com/admin)
//
// Every call needs a signed-in Pulp Reader account (Supabase access token as Authorization: Bearer ...) whose email is
// in ADMIN_EMAILS. Anyone else gets 403, and without ADMIN_EMAILS the whole panel is off. The emails live only in
// Cloudflare, never in this public repository.
//
//   GET  ?op=me                       -> { ok, email }
//   GET  ?op=dash                     -> { ok, d }   accounts, plans, AI use, cloud, trial funnel (supabase/admin.sql)
//   GET  ?op=revenue&days=90          -> { ok, r }   completed Paddle sales (needs PADDLE_API_KEY with Transactions: Read)
//   GET  ?op=users&q=text             -> { ok, users }   search by email, note or reference
//   GET  ?op=user&email=x             -> { ok, u }   one person: account, every plan row, AI this month, cloud, changes
//   POST ?op=grant  { email, plan, months | until | never, name, note }  -> { ok, row }   a courtesy plan
//   POST ?op=update { id, plan?, until? | never?, note? }               -> { ok, row }
//   POST ?op=revoke { id, on: true | false }                            -> { ok, row }   switch a plan row off or back on
//   GET  ?op=feedback&asked=&score=&text=1&limit=  -> { ok, items, sum }
//
// Only rows the panel can own are changed: source courtesy or manual. Paddle rows are read-only here (refunds and
// cancellations go through Paddle, and its webhook updates them). Every change is written to pulp_admin_log.
//
// Settings (Cloudflare > Workers & Pages > comics > Settings > Variables and secrets, Production):
//   ADMIN_EMAILS         secret  who may use the panel, comma separated. Required.
//   SUPABASE_SECRET_KEY  secret  already set
//   PADDLE_API_KEY       secret  already set; the Revenue box needs the extra permission Transactions: Read
//   AI_COSTS             text    optional, US$ per use for the AI cost estimate, JSON, e.g. {"translate":0.015}
// Run supabase/admin.sql once in Supabase > SQL Editor.

const SB_URL = 'https://moryktiqumyfhhghcgws.supabase.co';
const SB_KEY = 'sb_publishable_olo4fOR9i7YuN5uoWXj7ww_EsJbLZ9t'; // public key, same one the app uses
const PLANS = ['basic', 'plus', 'pro', 'founder'];
const OWN = ['courtesy', 'manual'];
// US$ per use, from the "costos y margen por plan" doc; override with AI_COSTS
export const AI_COSTS = { identify: 0.0005, explain: 0.001, translate: 0.015, card: 0.075 };

const json = (o, status) => new Response(JSON.stringify(o), { status: status || 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
const fail = (status, code, error) => json({ ok: false, code, error }, status);
const sbBase = env => env.SUPABASE_URL || SB_URL;
const okMail = s => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s) && s.length <= 200;

async function sb(env, path, o) {
  o = o || {};
  const r = await fetch(sbBase(env) + path, {
    method: o.method || 'GET',
    headers: Object.assign({ apikey: env.SUPABASE_SECRET_KEY, Authorization: 'Bearer ' + env.SUPABASE_SECRET_KEY, 'Content-Type': 'application/json' }, o.headers || {}),
    body: o.body ? JSON.stringify(o.body) : undefined,
  });
  const t = await r.text();
  let d = null; try { d = t ? JSON.parse(t) : null; } catch (e) {}
  if (!r.ok) {
    const e = new Error((d && (d.message || d.hint)) || t.slice(0, 200) || ('HTTP ' + r.status));
    e.status = r.status; e.code = d && d.code; throw e;
  }
  return d;
}
const rpc = (env, fn, args) => sb(env, '/rest/v1/rpc/' + fn, { method: 'POST', body: args || {} });

// who is calling, and are they an admin
async function admin(request, env) {
  const auth = request.headers.get('Authorization') || '';
  if (!/^Bearer\s+\S+/.test(auth)) return null;
  const r = await fetch(sbBase(env) + '/auth/v1/user', { headers: { apikey: SB_KEY, Authorization: auth } });
  if (!r.ok) return null;
  const u = await r.json().catch(() => null);
  const email = String(u && u.email || '').toLowerCase();
  if (!u || !u.id || !email || !(u.email_confirmed_at || u.confirmed_at)) return null;
  const list = String(env.ADMIN_EMAILS || '').toLowerCase().split(/[\s,;]+/).filter(Boolean);
  return list.includes(email) ? { id: u.id, email } : false;
}

const slug = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
function untilOf(b) {
  if (b.never) return null;
  if (b.until) { const t = Date.parse(b.until); if (!isFinite(t) || t < Date.now()) throw Object.assign(new Error('La fecha de vencimiento debe ser futura.'), { status: 400 }); return new Date(t).toISOString(); }
  const m = Math.round(+b.months);
  if (!(m >= 1 && m <= 120)) throw Object.assign(new Error('Elige cuántos meses o una fecha.'), { status: 400 });
  const d = new Date(); d.setUTCMonth(d.getUTCMonth() + m); return d.toISOString();
}
const log = (env, who, action, ref, detail) => sb(env, '/rest/v1/pulp_admin_log', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: { who, action, ref, detail } })
  .catch(e => console.log('admin: log failed', e.message));
async function rowById(env, id) {
  if (!/^\d+$/.test(String(id))) throw Object.assign(new Error('Falta el plan.'), { status: 400 });
  const rows = await sb(env, '/rest/v1/pulp_entitlements?id=eq.' + id + '&select=*');
  if (!rows || !rows.length) throw Object.assign(new Error('Ese plan ya no existe.'), { status: 404 });
  return rows[0];
}
async function patch(env, id, body) {
  const rows = await sb(env, '/rest/v1/pulp_entitlements?id=eq.' + id, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: Object.assign({ updated_at: new Date().toISOString() }, body) });
  return rows && rows[0];
}

async function grant(env, me, b) {
  const email = String(b.email || '').trim().toLowerCase();
  if (!okMail(email)) throw Object.assign(new Error('Revisa el correo.'), { status: 400 });
  if (!PLANS.includes(b.plan)) throw Object.assign(new Error('Elige un plan.'), { status: 400 });
  const expires_at = untilOf(b);
  const base = 'courtesy-' + (slug(b.name) || slug(email.split('@')[0]) || 'x');
  const note = String(b.note || '').trim().slice(0, 300) || null;
  // the person's account, if they already signed in, so the plan shows up right away
  let user_id = null;
  try { const u = await rpc(env, 'pulp_admin_user', { p_email: email }); user_id = u && u.user_id || null; } catch (e) {}
  for (let i = 0; i < 5; i++) {
    const ref = i === 0 ? base : base + '-' + new Date().toISOString().slice(0, 10).replace(/-/g, '') + (i > 1 ? '-' + i : '');
    try {
      const rows = await sb(env, '/rest/v1/pulp_entitlements', { method: 'POST', headers: { Prefer: 'return=representation' }, body: { ref, email, user_id, plan: b.plan, source: 'courtesy', expires_at, note } });
      const row = rows && rows[0];
      await log(env, me.email, 'grant', ref, { email, plan: b.plan, expires_at, note });
      return row;
    } catch (e) { if (e.code !== '23505') throw e; } // that reference is taken: try the next one
  }
  throw new Error('No pude crear una referencia única.');
}

async function update(env, me, b) {
  const row = await rowById(env, b.id);
  if (!OWN.includes(row.source)) throw Object.assign(new Error('Los planes pagados con Paddle se cambian en Paddle.'), { status: 409 });
  const body = {};
  if (b.plan != null) { if (!PLANS.includes(b.plan)) throw Object.assign(new Error('Elige un plan.'), { status: 400 }); body.plan = b.plan; }
  if (b.never || b.until || b.months) body.expires_at = untilOf(b);
  if (b.note != null) body.note = String(b.note).trim().slice(0, 300) || null;
  if (!Object.keys(body).length) return row;
  const out = await patch(env, row.id, body);
  await log(env, me.email, 'update', row.ref, { before: { plan: row.plan, expires_at: row.expires_at, note: row.note }, after: body });
  return out;
}

async function revoke(env, me, b) {
  const row = await rowById(env, b.id);
  if (!OWN.includes(row.source)) throw Object.assign(new Error('Los planes pagados con Paddle se reembolsan o cancelan en Paddle.'), { status: 409 });
  const on = !!b.on;
  const out = await patch(env, row.id, { revoked: !on });
  await log(env, me.email, on ? 'restore' : 'revoke', row.ref, { email: row.email, plan: row.plan });
  return out;
}

// completed Paddle sales of the last N days, summed by currency and plan
async function revenue(env, days) {
  if (!env.PADDLE_API_KEY) return { error: 'Falta PADDLE_API_KEY.' };
  const base = env.PADDLE_API_BASE || (env.PADDLE_ENV === 'sandbox' ? 'https://sandbox-api.paddle.com' : 'https://api.paddle.com');
  const since = new Date(Date.now() - days * 864e5).toISOString();
  const prices = {};
  try { Object.assign(prices, JSON.parse(env.PADDLE_PLANS || '{}')); } catch (e) {}
  for (const [k, p] of [['PADDLE_PRICE_FOUNDER', 'founder'], ['PADDLE_PRICE_BASIC_MONTH', 'basic'], ['PADDLE_PRICE_BASIC_YEAR', 'basic'], ['PADDLE_PRICE_PLUS_MONTH', 'plus'], ['PADDLE_PRICE_PLUS_YEAR', 'plus'], ['PADDLE_PRICE_PRO_MONTH', 'pro'], ['PADDLE_PRICE_PRO_YEAR', 'pro']]) if (env[k]) prices[env[k]] = p;
  let url = base + '/transactions?status=completed&per_page=200&order_by=billed_at[DESC]&billed_at[GTE]=' + encodeURIComponent(since);
  const out = { days, n: 0, by: {}, daily: {}, recent: [] };
  for (let page = 0; url && page < 10; page++) {
    const r = await fetch(url, { headers: { Authorization: 'Bearer ' + env.PADDLE_API_KEY } });
    if (r.status === 403) return { error: 'La clave de Paddle no tiene permiso para leer ventas. En Paddle > Developer tools > Authentication, edita la API key y agrega Transactions: Read.' };
    if (!r.ok) return { error: 'Paddle respondió ' + r.status + '.' };
    const j = await r.json();
    for (const t of j.data || []) {
      const tot = t.details && t.details.totals || {}, cur = tot.currency_code || t.currency_code || 'USD';
      const item = (t.items || [])[0] || {}, pid = item.price && item.price.id || item.price_id;
      const plan = prices[pid] || 'otro', cycle = item.price && item.price.billing_cycle ? item.price.billing_cycle.interval : '';
      const total = (+tot.total || 0) / 100, earn = (+tot.earnings || 0) / 100;
      const k = cur, g = out.by[k] = out.by[k] || { total: 0, earnings: 0, n: 0, plans: {} };
      g.total += total; g.earnings += earn; g.n++;
      const pk = plan + (cycle ? '-' + cycle : ''); const pg = g.plans[pk] = g.plans[pk] || { n: 0, total: 0 }; pg.n++; pg.total += total;
      const day = String(t.billed_at || t.created_at || '').slice(0, 10);
      out.daily[day] = (out.daily[day] || 0) + (cur === 'USD' ? total : 0);
      out.n++;
      if (out.recent.length < 15) out.recent.push({ at: t.billed_at || t.created_at, plan: pk, total, cur, id: t.id });
    }
    url = j.meta && j.meta.pagination && j.meta.pagination.has_more ? j.meta.pagination.next : null;
  }
  return out;
}

async function feedback(env, p) {
  const q = ['select=at,asked,score,comment,email,st,plan,lang,dev,country', 'order=at.desc', 'limit=' + Math.min(500, Math.max(1, +p.get('limit') || 100))];
  const asked = p.get('asked'); if (/^(menu|first|trial)$/.test(asked || '')) q.push('asked=eq.' + asked);
  const sc = p.get('score'); if (sc === 'bad') q.push('score=lte.2'); else if (sc === 'good') q.push('score=gte.4'); else if (/^[1-5]$/.test(sc || '')) q.push('score=eq.' + sc);
  if (p.get('text') === '1') q.push('comment=not.is.null');
  const [items, sum] = await Promise.all([sb(env, '/rest/v1/pulp_feedback?' + q.join('&')), sb(env, '/rest/v1/pulp_feedback_summary?select=*')]);
  return { items, sum };
}

export async function onRequest({ request, env }) {
  if (!env.ADMIN_EMAILS) return fail(503, 'off', 'El panel está apagado: falta ADMIN_EMAILS en Cloudflare.');
  if (!env.SUPABASE_SECRET_KEY) return fail(503, 'off', 'Falta SUPABASE_SECRET_KEY en Cloudflare.');
  const me = await admin(request, env);
  if (me === null) return fail(401, 'signin', 'Inicia sesión.');
  if (!me) return fail(403, 'not_admin', 'Esta cuenta no tiene acceso al panel.');
  const p = new URL(request.url).searchParams, op = p.get('op') || '';
  const post = request.method === 'POST';
  if (!post && request.method !== 'GET') return fail(405, 'method', 'Use GET or POST.');
  try {
    if (!post && op === 'me') return json({ ok: true, email: me.email });
    if (!post && op === 'dash') {
      let costs = Object.assign({}, AI_COSTS); try { if (env.AI_COSTS) Object.assign(costs, JSON.parse(env.AI_COSTS)); } catch (e) {}
      return json({ ok: true, d: await rpc(env, 'pulp_admin_dashboard'), costs, cloudGb: { plus: +env.CLOUD_GB_PLUS || 20, pro: +env.CLOUD_GB || 100 } });
    }
    if (!post && op === 'revenue') return json({ ok: true, r: await revenue(env, Math.min(365, Math.max(1, +p.get('days') || 90))) });
    if (!post && op === 'users') return json({ ok: true, users: await rpc(env, 'pulp_admin_users', { p_q: String(p.get('q') || '').slice(0, 100), p_limit: 100 }) });
    if (!post && op === 'user') {
      const email = String(p.get('email') || '').trim().toLowerCase();
      if (!okMail(email)) return fail(400, 'email', 'Revisa el correo.');
      return json({ ok: true, u: await rpc(env, 'pulp_admin_user', { p_email: email }) });
    }
    if (!post && op === 'feedback') return json(Object.assign({ ok: true }, await feedback(env, p)));
    if (post) {
      const b = await request.json().catch(() => ({}));
      if (op === 'grant') return json({ ok: true, row: await grant(env, me, b) });
      if (op === 'update') return json({ ok: true, row: await update(env, me, b) });
      if (op === 'revoke') return json({ ok: true, row: await revoke(env, me, b) });
    }
    return fail(400, 'op', 'Operación desconocida.');
  } catch (e) {
    console.log('admin:', op, e.status, e.code, e.message);
    if (e.code === 'PGRST202' || e.code === '42883' || /pulp_admin_/.test(e.message || '') && e.status === 404) return fail(503, 'sql', 'Falta correr supabase/admin.sql en Supabase.');
    return fail(e.status >= 400 && e.status < 500 ? e.status : 500, 'error', e.message || 'Algo falló.');
  }
}
