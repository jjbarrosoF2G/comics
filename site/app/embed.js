// Pulp Reader embed mode: app.pulpreader.com/embed?m=<manifest.json> | ?src=<file.cbz|file.pdf> [&p=3] [&lang=en|es] [&dl=1] [&mode=auto|page|spread|panel|scroll] [&flip=0]
// A small reader for other sites' <iframe>s. It keeps nothing: no library, account, trial, stats, cookies,
// localStorage, IndexedDB or service worker. Pages load one at a time (the current one, then the next).
// Sources are limited to the hosts in <meta name="pulp-embed-src">; the server sends the same list as CSP.
(function () {
  'use strict';
  var Q = new URLSearchParams(location.search);
  var VER = '2026-12-19';   // shown in the console, to check which reader a page runs
  try { console.info('[pulp embed] ' + VER + (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches ? ' · reduced motion: no page curl' : '')); } catch (e) {}
  var $ = function (id) { return document.getElementById(id); };
  var inFrame = window.parent !== window;

  // ---------- language ----------
  var T = {
    en: { prev: 'Previous', next: 'Next', end: 'End', page: 'Page', dl: 'Download images', fs: 'Full screen', fsx: 'Exit full screen',
      view: 'View', save: 'Download', again: 'Read again from the start', made: 'Read with', newTab: 'opens in a new tab', close: 'Close', pageFail: 'This page didn\'t load.',
      cover: 'Cover', loading: 'Loading…', modes: 'Reading mode',
      m_auto: 'Auto', m_page: '1 page', m_spread: '2 pages', m_panel: 'Panels', m_scroll: 'Infinite scroll',
      notAllowed: ['This comic can\'t be shown here', 'Pulp Reader only opens previews from approved sites.'],
      noSource: ['Nothing to read', 'Add ?m= with a manifest URL, or ?src= with a CBZ or PDF.'],
      loadFail: ['Couldn\'t load the comic', 'Check the link, and that the site lets Pulp Reader read it (CORS headers).'],
      badFmt: ['Unsupported file', 'Use a JSON manifest, a CBZ or a PDF.'],
      empty: ['No pages', 'The manifest has no pages to show.'] },
    es: { prev: 'Anterior', next: 'Siguiente', end: 'Fin', page: 'Página', dl: 'Descargar imágenes', fs: 'Pantalla completa', fsx: 'Salir de pantalla completa',
      view: 'Ver', save: 'Descargar', again: 'Leer otra vez desde el inicio', made: 'Leído con', newTab: 'se abre en una pestaña nueva', close: 'Cerrar', pageFail: 'Esta página no cargó.',
      cover: 'Portada', loading: 'Cargando…', modes: 'Modo de lectura',
      m_auto: 'Auto', m_page: '1 página', m_spread: '2 páginas', m_panel: 'Viñetas', m_scroll: 'Infinite scroll',
      notAllowed: ['Este cómic no se puede mostrar aquí', 'Pulp Reader solo abre previews de sitios aprobados.'],
      noSource: ['No hay nada que leer', 'Agrega ?m= con la URL de un manifiesto, o ?src= con un CBZ o PDF.'],
      loadFail: ['No pude cargar el cómic', 'Revisa el enlace y que el sitio permita que Pulp Reader lo lea (encabezados CORS).'],
      badFmt: ['Archivo no compatible', 'Usa un manifiesto JSON, un CBZ o un PDF.'],
      empty: ['Sin páginas', 'El manifiesto no tiene páginas que mostrar.'] }
  };
  var lang = (Q.get('lang') || '').toLowerCase();
  if (!T[lang]) lang = /^es\b/i.test(navigator.language || '') ? 'es' : 'en';
  var L = T[lang];
  document.documentElement.lang = lang;

  // ---------- allowed sources ----------
  var ALLOW = (document.querySelector('meta[name="pulp-embed-src"]') || {}).content || 'self';
  ALLOW = ALLOW.split(/[\s,]+/).filter(Boolean);
  function allowed(u) {
    var url;
    try { url = new URL(u, location.href); } catch (e) { return false; }
    if (url.origin === location.origin) return ALLOW.indexOf('self') >= 0 || ALLOW.indexOf("'self'") >= 0;
    if (url.protocol !== 'https:') return false;
    var h = url.hostname.toLowerCase();
    return ALLOW.some(function (a) {
      a = a.toLowerCase().replace(/^https:\/\//, '').replace(/\/.*$/, '');
      if (a.indexOf('*.') === 0) { var base = a.slice(2); return h.length > base.length && h.slice(-base.length - 1) === '.' + base; }
      return h === a;
    });
  }
  function abs(u, base) { try { return new URL(u, base || location.href).href; } catch (e) { return ''; } }
  function str(v, max) { return typeof v === 'string' ? v.trim().slice(0, max || 200) : ''; }

  // ---------- parent page ----------
  function post(msg) { if (inFrame) try { window.parent.postMessage(msg, '*'); } catch (e) {} }

  // ---------- state ----------
  var items = [];      // {kind:'img'|'zip'|'pdf'|'end', src, entry, n, label}
  var total = 0;       // comic pages, not counting the end page
  var cur = 0, title = '', credit = '', endInfo = null, endSent = false;
  var zip = null, pdf = null;
  var track = $('track'), stage = $('stage');
  var slides = [];

  function note(pair, detail) {
    $('noteH').textContent = pair[0];
    $('noteP').textContent = pair[1] + (detail ? ' (' + detail + ')' : '');
    $('note').classList.add('on');
    $('count').textContent = '';
    $('prev').disabled = $('next').disabled = true;
  }

  // ---------- open ----------
  async function start() {
    $('prevT').textContent = L.prev; $('nextT').textContent = L.next;
    $('prev').setAttribute('aria-label', L.prev); $('next').setAttribute('aria-label', L.next);
    $('fsBtn').title = L.fs; $('fsBtn').setAttribute('aria-label', L.fs);
    $('dlBtn').title = L.dl; $('dlBtn').setAttribute('aria-label', L.dl); $('sheetH').textContent = L.dl;
    $('sheetX').setAttribute('aria-label', L.close);
    $('modeBtn').title = L.modes; $('modeBtn').setAttribute('aria-label', L.modes);
    $('count').textContent = L.loading;
    var m = Q.get('m'), src = Q.get('src');
    if (!m && !src) return note(L.noSource);
    var url = abs(m || src);
    if (!url || !allowed(url)) return note(L.notAllowed);
    try {
      if (m) await openManifest(url);
      else {
        var kind = /\.pdf($|[?#])/i.test(url) ? 'pdf' : /\.(cbz|zip)($|[?#])/i.test(url) ? 'zip' : '';
        if (!kind) {
          var h = await fetch(url, { method: 'HEAD', credentials: 'omit' }).catch(function () { return null; });
          var ct = h && h.headers.get('content-type') || '';
          kind = /pdf/i.test(ct) ? 'pdf' : /zip|cbz|octet/i.test(ct) ? 'zip' : '';
        }
        if (!kind) return note(L.badFmt);
        title = decodeURIComponent(url.split(/[?#]/)[0].split('/').pop() || '').replace(/\.(cbz|zip|pdf)$/i, '').replace(/[_+]/g, ' ');
        if (kind === 'zip') await openZip(url); else await openPdf(url);
      }
    } catch (e) {
      console.warn('[pulp embed]', e);
      return note(e && e.notAllowed ? L.notAllowed : L.loadFail, e && e.message ? String(e.message).slice(0, 80) : '');
    }
    if (!total) return note(L.empty);
    if (endInfo) items.push({ kind: 'end' });
    $('title').textContent = title;
    if (title) document.title = title + ' · Pulp Reader';
    $('credit').textContent = credit;
    if (Q.get('dl') === '1') $('dlBtn').hidden = false;
    buildMenu();
    post({ pulp: 'ready', total: total, title: title });
    var p = parseInt(Q.get('p'), 10);
    layout(p > 0 ? Math.min(p, total) - 1 : 0);
  }

  async function openManifest(url) {
    var r = await fetch(url, { credentials: 'omit', mode: 'cors' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    var j = await r.json();
    title = str(j.title, 140);
    credit = str(j.credit, 240);
    var pages = Array.isArray(j.pages) ? j.pages.slice(0, 300) : [];
    pages.forEach(function (p) {
      if (typeof p === 'string') p = { src: p };
      var s = p && abs(p.src, url);
      if (!s) return;
      if (!allowed(s)) { var e = new Error('image host'); e.notAllowed = true; throw e; }
      items.push({ kind: 'img', src: s, label: str(p.label, 160) });
    });
    total = items.length;
    var e = j.end;
    if (e && typeof e === 'object') {
      endInfo = { kicker: str(e.kicker, 80), title: str(e.title, 140), note: str(e.note, 300), links: [] };
      var lg = str(e.logo, 600) && abs(e.logo, url);
      if (lg && allowed(lg)) endInfo.logo = lg;   // a logo from any other host is left out
      if (e.style === 'lair') endInfo.style = 'lair';
      endInfo.brand = e.brand === 'small' ? 'small' : 'large';   // how big the Pulp Reader credit is
      (Array.isArray(e.links) ? e.links : []).slice(0, 5).forEach(function (l) {
        var h = l && abs(l.href);
        if (h && /^https?:/.test(h) && str(l.text)) endInfo.links.push({ text: str(l.text, 80), href: h });
      });
    }
  }

  // ---------- CBZ over HTTP ranges: reads the index, then each page when it is needed ----------
  async function openZip(url) {
    var size = 0, full = null;
    async function get(a, b) {
      if (full) return full.subarray(a, b + 1);
      var r = await fetch(url, { headers: { Range: 'bytes=' + a + '-' + b }, credentials: 'omit' });
      if (r.status === 206) return new Uint8Array(await r.arrayBuffer());
      if (!r.ok) throw new Error('HTTP ' + r.status);
      full = new Uint8Array(await r.arrayBuffer());   // the server sent the whole file: read from memory from now on
      size = full.length;
      return full.subarray(a, b + 1);
    }
    try {
      var h = await fetch(url, { method: 'HEAD', credentials: 'omit' });
      if (h.ok) size = +h.headers.get('content-length') || 0;
    } catch (e) {}
    if (!size) {
      var r = await fetch(url, { credentials: 'omit' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      full = new Uint8Array(await r.arrayBuffer()); size = full.length;
    }
    var tailStart = Math.max(0, size - 65557);
    var tail = await get(tailStart, size - 1);
    if (full) tailStart = Math.max(0, size - 65557), tail = full.subarray(tailStart);
    var dv = new DataView(tail.buffer, tail.byteOffset, tail.byteLength), eo = -1;
    for (var i = tail.length - 22; i >= 0; i--) if (dv.getUint32(i, true) === 0x06054b50) { eo = i; break; }
    if (eo < 0) throw new Error('not a CBZ');
    var count = dv.getUint16(eo + 10, true), cdSize = dv.getUint32(eo + 12, true), cdOff = dv.getUint32(eo + 16, true);
    if (cdOff === 0xffffffff || count === 0xffff || cdSize === 0xffffffff) {   // zip64
      var lo = eo - 20;
      if (lo < 0 || dv.getUint32(lo, true) !== 0x07064b50) throw new Error('zip64 locator');
      var z64 = Number(dv.getBigUint64(lo + 8, true));
      var zb = await get(z64, z64 + 55), zd = new DataView(zb.buffer, zb.byteOffset, zb.byteLength);
      cdSize = Number(zd.getBigUint64(40, true)); cdOff = Number(zd.getBigUint64(48, true));
    }
    var cd = cdOff >= tailStart && cdOff + cdSize <= size ? tail.subarray(cdOff - tailStart, cdOff - tailStart + cdSize) : await get(cdOff, cdOff + cdSize - 1);
    var cv = new DataView(cd.buffer, cd.byteOffset, cd.byteLength), td = new TextDecoder(), ents = [];
    for (var o = 0; o + 46 <= cd.length && cv.getUint32(o, true) === 0x02014b50;) {
      var e = { method: cv.getUint16(o + 10, true), comp: cv.getUint32(o + 20, true), size: cv.getUint32(o + 24, true), off: cv.getUint32(o + 42, true) };
      var nl = cv.getUint16(o + 28, true), xl = cv.getUint16(o + 30, true), cl = cv.getUint16(o + 32, true);
      e.name = td.decode(cd.subarray(o + 46, o + 46 + nl));
      for (var x = o + 46 + nl, xe = x + xl; x + 4 <= xe;) {   // zip64 sizes and offsets
        var id = cv.getUint16(x, true), ln = cv.getUint16(x + 2, true), q = x + 4;
        if (id === 1) {
          if (e.size === 0xffffffff) { e.size = Number(cv.getBigUint64(q, true)); q += 8; }
          if (e.comp === 0xffffffff) { e.comp = Number(cv.getBigUint64(q, true)); q += 8; }
          if (e.off === 0xffffffff) { e.off = Number(cv.getBigUint64(q, true)); }
        }
        x += 4 + ln;
      }
      o += 46 + nl + xl + cl;
      if (!/\.(jpe?g|png|webp|gif|avif)$/i.test(e.name) || /(^|\/)(__MACOSX|\.)/.test(e.name)) continue;
      ents.push(e);
    }
    var coll = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
    ents.sort(function (a, b) { return coll.compare(a.name, b.name); });
    zip = { get: get, size: function () { return size; } };
    ents.forEach(function (en, k) { items.push({ kind: 'zip', entry: en, label: k === 0 ? L.cover : L.page + ' ' + k }); });
    total = items.length;
  }
  async function zipBlob(en) {
    var head = await zip.get(en.off, Math.min(zip.size() - 1, en.off + 30 + 600 + en.comp - 1));
    var hv = new DataView(head.buffer, head.byteOffset, head.byteLength);
    if (hv.getUint32(0, true) !== 0x04034b50) throw new Error('bad entry');
    var start = 30 + hv.getUint16(26, true) + hv.getUint16(28, true);
    var data = head.length >= start + en.comp ? head.subarray(start, start + en.comp) : await zip.get(en.off + start, en.off + start + en.comp - 1);
    if (en.method === 8) {
      data = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    } else if (en.method !== 0) throw new Error('compression ' + en.method);
    var ext = en.name.split('.').pop().toLowerCase();
    return new Blob([data], { type: 'image/' + (ext === 'jpg' ? 'jpeg' : ext) });
  }

  // ---------- PDF (pdf.js, also in ranges) ----------
  function loadScript(src) {
    return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = function () { no(new Error('pdf engine')); }; document.head.appendChild(s); });
  }
  async function openPdf(url) {
    // pdf.js sets this global, and without it falls back to eval, which our CSP forbids
    if (!('regeneratorRuntime' in window)) window.regeneratorRuntime = undefined;
    if (!window.pdfjsLib) await loadScript('pdf.min.js');
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'pdf.worker.min.js';
    pdf = await pdfjsLib.getDocument({ url: url, withCredentials: false, disableAutoFetch: true, disableStream: true, isEvalSupported: false, rangeChunkSize: 262144 }).promise;
    for (var n = 1; n <= pdf.numPages && n <= 500; n++) items.push({ kind: 'pdf', n: n, label: n === 1 ? L.cover : L.page + ' ' + (n - 1) });
    total = items.length;
  }
  async function pdfCanvas(n, boxW, boxH) {
    var page = await pdf.getPage(n), v1 = page.getViewport({ scale: 1 });
    var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    var s = Math.min(boxW / v1.width, boxH / v1.height) * dpr;
    s = Math.min(s, 3000 / Math.max(v1.width, v1.height));
    var vp = page.getViewport({ scale: s }), c = document.createElement('canvas');
    c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    c.style.aspectRatio = c.width + ' / ' + c.height;
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    c.dataset.w = boxW; c.dataset.h = boxH;
    return c;
  }

  // ---------- end page ----------
  function endPage() {
    var bg = document.createElement('div'); bg.className = 'endbg' + (endInfo.style ? ' ' + endInfo.style : '');
    var w = document.createElement('div'); w.className = 'end'; bg.appendChild(w);
    function add(tag, cls, text) { if (!text) return; var e = document.createElement(tag); if (cls) e.className = cls; e.textContent = text; w.appendChild(e); return e; }
    if (endInfo.logo) {
      var lg = new Image(); lg.className = 'logo'; lg.alt = ''; lg.draggable = false; lg.src = endInfo.logo;
      lg.onerror = function () { lg.remove(); };
      w.appendChild(lg);
    }
    add('div', 'k', endInfo.kicker);
    add('h2', '', endInfo.title);
    add('p', '', endInfo.note);
    if (endInfo.links.length) {
      var ls = document.createElement('div'); ls.className = 'links';
      endInfo.links.forEach(function (l) {
        var a = document.createElement('a'); a.className = 'btn'; a.href = l.href; a.target = '_blank'; a.rel = 'noopener';
        a.textContent = l.text; ls.appendChild(a);
      });
      w.appendChild(ls);
    }
    var again = add('button', 'again', L.again);
    again.addEventListener('click', function () { goPage(0); });
    add('div', 'cr', credit);
    // the Pulp Reader credit, a small ad: app logo + text, all one link to pulpreader.com
    var made = document.createElement('a'); made.className = 'made ' + endInfo.brand; made.href = 'https://pulpreader.com/?utm_source=embed&utm_medium=end_page'; made.target = '_blank'; made.rel = 'noopener';
    made.setAttribute('aria-label', L.made + ' Pulp Reader (' + L.newTab + ')');
    made.innerHTML = '<svg class="mk" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="14" fill="#0b0a18"/><rect x="1" y="1" width="62" height="62" rx="13" fill="none" stroke="rgba(62,243,255,.35)" stroke-width="2"/>' +
      '<g transform="translate(3.5 3.5) scale(.72)"><path d="M50 18C71 18 86 30 86 45C86 60 71 71 52 71L32 85L37 69C22 65 14 56 14 45C14 30 29 18 50 18Z" fill="none" stroke="#ff3fb4" stroke-width="6" stroke-linejoin="round" transform="translate(-10 -12)"/>' +
      '<text x="39.5" y="44" text-anchor="middle" fill="#3ef3ff" font-family="Hanken Grotesk,system-ui,sans-serif" font-weight="900" font-size="46">p</text></g></svg>';
    var tx = document.createElement('span'); tx.className = 'mt';
    tx.append(L.made + ' '); var b = document.createElement('b'); b.textContent = 'Pulp Reader'; tx.appendChild(b);
    made.appendChild(tx);
    w.appendChild(made);
    return bg;
  }

  // ---------- pages: each one is loaded once into an element (img or canvas) and placed in whatever view shows it ----------
  function boxSize() {
    if (lay === 'scroll') { var w = Math.min(scrollEl.clientWidth || stage.clientWidth, 1000); return [w, w * 4]; }
    return [Math.max(200, stage.clientWidth - 12), Math.max(200, stage.clientHeight - 12)];
  }
  function ensure(i) {
    var it = items[i];
    if (!it || it.kind === 'end') return Promise.resolve(null);
    if (it.p) return it.p;
    it.p = (async function () {
      var el;
      if (it.kind === 'img') {
        el = new Image(); el.alt = it.label || ''; el.decoding = 'async'; el.draggable = false;
        el.referrerPolicy = 'strict-origin-when-cross-origin';
        await new Promise(function (ok, no) { el.onload = ok; el.onerror = function () { no(new Error('image')); }; el.src = it.src; });
      } else if (it.kind === 'zip') {
        it.url = URL.createObjectURL(await zipBlob(it.entry));
        el = new Image(); el.alt = it.label; el.draggable = false;
        await new Promise(function (ok, no) { el.onload = ok; el.onerror = function () { no(new Error('image')); }; el.src = it.url; });
      } else {
        var b = boxSize();
        el = await pdfCanvas(it.n, b[0], b[1]);
        el.setAttribute('role', 'img'); el.setAttribute('aria-label', it.label);
      }
      it.el = el;
      it.iw = el.naturalWidth || el.width; it.ih = el.naturalHeight || el.height;
      return el;
    })();
    it.p.catch(function (e) { console.warn('[pulp embed] page', i + 1, e); it.p = null; it.failed = true; });
    return it.p;
  }
  function holder(i) {
    var h = document.createElement('div'); h.className = lay === 'scroll' ? 'sp' : 'pg'; h.dataset.i = i;
    var it = items[i];
    if (it.kind === 'end') { h.classList.add('e'); h.appendChild(endPage()); return h; }
    if (lay === 'scroll' && it.iw) h.style.aspectRatio = it.iw + ' / ' + it.ih;
    else if (lay === 'scroll') h.style.aspectRatio = '2 / 3';
    var s = document.createElement('div'); s.className = 'spin'; h.appendChild(s);
    return h;
  }
  // put page i into its holder(s) once it has loaded
  function fill(i) {
    return ensure(i).then(function (el) {
      var h = document.querySelector((lay === 'scroll' ? '#scroll' : '#track') + ' [data-i="' + i + '"]');
      if (!h || !el) return;
      h.innerHTML = '';
      el.style.cssText = '';
      h.appendChild(el);
      if (lay === 'scroll') { h.style.aspectRatio = ''; }
      if (lay === 'panel' && i === cur) frame();
    }, function () {
      var h = document.querySelector('[data-i="' + i + '"]');
      if (h) { h.innerHTML = ''; var m = document.createElement('div'); m.className = 'miss'; m.textContent = L.pageFail; h.appendChild(m); }
    });
  }
  // free pages far from the one being read
  function trim() {
    items.forEach(function (it, i) {
      if (it.kind === 'end' || !it.el || Math.abs(i - cur) <= (it.kind === 'img' ? 6 : 3)) return;
      if (it.el.parentNode) { var h = it.el.parentNode; h.innerHTML = ''; var s = document.createElement('div'); s.className = 'spin'; h.appendChild(s); }
      if (it.url) { URL.revokeObjectURL(it.url); it.url = null; }
      if (it.el.tagName === 'CANVAS') { it.el.width = it.el.height = 0; }
      it.el = null; it.p = null;
    });
  }

  // ---------- reading modes: Auto, 1 page, 2 pages, Panels, Infinite scroll (the same ones as the app) ----------
  var MODES = ['auto', 'page', 'spread', 'panel', 'scroll'];
  var mode = MODES.indexOf(Q.get('mode')) >= 0 ? Q.get('mode') : 'auto';
  var lay = 'page', views = [], cv = 0, pi = 0;
  var scrollEl = $('scroll');
  function autoLay() { return stage.clientWidth > stage.clientHeight * 1.05 ? 'spread' : 'page'; }
  function wide(i) { var it = items[i]; return it && it.iw && it.iw / it.ih > 1.15; }
  function makeViews() {
    views = [];
    if (lay !== 'spread') { items.forEach(function (_, i) { views.push([i]); }); return; }
    // the cover alone, then two pages side by side; wide pages and the end page alone
    for (var i = 0; i < items.length;) {
      if (i === 0 || items[i].kind === 'end' || wide(i) || i + 1 >= items.length || items[i + 1].kind === 'end' || wide(i + 1)) { views.push([i]); i++; }
      else { views.push([i, i + 1]); i += 2; }
    }
  }
  function viewOf(i) { for (var v = 0; v < views.length; v++) if (views[v].indexOf(i) >= 0) return v; return 0; }
  function layout(keep) {
    endTurn();
    var at = keep != null ? keep : cur;
    var was = lay;
    lay = mode === 'auto' ? autoLay() : mode;
    // PDF pages are drawn for their box: infinite scroll needs them wider
    if ((was === 'scroll') !== (lay === 'scroll')) items.forEach(function (it) { if (it.kind === 'pdf' && it.el) { it.el = null; it.p = null; } });
    document.documentElement.classList.toggle('m-scroll', lay === 'scroll');
    makeViews();
    track.innerHTML = ''; scrollEl.innerHTML = ''; slides = [];
    items.forEach(function (it) { if (it.el && it.el.parentNode) it.el.parentNode.removeChild(it.el); });
    if (lay === 'scroll') {
      track.hidden = true; scrollEl.hidden = false;
      items.forEach(function (_, i) { scrollEl.appendChild(holder(i)); });
      observe();
      cur = -1;
      var h = scrollEl.querySelector('[data-i="' + at + '"]');
      scrollEl.scrollTop = h ? h.offsetTop : 0;
      onScroll(true);
      return;
    }
    if (io) { io.disconnect(); io = null; }
    track.hidden = false; scrollEl.hidden = true;
    slides = views.map(function (v) {
      var d = document.createElement('div');
      d.className = 'slide' + (v.length > 1 ? ' two' : '') + (items[v[0]].kind === 'end' ? ' es' : lay === 'panel' ? ' pan' : '');
      d.setAttribute('role', 'group');
      v.forEach(function (i) { d.appendChild(holder(i)); });
      track.appendChild(d);
      return d;
    });
    cur = -1;
    show(viewOf(at), true);
  }
  function setMode(m) {
    if (MODES.indexOf(m) < 0) return;
    mode = m; pi = 0;
    var at = cur < 0 ? 0 : cur;
    layout(at);
    menuMark();
    post({ pulp: 'mode', mode: m });
  }

  // ---------- page turn: the app's soft paper curl, in 1 page and 2 pages ----------
  // Ported from the app (app.js "page turn: soft paper curl"): the old page is drawn on a leaf that folds away over the
  // new one; going back plays it backwards. Sizes are in "sheet units": every page is 1000 high. Off with
  // prefers-reduced-motion or ?flip=0; Panels and Infinite scroll never curl (same as the app).
  var SNAP_H = 640, turnFx = null;
  var reduceMq = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  function canFlip() { return Q.get('flip') !== '0' && !reduceMq.matches && (lay === 'page' || lay === 'spread'); }
  function mk(cls, css) { var d = document.createElement('div'); d.className = cls; if (css) for (var k in css) d.style[k] = css[k]; return d; }
  function setClip(el, v) { el.style.webkitClipPath = v; el.style.clipPath = v; }
  function setTf(el, v) { el.style.webkitTransform = v; el.style.transform = v; }
  function dims(el) { return [el.naturalWidth || el.width, el.naturalHeight || el.height]; }
  function snap(el) {
    var d = dims(el), k = Math.min(1, SNAP_H * Math.min(window.devicePixelRatio || 1, 2) / d[1]), t = document.createElement('canvas');
    t.width = Math.max(1, Math.round(d[0] * k)); t.height = Math.max(1, Math.round(d[1] * k));
    t.getContext('2d').drawImage(el, 0, 0, t.width, t.height);   // drawing a picture from another site is fine; only reading it back isn't
    return t;
  }
  function face(el, see) {
    var d = mk('pc');
    if (el) d.appendChild(snap(el));
    else { d.classList.add('paper'); if (see) { var s = snap(see); s.className = 'see'; d.appendChild(s); } }
    return d;
  }
  function clipHalf(poly, M, n, sign) {
    var f = function (p) { return ((p[0] - M[0]) * n[0] + (p[1] - M[1]) * n[1]) * sign; }, out = [];
    for (var i = 0; i < poly.length; i++) {
      var a = poly[i], b = poly[(i + 1) % poly.length], fa = f(a), fb = f(b);
      if (fa >= 0) out.push(a);
      if ((fa >= 0) !== (fb >= 0)) { var t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    }
    return out;
  }
  function cssPoly(p, dx) { return p.length < 3 ? 'polygon(0 0,0 0,0 0)' : 'polygon(' + p.map(function (q) { return (q[0] + (dx || 0)).toFixed(1) + 'px ' + q[1].toFixed(1) + 'px'; }).join(',') + ')'; }
  function curlLeaf(x, w, front, back, spineLeft) {
    var h = 1000, Lf = mk('leaf2', { left: x + 'px', width: w + 'px' });
    var fw = mk('cw'), fr = face(front); fr.style.width = w + 'px'; var fs = mk('strip fshade'); fw.appendChild(fr); fw.appendChild(fs);
    var rw = mk('cw'), rs = mk('strip rshade'); rw.appendChild(rs);
    var fo = mk('flapo'), fc = mk('flapc', { left: -w + 'px', width: 3 * w + 'px' }), fb = back; fb.classList.add('flapimg'); fb.style.width = w + 'px';
    var lsh = mk('strip lshade'); fc.appendChild(fb); fc.appendChild(lsh); fo.appendChild(fc);
    Lf.appendChild(rw); Lf.appendChild(fw); Lf.appendChild(fo);
    var cx = spineLeft ? w : 0, sx = spineLeft ? 0 : w, C0 = [cx, h], E = [2 * sx - cx, h], rect = [[0, 0], [w, 0], [w, h], [0, h]];
    var strip = function (el, M, phi, width, dx) { el.style.width = width + 'px'; setTf(el, 'translate(' + (M[0] + (dx || 0)) + 'px,' + M[1] + 'px) rotate(' + phi + 'rad) translate(0,-2500px)'); };
    Lf.fold = function (C, P, fade) {
      var S = [sx, C[1]];
      if (Math.abs(P[0] - C[0]) < 0.05 && Math.abs(P[1] - C[1]) < 0.05) P = [C[0] + (sx > cx ? 0.05 : -0.05), C[1]];
      var vx = P[0] - S[0], vy = P[1] - S[1], dl = Math.sqrt(vx * vx + vy * vy); if (dl > w) P = [S[0] + vx * w / dl, S[1] + vy * w / dl];
      var d = [P[0] - C[0], P[1] - C[1]], dn = Math.sqrt(d[0] * d[0] + d[1] * d[1]) || 1e-6, n = [d[0] / dn, d[1] / dn], M = [(P[0] + C[0]) / 2, (P[1] + C[1]) / 2];
      var frontP = clipHalf(rect, M, n, 1), cornP = clipHalf(rect, M, n, -1);
      var k = 2 * (M[0] * n[0] + M[1] * n[1]), A = [[1 - 2 * n[0] * n[0], -2 * n[0] * n[1]], [-2 * n[0] * n[1], 1 - 2 * n[1] * n[1]]];
      var R = function (p) { return [A[0][0] * p[0] + A[0][1] * p[1] + k * n[0], A[1][0] * p[0] + A[1][1] * p[1] + k * n[1]]; };
      setClip(fw, cssPoly(frontP)); setClip(rw, cssPoly(cornP)); setClip(fc, cssPoly(cornP.map(R), w));
      var ex = A[0][0] * w + k * n[0] + w, ey = A[1][0] * w + k * n[1];
      setTf(fb, 'matrix(' + (-A[0][0]) + ',' + (-A[1][0]) + ',' + A[0][1] + ',' + A[1][1] + ',' + ex + ',' + ey + ')');
      var phi = Math.atan2(n[1], n[0]);
      strip(fs, M, phi, w * 0.18); strip(rs, M, phi + Math.PI, w * 0.3); strip(lsh, M, phi, Math.min(w, dn / 2 + 40), w);
      fs.style.opacity = fade; rs.style.opacity = 0.4 + 0.6 * fade; lsh.style.opacity = 0.5 + 0.5 * fade;
    };
    Lf.set = function (e) {
      e = Math.min(0.9999, Math.max(0.0001, e));
      Lf.fold(C0, [C0[0] + (E[0] - C0[0]) * e, h - h * 0.16 * Math.sin(Math.PI * e) - h * 0.04 * Math.sin(Math.PI * Math.min(1, e * 2))], Math.sin(Math.PI * e));
    };
    return Lf;
  }
  function endTurn() { if (turnFx) { cancelAnimationFrame(turnFx.raf); if (turnFx.el.parentNode) turnFx.el.parentNode.removeChild(turnFx.el); turnFx = null; } }
  // build the curl from the view on screen (old) to view nv, which is already in place underneath. Returns false when it can't.
  function buildTurn(oldV, nv, dir) {
    endTurn();
    var olds = views[oldV].map(function (i) { return items[i].el; }), news = views[nv].map(function (i) { return items[i].el; });
    if (olds.concat(news).some(function (el) { return !el || !el.isConnected || !dims(el)[1] || (el.tagName === 'IMG' && !el.complete); })) return false;
    var u = function (el) { var d = dims(el); return d[0] / d[1] * 1000; };
    var wO = olds.map(u), wN = news.map(u);
    var r = news[0].getBoundingClientRect(), sr = stage.getBoundingClientRect(), k = r.height / 1000;
    if (!(k > 0)) return false;
    var ov = mk('turn', { left: (r.left - sr.left) + 'px', top: (r.top - sr.top) + 'px', width: (wN.reduce(function (a, b) { return a + b; }, 0) + 2) + 'px' });
    setTf(ov, 'scale(' + k + ')');
    var rev = dir < 0, leaf, fadeEnd = false;
    var still = function (el, x, w) { var p = face(el); p.style.left = x + 'px'; p.style.width = w + 'px'; ov.appendChild(p); };
    if (olds.length === 2 && news.length === 2 && Math.abs(wO[0] - wN[0]) < 40 && Math.abs(wO[1] - wN[1]) < 40) {
      var wl = wN[0] + 2, wr = wN[1];   // the 2 px gap between facing pages
      if (!rev) { still(olds[0], 0, wN[0]); leaf = curlLeaf(wl, wr, olds[1], face(news[0]), true); }
      else { still(olds[1], wl, wr); leaf = curlLeaf(wl, wr, news[1], face(olds[0]), true); }
    } else if (olds.length === 1 && news.length === 1) {
      var w = wN[0], wo = Math.min(wO[0], w * 1.1); fadeEnd = true;
      if (!rev) leaf = curlLeaf(0, wo, olds[0], face(null, olds[0]), true);
      else { still(olds[0], 0, wo); leaf = curlLeaf(0, w, news[0], face(null, news[0]), true); }
    } else return false;
    ov.appendChild(leaf); stage.appendChild(ov);
    turnFx = { el: ov, leaf: leaf, raf: 0, rev: rev, fadeEnd: fadeEnd, wpx: leaf.offsetWidth * k || r.width };
    turnFx.set = function (e) { leaf.set(e); if (fadeEnd) leaf.style.opacity = e > 0.7 ? Math.max(0, (1 - e) / 0.3) : 1; };
    turnFx.set(rev ? 0.9999 : 0.0001);
    return turnFx;
  }
  // play a turn from e0 to e1, then call done
  function playTurn(fx, e0, e1, T, done) {
    var t0 = performance.now(), ease = function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
    var tick = function () {
      if (turnFx !== fx) return;
      var t = Math.min(1, (performance.now() - t0) / T);
      fx.set(e0 + (e1 - e0) * ease(t));
      if (t < 1) fx.raf = requestAnimationFrame(tick); else { endTurn(); if (done) done(); }
    };
    fx.raf = requestAnimationFrame(tick);
  }
  function fadeView(v) { var s = slides[v]; if (s && s.animate && !reduceMq.matches) s.animate([{ opacity: 0.25 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' }); }

  // ---------- page and spread and panel views ----------
  function place(dx, anim) {
    track.classList.toggle('anim', !!anim);
    track.style.transform = 'translate3d(calc(' + (-cv * 100) + '% + ' + (dx || 0) + 'px),0,0)';
  }
  // how: 'flip' (a turn by tap, key or button: curl it), 'drag' (the curl follows the finger), 'undo' (snap back, no motion)
  function show(v, first, fromEnd, how) {
    v = Math.max(0, Math.min(views.length - 1, v));
    var moved = v !== cv || first, from = cv, t0 = performance.now();
    var curl = !!how && how !== 'undo' && !first && moved && canFlip();
    if (moved) endTurn();
    cv = v;
    var vi = views[v], was = cur;
    cur = vi[0];
    if (lay === 'panel' && moved) pi = fromEnd ? -1 : 0;
    place(0, !first && !curl && how !== 'undo' && !reduceMq.matches);
    slides.forEach(function (s, k) { s.setAttribute('aria-hidden', k === v ? 'false' : 'true'); s.inert = k !== v; });
    // current page(s) first, then the next view
    var load = vi.map(fill);
    var ready = Promise.all(load).then(function () {
      if (cv !== v) return null;
      var fx = null;
      // curl only if the new page was ready at once (a late curl of a page already gone would look wrong)
      if (curl && performance.now() - t0 < 150) fx = buildTurn(from, v, v > from ? 1 : -1);
      if (curl && !fx) fadeView(v);
      if (fx && how === 'flip') playTurn(fx, fx.rev ? 0.9999 : 0.0001, fx.rev ? 0.0001 : 0.9999, 850);
      if (lay === 'panel') panels(cur).then(function () { if (cv === v) { if (pi < 0) pi = items[cur].panels.length - 1; frame(); bar(); } });
      if (views[v + 1]) views[v + 1].forEach(fill);
      return fx;
    });
    if (lay === 'panel') frame();
    bar();
    if (cur !== was || first) { trim(); report(); }
    return ready;
  }
  function bar() {
    var vi = lay === 'scroll' ? [cur] : views[cv], it = items[cur], isEnd = it && it.kind === 'end';
    if (!it) return;
    var last = vi[vi.length - 1];
    var t = isEnd ? L.end : (vi.length > 1 ? (cur + 1) + '–' + (last + 1) : (cur + 1)) + ' / ' + total;
    if (lay === 'panel' && !isEnd && it.panels && it.panels.length > 1) t += ' · ' + (Math.max(pi, 0) + 1) + '/' + it.panels.length;
    $('count').textContent = t;
    $('label').textContent = isEnd ? (endInfo.kicker || L.end) : vi.map(function (i) { return items[i].label; }).filter(Boolean).join(' · ');
    var atStart = lay === 'scroll' ? cur === 0 && scrollEl.scrollTop < 4 : cv === 0 && pi <= 0;
    var atEnd = lay === 'scroll' ? false : cv === views.length - 1 && (lay !== 'panel' || !it.panels || pi >= it.panels.length - 1);
    $('prev').disabled = atStart; $('next').disabled = atEnd;
    $('edgeL').classList.toggle('off', atStart); $('edgeR').classList.toggle('off', atEnd);
  }
  function report() {
    var it = items[cur];
    if (!it) return;
    if (it.kind === 'end') { if (!endSent) { endSent = true; post({ pulp: 'end', total: total }); } return; }
    post({ pulp: 'page', n: cur + 1, total: total });
    if (!endInfo && cur === total - 1 && !endSent) { endSent = true; post({ pulp: 'end', total: total }); }
  }
  function step(dir) {
    if (!views.length) return;
    if (lay === 'scroll') { scrollEl.scrollBy({ top: dir * scrollEl.clientHeight * 0.85, behavior: 'smooth' }); return; }
    if (lay === 'panel') {
      var it = items[cur], n = it.panels ? it.panels.length : 1, ni = pi + dir;
      if (ni >= 0 && ni < n) { pi = ni; frame(); bar(); return; }
    }
    show(cv + dir, false, dir < 0, 'flip');
  }
  function goPage(i) {   // 0-based item index, any mode
    i = Math.max(0, Math.min(items.length - 1, i));
    if (lay === 'scroll') { var h = scrollEl.querySelector('[data-i="' + i + '"]'); if (h) scrollEl.scrollTop = h.offsetTop; return; }
    pi = 0; show(viewOf(i));
  }

  // panels: found by cutting along the gutters, the same finder the app uses
  function detect(c) {
    var W = 360, H = Math.max(1, Math.round(W * (c.height || c.naturalHeight) / (c.width || c.naturalWidth)));
    var t = document.createElement('canvas'); t.width = W; t.height = H; var x = t.getContext('2d'); x.drawImage(c, 0, 0, W, H);
    var d = x.getImageData(0, 0, W, H).data, g = new Uint8Array(W * H), i, j;
    t.width = t.height = 0;
    for (i = 0; i < W * H; i++) g[i] = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11;
    var b = []; for (i = 0; i < W; i++) b.push(g[i], g[(H - 1) * W + i]); for (j = 0; j < H; j++) b.push(g[j * W], g[j * W + W - 1]); b.sort(function (p, q) { return p - q; });
    var bg = b[b.length >> 1], B = new Uint8Array(W * H); for (i = 0; i < W * H; i++) B[i] = Math.abs(g[i] - bg) < 40 ? 1 : 0;
    var line = function (dir, k, a0, a1) { var s = 0, q; if (dir === 0) for (q = a0; q < a1; q++) s += B[k * W + q]; else for (q = a0; q < a1; q++) s += B[q * W + k]; return s / Math.max(1, a1 - a0) >= 0.985; };
    var out = [];
    var cut = function (x0, y0, x1, y1, dir, depth) {
      while (y0 < y1 && line(0, y0, x0, x1)) y0++; while (y1 > y0 && line(0, y1 - 1, x0, x1)) y1--;
      while (x0 < x1 && line(1, x0, y0, y1)) x0++; while (x1 > x0 && line(1, x1 - 1, y0, y1)) x1--;
      if (x1 - x0 < W * 0.06 || y1 - y0 < H * 0.04) return;
      if (depth < 7) for (var r = 0; r < 2; r++) {
        var dd = r === 0 ? dir : 1 - dir, lo = dd === 0 ? y0 : x0, hi = dd === 0 ? y1 : x1, segs = [], s = -1, gap = 0;
        for (var k = lo; k <= hi; k++) {
          var gut = k === hi || (dd === 0 ? line(0, k, x0, x1) : line(1, k, y0, y1));
          if (!gut) { if (s < 0) s = k; gap = 0; } else if (s >= 0) { gap++; if (gap >= 2 || k === hi) { segs.push([s, k - gap + 1]); s = -1; gap = 0; } }
        }
        var min = (dd === 0 ? H : W) * 0.035, big = segs.filter(function (sg) { return sg[1] - sg[0] >= min; });
        if (big.length > 1) { big.forEach(function (sg) { if (dd === 0) cut(x0, sg[0], x1, sg[1], 1, depth + 1); else cut(sg[0], y0, sg[1], y1, 0, depth + 1); }); return; }
      }
      out.push({ x: x0 / W, y: y0 / H, w: (x1 - x0) / W, h: (y1 - y0) / H });
    };
    cut(0, 0, W, H, 0, 0);
    var ok = out.filter(function (p) { return p.w * p.h > 0.015; });
    if (ok.length < 2 || ok.length > 24) return [{ x: 0, y: 0, w: 1, h: 1 }];
    var pd = 0.008;
    return ok.map(function (p) { return { x: Math.max(0, p.x - pd), y: Math.max(0, p.y - pd), w: Math.min(1, p.w + 2 * pd), h: Math.min(1, p.h + 2 * pd) }; });
  }
  function panels(i) {
    var it = items[i], whole = [{ x: 0, y: 0, w: 1, h: 1 }];
    if (!it || it.kind === 'end') return Promise.resolve(whole);
    if (it.panels) return Promise.resolve(it.panels);
    return ensure(i).then(async function (el) {
      try { it.panels = detect(el); }
      catch (e) {
        // a picture from another site can't be read without CORS: fetch a readable copy, or keep the whole page
        try {
          var r = await fetch(it.src, { mode: 'cors', credentials: 'omit' });
          var bm = await createImageBitmap(await r.blob());
          it.panels = detect(bm); bm.close && bm.close();
        } catch (e2) { it.panels = whole; }
      }
      return it.panels;
    }, function () { return (it.panels = whole); });
  }
  function frame() {
    if (lay !== 'panel') return;
    var it = items[cur], h = track.querySelector('[data-i="' + cur + '"]');
    if (!it || !h || !it.el || it.el.parentNode !== h) return;
    var bw = h.clientWidth, bh = h.clientHeight, ps = it.panels || [{ x: 0, y: 0, w: 1, h: 1 }];
    var p = ps[Math.max(0, Math.min(pi, ps.length - 1))], iw = it.iw, ih = it.ih;
    var s = Math.min(bw / (p.w * iw), bh / (p.h * ih)) * (ps.length > 1 ? 0.96 : 0.98);
    var W = iw * s, Hh = ih * s, L0 = bw / 2 - (p.x + p.w / 2) * W, T0 = bh / 2 - (p.y + p.h / 2) * Hh;
    var e = it.el.style; e.width = W + 'px'; e.height = Hh + 'px'; e.left = L0 + 'px'; e.top = T0 + 'px';
    var hole = h.querySelector('.hole');
    if (ps.length > 1) {
      if (!hole) { hole = document.createElement('div'); hole.className = 'hole'; h.appendChild(hole); }
      hole.style.left = (L0 + p.x * W) + 'px'; hole.style.top = (T0 + p.y * Hh) + 'px'; hole.style.width = p.w * W + 'px'; hole.style.height = p.h * Hh + 'px';
    } else if (hole) hole.remove();
  }

  // ---------- infinite scroll ----------
  var io = null;
  function observe() {
    if (io) io.disconnect();
    // load a page when it comes within a screen of view: the one being read and the next
    io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) fill(+e.target.dataset.i); }); }, { root: scrollEl, rootMargin: '0px 0px 100% 0px' });
    scrollEl.querySelectorAll('.sp').forEach(function (h) { io.observe(h); });
  }
  var sT = 0;
  function onScroll(now) {
    if (lay !== 'scroll') return;
    var run = function () {
      var y = scrollEl.scrollTop + scrollEl.clientHeight * 0.35, hs = scrollEl.children, at = 0;
      for (var k = 0; k < hs.length; k++) { if (hs[k].offsetTop <= y) at = k; else break; }
      if (scrollEl.scrollTop + scrollEl.clientHeight >= scrollEl.scrollHeight - 4) at = hs.length - 1;
      var was = cur; cur = at;
      bar();
      if (cur !== was) { report(); trim(); }
    };
    if (now === true) run(); else { cancelAnimationFrame(sT); sT = requestAnimationFrame(run); }
  }
  scrollEl.addEventListener('scroll', onScroll, { passive: true });

  // ---------- mode menu ----------
  function menuMark() {
    $('menu').querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-checked', b.dataset.m === mode ? 'true' : 'false'); });
  }
  function buildMenu() {
    var m = $('menu'); m.innerHTML = '';
    var h = document.createElement('small'); h.textContent = L.modes; m.appendChild(h);
    MODES.forEach(function (k) {
      var b = document.createElement('button'); b.setAttribute('role', 'menuitemradio'); b.dataset.m = k; b.textContent = L['m_' + k];
      b.onclick = function () { closeMenu(); setMode(k); };
      m.appendChild(b);
    });
    menuMark();
  }
  function openMenu() { $('menu').hidden = false; $('modeBtn').setAttribute('aria-expanded', 'true'); var c = $('menu').querySelector('[aria-checked=true]'); if (c) c.focus(); }
  function closeMenu() { if ($('menu').hidden) return; $('menu').hidden = true; $('modeBtn').setAttribute('aria-expanded', 'false'); }
  $('modeBtn').addEventListener('click', function (e) { e.stopPropagation(); if ($('menu').hidden) openMenu(); else closeMenu(); });
  document.addEventListener('pointerdown', function (e) { if (!e.target.closest('#menu,#modeBtn')) closeMenu(); }, true);

  $('prev').addEventListener('click', function () { step(-1); });
  $('next').addEventListener('click', function () { step(1); });

  // swipe and edge taps (not in infinite scroll, which scrolls)
  var ptr = null;
  stage.addEventListener('pointerdown', function (e) {
    if (!views.length || lay === 'scroll' || $('sheet').classList.contains('on') || (e.pointerType === 'mouse' && e.button !== 0)) return;
    ptr = { id: e.pointerId, x: e.clientX, y: e.clientY, t: Date.now(), t0: performance.now(), drag: false, target: e.target };
  });
  stage.addEventListener('pointermove', function (e) {
    if (!ptr || e.pointerId !== ptr.id) return;
    var dx = e.clientX - ptr.x, dy = e.clientY - ptr.y, now = performance.now();
    ptr.v = 0.7 * (ptr.v || 0) + 0.3 * (e.clientX - (ptr.lx == null ? ptr.x : ptr.lx)) / Math.max(1, now - (ptr.lt || ptr.t0));
    ptr.lx = e.clientX; ptr.lt = now;
    if (!ptr.drag && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      ptr.drag = true;
      try { stage.setPointerCapture(e.pointerId); } catch (er) {}
      var dir = dx < 0 ? 1 : -1, to = cv + dir;
      // the paper curl follows the finger, like the app
      if (canFlip() && to >= 0 && to < views.length) {
        var P = ptr, F = ptr.flip = { from: cv, dir: dir, fx: null, p: 0 };
        show(to, false, dir < 0, 'drag').then(function (fx) {
          F.fx = fx;
          if (!fx) return;
          if (ptr === P) follow(F, P.dx); else dragEnd(F, false, P.v);   // let go before the curl was ready
        });
      }
    }
    ptr.dx = dx;
    if (ptr.flip) { follow(ptr.flip, dx); return; }
    if (ptr.drag) {
      var edge = (cv === 0 && dx > 0) || (cv === views.length - 1 && dx < 0);
      place(edge ? dx / 3 : dx, false);
    }
  });
  function follow(F, dx) {
    if (!F.fx) return;
    F.p = Math.max(0, Math.min(1, -dx * F.dir / F.fx.wpx));
    F.fx.set(F.fx.rev ? 1 - F.p : F.p);
  }
  function dragEnd(F, cancel, v) {
    F.done = true;
    var fx = F.fx;
    if (!fx) return;   // nothing curled yet (or the page wasn't ready: it turned with a fade)
    var toward = -(v == null ? ptr0v : v) * F.dir, commit = !cancel && (F.p > 0.33 || (toward > 0.35 && F.p > 0.02));
    var e0 = fx.rev ? 1 - F.p : F.p, e1 = commit ? (fx.rev ? 0.0001 : 0.9999) : (fx.rev ? 0.9999 : 0.0001);
    playTurn(fx, e0, e1, 140 + 320 * Math.abs(e1 - e0), commit ? null : function () { show(F.from, false, false, 'undo'); });
  }
  var ptr0v = 0;
  function up(e) {
    if (!ptr || e.pointerId !== ptr.id) return;
    var p = ptr; ptr = null;
    var dx = e.clientX - p.x, dy = e.clientY - p.y, dt = Math.max(1, Date.now() - p.t);
    if (p.flip) { ptr0v = p.v; dragEnd(p.flip, e.type === 'pointercancel'); return; }
    if (p.drag) {
      var w = stage.clientWidth;
      if ((Math.abs(dx) > w * 0.18 || Math.abs(dx) / dt > 0.45) && e.type !== 'pointercancel') show(cv + (dx < 0 ? 1 : -1), false, dx > 0);
      else place(0, true);
      return;
    }
    if (e.type === 'pointercancel' || Math.abs(dx) > 10 || Math.abs(dy) > 10) return;
    if (p.target.closest && p.target.closest('a,button,.end,#menu')) return;
    var r = stage.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width;
    if (fx < 0.3) step(-1); else if (fx > 0.7) step(1);
  }
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);
  stage.addEventListener('contextmenu', function (e) { if (!e.target.closest('.end')) e.preventDefault(); });

  window.addEventListener('keydown', function (e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if ($('sheet').classList.contains('on')) { if (e.key === 'Escape') closeSheet(); return; }
    if (!$('menu').hidden) { if (e.key === 'Escape') { closeMenu(); $('modeBtn').focus(); e.preventDefault(); } return; }
    var k = e.key;
    if (k === 'ArrowLeft' || k === 'PageUp' || (lay === 'scroll' && k === 'ArrowUp')) step(-1);
    else if (k === 'ArrowRight' || k === 'PageDown' || (lay === 'scroll' && k === 'ArrowDown') || (k === ' ' && !e.target.closest('button,a'))) step(1);
    else if (k === 'Home') goPage(0);
    else if (k === 'End') goPage(items.length - 1);
    else if (k === 'f' || k === 'F') toggleFs();
    else if (k >= '1' && k <= '5') setMode(MODES[+k - 1]);
    else if (k === 'Escape' && pseudo) exitPseudo();
    else return;
    e.preventDefault();
  });

  // ---------- full screen ----------
  // Real Fullscreen API where the browser has it (the iframe needs allow="fullscreen").
  // iPhone has none: if the host page runs our helper (EMBED.md) it pins the iframe over the whole screen;
  // without it the comic opens in a new tab at the same page.
  var pseudo = false, hostFs = false;
  function fsEl() { return document.fullscreenElement || document.webkitFullscreenElement; }
  function fsOk() { var d = document.documentElement; return (document.fullscreenEnabled || document.webkitFullscreenEnabled) && (d.requestFullscreen || d.webkitRequestFullscreen); }
  function fsMark() {
    var on = !!fsEl() || pseudo;
    document.documentElement.classList.toggle('fs', on);
    document.documentElement.classList.toggle('pfs', pseudo);
    $('fsBtn').title = on ? L.fsx : L.fs; $('fsBtn').setAttribute('aria-label', on ? L.fsx : L.fs);
    setTimeout(refit, 120);
  }
  function toggleFs() {
    if (fsEl()) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
    if (pseudo) return exitPseudo();
    if (fsOk()) {
      var d = document.documentElement;
      var r = (d.requestFullscreen || d.webkitRequestFullscreen).call(d);
      if (r && r.catch) r.catch(pseudoFs);
      return;
    }
    pseudoFs();
  }
  function pseudoFs() {
    if (!inFrame) { pseudo = true; fsMark(); return; }
    // the host page runs the helper (it answered our 'ready'): it pins the iframe over the whole screen
    if (hostFs) { post({ pulp: 'fullscreen', on: true }); return; }
    // no helper: read in a new tab instead, at the same page and mode (must open right away, while the tap counts)
    var u = new URL(location.href); u.searchParams.set('p', String(Math.min(cur + 1, total))); u.searchParams.set('mode', mode);
    window.open(u.href, '_blank', 'noopener');
  }
  function exitPseudo() { pseudo = false; fsMark(); post({ pulp: 'fullscreen', on: false }); }
  document.addEventListener('fullscreenchange', fsMark);
  document.addEventListener('webkitfullscreenchange', fsMark);
  $('fsBtn').addEventListener('click', toggleFs);
  window.addEventListener('message', function (e) {
    if (e.source !== window.parent || !e.data || typeof e.data !== 'object') return;
    if (e.data.pulp === 'host') hostFs = !!e.data.fullscreen;
    else if (e.data.pulp === 'fullscreen-ok') { pseudo = !!e.data.on; fsMark(); } else if (e.data.pulp === 'goto' && typeof e.data.n === 'number') goPage(Math.round(e.data.n) - 1);
    else if (e.data.pulp === 'mode' && typeof e.data.mode === 'string') setMode(e.data.mode);
  });

  // on resize: Auto may switch between 1 and 2 pages; PDF pages are drawn for their box, so draw again when it grows a lot
  var rt = null;
  function refit() {
    clearTimeout(rt);
    rt = setTimeout(function () {
      if (!views.length) return;
      if (mode === 'auto' && autoLay() !== lay) return layout(cur);
      if (lay === 'scroll') return;
      place(0, false); frame();
      var b = boxSize();
      views[cv].forEach(function (i) {
        var it = items[i], c = it.el;
        if (it.kind === 'pdf' && c && (b[0] > +c.dataset.w * 1.25 || b[1] > +c.dataset.h * 1.25)) { it.el = null; it.p = null; fill(i); }
      });
    }, 200);
  }
  window.addEventListener('resize', function () { if (lay !== 'scroll') place(0, false); refit(); });

  // ---------- download images (&dl=1) ----------
  function fileName(i) {
    var it = items[i], base = (title || 'pulp').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'pulp';
    var n = String(i + 1).padStart(2, '0');
    if (it.kind === 'img') { var last = it.src.split(/[?#]/)[0].split('/').pop(); return /\.\w{3,4}$/.test(last) ? last : base + '-' + n + '.jpg'; }
    if (it.kind === 'zip') return it.entry.name.split('/').pop();
    return base + '-' + n + '.jpg';
  }
  async function blobOf(i) {
    var it = items[i];
    if (it.kind === 'img') { var r = await fetch(it.src, { mode: 'cors', credentials: 'omit' }); if (!r.ok) throw new Error(); return r.blob(); }
    if (it.kind === 'zip') return zipBlob(it.entry);
    var c = await pdfCanvas(it.n, 1600, 2400);
    return new Promise(function (ok) { c.toBlob(ok, 'image/jpeg', 0.9); });
  }
  async function save(i, btn) {
    var it = items[i];
    if (btn) btn.disabled = true;
    try {
      var b = await blobOf(i), u = URL.createObjectURL(b);
      var a = document.createElement('a'); a.href = u; a.download = fileName(i); document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
    } catch (e) {
      // the image host doesn't allow reading (no CORS): show the picture in a new tab, where it can be saved by hand
      if (it.kind === 'img') window.open(it.src, '_blank', 'noopener');
    }
    if (btn) btn.disabled = false;
  }
  function openSheet() {
    var ul = $('sheetL'); ul.innerHTML = '';
    for (var i = 0; i < total; i++) (function (i) {
      var it = items[i], li = document.createElement('li');
      if (it.kind === 'img') { var t = new Image(); t.loading = 'lazy'; t.src = it.src; t.alt = ''; li.appendChild(t); }
      var n = document.createElement('span'); n.className = 'n'; n.textContent = (i + 1) + '. ' + (it.label || L.page + ' ' + (i + 1)); li.appendChild(n);
      if (it.kind === 'img') { var v = document.createElement('a'); v.href = it.src; v.target = '_blank'; v.rel = 'noopener'; v.textContent = L.view; li.appendChild(v); }
      var s = document.createElement('button'); s.textContent = L.save; s.onclick = function () { save(i, s); }; li.appendChild(s);
      ul.appendChild(li);
    })(i);
    $('sheet').classList.add('on');
    $('sheetX').focus();
  }
  function closeSheet() { $('sheet').classList.remove('on'); $('dlBtn').focus(); }
  $('dlBtn').addEventListener('click', openSheet);
  $('sheetX').addEventListener('click', closeSheet);

  start();
})();
