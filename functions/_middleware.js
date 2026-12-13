// app.pulpreader.com serves the Pulp Reader web beta, which lives in /app/ of this Pages project.
// pulpreader.com and www keep serving the landing page untouched.
const NOCACHE = /(^\/$|\.html$|\/sw\.js$|\.webmanifest$)/;
export async function onRequest(ctx) {
  const url = new URL(ctx.request.url);
  // the AI server (functions/api/) answers on every host
  if (!url.hostname.startsWith('app.') || url.pathname.startsWith('/api/')) return ctx.next();
  const inner = new URL(url);
  inner.pathname = '/app' + url.pathname;
  let res = await ctx.env.ASSETS.fetch(new Request(inner, ctx.request));
  // Pages tidies /app/index.html into /app/: keep such redirects on the app's own paths
  const loc = res.headers.get('Location');
  if (loc && res.status >= 300 && res.status < 400) {
    const to = new URL(loc, inner);
    if (to.pathname.startsWith('/app/')) { to.pathname = to.pathname.slice(4); to.host = url.host; }
    return new Response(null, { status: res.status, headers: { Location: to.pathname + to.search } });
  }
  if (NOCACHE.test(url.pathname)) { res = new Response(res.body, res); res.headers.set('Cache-Control', 'no-cache'); }
  return res;
}
