// app.pulpreader.com serves the Pulp Reader web beta, which lives in /app/ of this Pages project.
// pulpreader.com and www keep serving the landing page untouched.
// It also decides who may show the app inside an <iframe>: only the embed reader (/embed), only on the sites in
// EMBED_FRAME_ANCESTORS, and it only loads manifests, images and comic files from EMBED_SOURCES. The rest of the app
// can't be framed by anyone.
const NOCACHE = /(^\/$|\.html$|\/sw\.js$|\.webmanifest$)/;
const EMBED = /^\/app\/embed(\.html)?$/;
// sites that may put /embed in an iframe (CSP frame-ancestors syntax)
const FRAME_DEFAULT = "https://lexluthorslair.com https://*.lexluthorslair.com https://pulpreader.com https://*.pulpreader.com http://localhost:* http://127.0.0.1:*";
// hosts the embed reader may read from, besides Pulp itself (bare host names, *.host for every subdomain)
const SOURCES_DEFAULT = "lexluthorslair.com *.lexluthorslair.com";

const list = (v, d) => String(v || d).split(/[\s,]+/).filter(Boolean);

function embedHeaders(h, env) {
  const frame = list(env.EMBED_FRAME_ANCESTORS, FRAME_DEFAULT).filter(s => /^(https?:\/\/[\w*.-]+(:(\d+|\*))?|'self')$/.test(s));
  const src = list(env.EMBED_SOURCES, SOURCES_DEFAULT).map(s => s.replace(/^https?:\/\//, '').replace(/\/.*$/, '')).filter(s => /^(\*\.)?[\w-]+(\.[\w-]+)+$/.test(s));
  const hosts = src.map(s => 'https://' + s).join(' ');
  h.set('Content-Security-Policy', [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    `img-src 'self' data: blob: ${hosts}`,
    `connect-src 'self' ${hosts}`,
    "worker-src 'self' blob:",
    `frame-ancestors 'self' ${frame.join(' ')}`,
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; '));
  h.delete('X-Frame-Options');
  h.set('Cache-Control', 'no-cache');
  return src;
}

export async function onRequest(ctx) {
  const url = new URL(ctx.request.url);
  // the AI server (functions/api/) answers on every host
  if (url.pathname.startsWith('/api/')) return ctx.next();
  const onApp = url.hostname.startsWith('app.');
  const path = onApp ? '/app' + url.pathname : url.pathname;
  if (!path.startsWith('/app/')) return ctx.next();
  let res;
  if (onApp) {
    const inner = new URL(url);
    inner.pathname = path;
    res = await ctx.env.ASSETS.fetch(new Request(inner, ctx.request));
    // Pages tidies /app/index.html into /app/: keep such redirects on the app's own paths
    const loc = res.headers.get('Location');
    if (loc && res.status >= 300 && res.status < 400) {
      const to = new URL(loc, inner);
      if (to.pathname.startsWith('/app/')) { to.pathname = to.pathname.slice(4); to.host = url.host; }
      return new Response(null, { status: res.status, headers: { Location: to.pathname + to.search } });
    }
  } else {
    res = await ctx.next();
  }
  res = new Response(res.body, res);
  if (EMBED.test(path) && res.ok) {
    const src = embedHeaders(res.headers, ctx.env);
    // the page shows a clear message for other hosts: give it the same list as the CSP
    // embed.js?v= changes with every deploy, so a browser never runs an old reader with a new page
    const v = String(ctx.env.CF_PAGES_COMMIT_SHA || res.headers.get('ETag') || Date.now()).replace(/[^\w]/g, '').slice(0, 12);
    const html = (await res.text()).replace(/(<meta name="pulp-embed-src" content=")[^"]*/, '$1self ' + src.join(' ')).replace('__EMBED_V__', v);
    return new Response(html, res);
  }
  // everything else in the app: nobody may frame it
  res.headers.set('Content-Security-Policy', "frame-ancestors 'none'");
  res.headers.set('X-Frame-Options', 'DENY');
  if (onApp && NOCACHE.test(url.pathname)) res.headers.set('Cache-Control', 'no-cache');
  if (/^\/app\/embed\.js$/.test(path)) res.headers.set('Cache-Control', 'no-cache');
  return res;
}
