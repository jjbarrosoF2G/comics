// Exchange rates for the plan prices on pulpreader.com: GET /api/fx
// The landing and the pricing page show an approximate price in the visitor's currency next to the US$ price.
// We always charge in US dollars through Paddle; this is only a guide. Rates come once a day from the free
// ExchangeRate-API (open.er-api.com, no key; the page credits it) and are kept in Cloudflare's cache for 6 hours.
// The answer also carries the visitor's country (from Cloudflare) so the page can pick their currency by default.
// No cookies, nothing stored about the visitor.
export const CURRENCIES = ['USD', 'MXN', 'EUR', 'ARS', 'COP', 'CLP', 'PEN', 'BRL', 'UYU', 'GTQ', 'CRC', 'DOP', 'BOB', 'PYG', 'HNL', 'NIO', 'GBP', 'CAD'];
const SRC = 'https://open.er-api.com/v6/latest/USD';
const TTL = 6 * 3600;

async function rates(ctx) {
  const cache = caches.default, key = new Request('https://pulpreader.com/api/fx?rates');
  const hit = await cache.match(key);
  if (hit) return hit.json();
  const r = await fetch(SRC, { cf: { cacheTtl: TTL } });
  if (!r.ok) throw new Error('source ' + r.status);
  const j = await r.json();
  if (j.result !== 'success' || !j.rates) throw new Error('source answer');
  const out = { date: new Date((j.time_last_update_unix || Date.now() / 1000) * 1000).toISOString().slice(0, 10), rates: {} };
  for (const c of CURRENCIES) if (typeof j.rates[c] === 'number' && j.rates[c] > 0) out.rates[c] = j.rates[c];
  ctx.waitUntil(cache.put(key, new Response(JSON.stringify(out), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=' + TTL } })));
  return out;
}

export async function onRequestGet(ctx) {
  const country = (ctx.request.cf && ctx.request.cf.country) || '';
  try {
    const r = await rates(ctx);
    return Response.json({ base: 'USD', date: r.date, rates: r.rates, country, source: 'https://www.exchangerate-api.com' },
      { headers: { 'Cache-Control': 'private, max-age=3600' } });
  } catch (e) {
    return Response.json({ error: 'rates_unavailable', country }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
