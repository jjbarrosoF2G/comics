// Pulp Reader usage dashboard: GET /api/stats?k=<STATS_KEY>  ->  a small private page with the counts from
// supabase/stats.sql (how many people try the app, keep reading, reach the end of the trial and pay).
// Settings: STATS_KEY (secret, any long random text; without it the page is off), SUPABASE_SECRET_KEY.
const SB_URL = 'https://moryktiqumyfhhghcgws.supabase.co';
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function same(a, b) { if (a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; }
const page = (body, status) => new Response('<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Pulp Reader · uso</title><style>body{font:15px/1.45 system-ui,sans-serif;background:#0b0b10;color:#eee;margin:0;padding:20px;max-width:980px}h1{font-size:22px;margin:0 0 4px}h2{font-size:16px;margin:28px 0 8px;color:#ff3fb4}.mut{color:#a1a1aa;font-size:13px}.fun{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}.k{border:1px solid #333;border-radius:12px;padding:10px 12px}.k b{display:block;font-size:26px}.k span{color:#a1a1aa;font-size:13px}.op{border:1px solid #333;border-radius:12px;padding:10px 12px;margin:0 0 8px}.op .f{font-size:22px;margin-right:6px}.op .c{white-space:pre-wrap;margin:6px 0 4px}.op a{color:#7dd3fc}.wrap{overflow-x:auto}table{border-collapse:collapse;font-size:13px;white-space:nowrap}th,td{padding:5px 9px;border-bottom:1px solid #26262c;text-align:right}th:first-child,td:first-child{text-align:left}th{color:#a1a1aa;font-weight:600}</style></head><body>' + body + '</body></html>',
  { status: status || 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'Referrer-Policy': 'no-referrer' } });

const FUNNEL = [['people', 'Personas (equipos)'], ['added_a_comic', 'Agregaron un cómic'], ['read_1_or_more', 'Leyeron 1 o más'], ['read_3_or_more', 'Leyeron 3 o más'], ['came_back_another_day', 'Volvieron otro día'], ['signed_in', 'Iniciaron sesión'], ['trial_ended', 'Terminaron la prueba'], ['saw_plans_wall', 'Vieron los planes al terminar'], ['opened_checkout', 'Abrieron el pago'], ['paid', 'Pagaron']];
const DAILY = [['day', 'Día'], ['new_people', 'Nuevos'], ['active_people', 'Activos'], ['people_reading', 'Leyendo'], ['comics_opened', 'Cómics abiertos'], ['comics_added', 'Cómics agregados'], ['trials_ended', 'Pruebas terminadas'], ['saw_plans_wall', 'Vieron planes'], ['opened_checkout', 'Abrieron pago'], ['payments', 'Pagos'], ['sign_ins', 'Sesiones']];
const WHERE = [['country', 'País'], ['people', 'Personas'], ['phone', 'Teléfono'], ['tablet', 'Tableta'], ['desktop', 'Computadora'], ['installed', 'Instalada'], ['english', 'En inglés'], ['paid', 'Pagaron']];
const FB_SUM = [['asked', 'Dónde'], ['answers', 'Respuestas'], ['avg_score', 'Promedio (1-5)'], ['unhappy', '😣🙁'], ['happy', '🙂😍'], ['with_comment', 'Con comentario'], ['with_email', 'Con correo']];
const FB_WHERE = { menu: 'Botón "Danos tu opinión"', first: 'Al terminar su 1er cómic', trial: 'Al acabar la prueba' };
const FACES = ['', '😣', '🙁', '😐', '🙂', '😍'];
const mx = iso => { try { return new Date(iso).toLocaleString('es-MX', { timeZone: 'America/Mexico_City', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (e) { return iso; } };
const table = (rows, cols) => rows.length ? '<div class="wrap"><table><tr>' + cols.map(c => '<th>' + c[1] + '</th>').join('') + '</tr>' + rows.map(r => '<tr>' + cols.map(c => '<td>' + esc(r[c[0]]) + '</td>').join('') + '</tr>').join('') + '</table></div>' : '<p class="mut">Sin datos todavía.</p>';

export async function onRequestGet({ request, env }) {
  const k = (new URL(request.url).searchParams.get('k') || '').trim(), want = String(env.STATS_KEY || '').trim();
  // say which one is wrong (the key itself is never shown): no STATS_KEY in this deployment, or a different one
  if (!want) return page('<h1>Falta STATS_KEY</h1><p class="mut">Esta versión del sitio no tiene la variable STATS_KEY. Agrégala en Cloudflare &gt; comics &gt; Settings &gt; Variables and secrets, en <b>Production</b>, y vuelve a desplegar (Deployments &gt; la última de producción &gt; Retry deployment).</p>', 404);
  if (!same(k, want)) return page('<h1>Clave incorrecta</h1><p class="mut">La clave del enlace no coincide con STATS_KEY.</p>', 404);
  if (!env.SUPABASE_SECRET_KEY) return page('<h1>Falta SUPABASE_SECRET_KEY</h1>', 503);
  const get = async view => {
    const r = await fetch((env.SUPABASE_URL || SB_URL) + '/rest/v1/' + view + (view.indexOf('?') > 0 ? '&limit=40' : view === 'pulp_stats_daily' ? '?limit=60' : '?limit=40'), { headers: { apikey: env.SUPABASE_SECRET_KEY, Authorization: 'Bearer ' + env.SUPABASE_SECRET_KEY } });
    if (!r.ok) throw new Error(view + ': ' + r.status + ' ' + (await r.text()).slice(0, 200));
    return r.json();
  };
  let f, d, w;
  try { [f, d, w] = await Promise.all([get('pulp_stats_funnel'), get('pulp_stats_daily'), get('pulp_stats_where')]); }
  catch (e) { return page('<h1>No pude leer las cifras</h1><p class="mut">¿Ya corriste supabase/stats.sql en Supabase?</p><pre>' + esc(e.message) + '</pre>', 502); }
  // opinions: separate, so the page still works before supabase/feedback.sql is run
  let fb = '';
  try {
    const [sum, last] = await Promise.all([get('pulp_feedback_summary'), get('pulp_feedback?order=at.desc&select=at,asked,score,comment,email,st,plan,lang,dev,country')]);
    const rows = sum.map(r => Object.assign({}, r, { asked: FB_WHERE[r.asked] || r.asked }));
    fb = '<h2>Opiniones</h2>' + table(rows, FB_SUM)
      + (last.length ? '<p class="mut">Las 40 más recientes (hora de Ciudad de México).</p>' + last.map(o => '<div class="op"><span class="f">' + (FACES[o.score] || '·') + '</span><b>' + esc(FB_WHERE[o.asked] || o.asked) + '</b> <span class="mut">· ' + esc(mx(o.at)) + ' · ' + esc([o.st === 'paid' ? 'pagó' : o.st === 'over' ? 'prueba terminada' : o.st === 'trial' ? 'en prueba' : '', o.plan, o.lang, o.dev, o.country].filter(Boolean).join(' · ')) + '</span>'
        + (o.comment ? '<div class="c">' + esc(o.comment) + '</div>' : '') + (o.email ? '<div><a href="mailto:' + esc(o.email) + '">' + esc(o.email) + '</a></div>' : '') + '</div>').join('') : '');
  } catch (e) { fb = '<h2>Opiniones</h2><p class="mut">Todavía no puedo leerlas. ¿Ya corriste supabase/feedback.sql en Supabase?</p>'; }
  const t = f[0] || {};
  const body = '<h1>Pulp Reader · uso</h1><p class="mut">Cifras anónimas: cada "persona" es un equipo o navegador. Los días van en hora de Ciudad de México. Las visitas a la web están en Cloudflare &gt; Web Analytics.</p>'
    + '<h2>Desde el inicio</h2><div class="fun">' + FUNNEL.map(([c, l]) => '<div class="k"><b>' + esc(t[c] || 0) + '</b><span>' + l + '</span></div>').join('') + '</div>'
    + fb
    + '<h2>Por día (últimos 60)</h2>' + table(d, DAILY)
    + '<h2>Dónde y con qué (90 días)</h2>' + table(w, WHERE);
  return page(body);
}
export function onRequest() { return new Response('Use GET.', { status: 405 }); }
