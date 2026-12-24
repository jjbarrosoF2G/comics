// Pulp Reader admin panel (pulpreader.com/admin). Talks only to /api/admin (functions/api/admin.js), which checks
// that the signed-in account is an admin. Sign-in is the same email code as the app (Supabase auth).
(function () {
  'use strict';
  const SB = 'https://moryktiqumyfhhghcgws.supabase.co';
  const SBK = 'sb_publishable_olo4fOR9i7YuN5uoWXj7ww_EsJbLZ9t';
  const KEY = 'pulpAdmin';
  const $ = s => document.querySelector(s);
  const PLAN_ES = { founder: 'Fundador', pro: 'Pro', plus: 'Plus', basic: 'Básico', free: 'Prueba', standard: 'Standard', lifetime: 'De por vida', credits: 'Créditos IA' };
  const SRC_ES = { paddle: 'pagado', courtesy: 'cortesía', manual: 'manual' };
  const FB_WHERE = { menu: 'Botón "Danos tu opinión"', first: 'Al terminar su 1er cómic', trial: 'Al acabar la prueba' };
  const FACES = ['', '😣', '🙁', '😐', '🙂', '😍'];
  const PLAN_COL = { founder: '#ffe94a', pro: '#ff3fb4', plus: '#3ef3ff', basic: '#a5b4fc', free: '#6b6785', standard: '#34d399', lifetime: '#fb923c' };

  // ---------- small helpers ----------
  function el(tag, cls, txt) { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function add(p, ...kids) { kids.forEach(k => k != null && p.appendChild(typeof k === 'string' ? document.createTextNode(k) : k)); return p; }
  const clear = n => { while (n.firstChild) n.removeChild(n.firstChild); return n; };
  const money = (v, cur) => (cur && cur !== 'USD' ? cur + ' ' : 'US$') + (+v || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const num = v => (+v || 0).toLocaleString('es-MX');
  const bytes = b => { b = +b || 0; return b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b >= 1e6 ? (b / 1e6).toFixed(0) + ' MB' : b >= 1e3 ? (b / 1e3).toFixed(0) + ' KB' : b + ' B'; };
  const TZ = 'America/Mexico_City';
  const day = iso => iso ? new Date(iso).toLocaleDateString('es-MX', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' }) : '—';
  const dt = iso => iso ? new Date(iso).toLocaleString('es-MX', { timeZone: TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
  const ago = iso => { if (!iso) return 'nunca'; const d = (Date.now() - Date.parse(iso)) / 864e5; return d < 1 ? 'hoy' : d < 2 ? 'ayer' : 'hace ' + Math.floor(d) + ' días'; };
  const left = iso => { if (!iso) return 'sin vencimiento'; const d = Math.ceil((Date.parse(iso) - Date.now()) / 864e5); return d < 0 ? 'venció ' + day(iso) : 'vence ' + day(iso) + ' (' + d + ' d)'; };
  function pill(plan, off) { const p = el('span', 'pill p-' + (off ? 'off' : (plan || 'free')), PLAN_ES[plan] || plan || 'Prueba'); return p; }
  let toastT;
  function toast(msg, err) { const t = $('#toast'); t.textContent = msg; t.className = 'toast' + (err ? ' err' : ''); clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hid'), err ? 6000 : 3000); }
  function table(cols, rows, onRow) {
    if (!rows || !rows.length) return el('p', 'empty', 'Nada todavía.');
    const w = el('div', 'wrap'), t = el('table'), h = el('tr');
    cols.forEach(c => add(h, el('th', c.n ? 'n' : '', c.l)));
    add(t, h);
    rows.forEach(r => {
      const tr = el('tr', onRow ? 'click' : '');
      cols.forEach(c => { const td = el('td', c.n ? 'n' : ''); const v = c.f ? c.f(r) : r[c.k]; if (v instanceof Node) td.appendChild(v); else td.textContent = v == null ? '—' : v; tr.appendChild(td); });
      if (onRow) tr.addEventListener('click', () => onRow(r));
      t.appendChild(tr);
    });
    return add(w, t);
  }

  // ---------- session ----------
  let ses = null;
  try { ses = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
  const save = s => { ses = s; if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); };
  async function sbAuth(path, body) {
    const r = await fetch(SB + path, { method: 'POST', headers: { apikey: SBK, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    let d = null; try { d = await r.json(); } catch (e) {}
    if (!r.ok) { const e = new Error(d && (d.msg || d.message || d.error_description || d.error) || 'HTTP ' + r.status); e.status = r.status; throw e; }
    return d;
  }
  const fromAuth = d => ({ access_token: d.access_token, refresh_token: d.refresh_token, expires_at: d.expires_at || Math.floor(Date.now() / 1000) + (d.expires_in || 3600), email: d.user && d.user.email });
  async function token() {
    if (!ses) throw Object.assign(new Error('signin'), { code: 'signin' });
    if (ses.expires_at - 60 < Date.now() / 1000) {
      try { save(Object.assign(fromAuth(await sbAuth('/auth/v1/token?grant_type=refresh_token', { refresh_token: ses.refresh_token })), { email: ses.email })); }
      catch (e) { save(null); throw Object.assign(new Error('signin'), { code: 'signin' }); }
    }
    return ses.access_token;
  }
  async function api(op, params, body) {
    const q = new URLSearchParams(Object.assign({ op }, params || {}));
    let r;
    try {
      r = await fetch('/api/admin?' + q, { method: body ? 'POST' : 'GET', headers: Object.assign({ Authorization: 'Bearer ' + await token() }, body ? { 'Content-Type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined });
    } catch (e) { if (e.code === 'signin') { showLogin(); throw e; } throw new Error('Sin conexión.'); }
    const d = await r.json().catch(() => ({ ok: false, error: 'Respuesta rara del servidor (' + r.status + ').' }));
    if (r.status === 401) { save(null); showLogin('Tu sesión terminó. Entra de nuevo.'); throw new Error('signin'); }
    if (d.code === 'not_admin') { showLogin('Esa cuenta no tiene acceso al panel.'); save(null); throw new Error(d.error); }
    if (!d.ok) throw Object.assign(new Error(d.error || 'Algo falló.'), { code: d.code });
    return d;
  }

  // ---------- sign-in ----------
  let step = 'email', mail = '';
  function showLogin(msg) {
    $('#app').classList.add('hid'); $('#login').classList.remove('hid');
    step = 'email'; $('#lcodel').classList.add('hid'); $('#lother').classList.add('hid'); $('#lmail').disabled = false; $('#lgo').textContent = 'Mándame un código';
    say(msg || '');
  }
  const say = t => { const m = $('#lmsg'); m.textContent = t; m.classList.toggle('hid', !t); };
  $('#lother').addEventListener('click', () => showLogin());
  $('#lf').addEventListener('submit', async e => {
    e.preventDefault();
    const go = $('#lgo'); if (go.disabled) return; go.disabled = true;
    try {
      if (step === 'email') {
        mail = $('#lmail').value.trim().toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) { say('Revisa el correo.'); return; }
        say('Enviando…');
        // create_user false: the panel never makes new accounts
        await sbAuth('/auth/v1/otp', { email: mail, create_user: false });
        step = 'code'; $('#lmail').disabled = true; $('#lcodel').classList.remove('hid'); $('#lother').classList.remove('hid'); go.textContent = 'Entrar';
        say('Te mandamos un código a ' + mail + '. Puede tardar un minuto; revisa spam.'); $('#lcode').focus();
      } else {
        const t = $('#lcode').value.replace(/\s/g, '');
        if (!/^\d{6,10}$/.test(t)) { say('Escribe el código del correo.'); return; }
        say('Revisando…');
        save(fromAuth(await sbAuth('/auth/v1/verify', { type: 'email', email: mail, token: t })));
        await start();
      }
    } catch (err) {
      const m = err && err.message || '';
      if (err && err.status === 429) say('Demasiados intentos. Espera un minuto.');
      else if (step === 'code' && /expired|invalid/i.test(m)) say('Ese código está mal o ya venció. Intenta de nuevo o pide otro.');
      else if (step === 'email' && /signups not allowed|not found/i.test(m)) say('Ese correo no tiene cuenta de Pulp Reader.');
      else if (m !== 'signin' && !/acceso al panel/.test(m)) say('No funcionó (' + m + ').');
    } finally { go.disabled = false; }
  });
  $('#out').addEventListener('click', () => { save(null); showLogin('Saliste del panel.'); });

  // ---------- tabs ----------
  let tab = 'dash';
  const loaded = {};
  function show(t) {
    tab = t;
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
    ['dash', 'users', 'fb', 'set'].forEach(x => $('#t-' + x).classList.toggle('hid', x !== t));
    if (location.hash !== '#' + t) history.replaceState(null, '', '#' + t);
    if (!loaded[t]) { loaded[t] = true; if (t === 'dash') loadDash(); if (t === 'users') loadUsers(''); if (t === 'fb') loadFb(); if (t === 'set') loadSet(); }
  }
  document.querySelectorAll('#tabs button').forEach(b => b.addEventListener('click', () => show(b.dataset.t)));

  async function start() {
    const d = await api('me');
    $('#me').textContent = d.email;
    $('#login').classList.add('hid'); $('#app').classList.remove('hid');
    const h = location.hash.slice(1);
    show(['dash', 'users', 'fb', 'set'].includes(h) ? h : 'dash');
  }

  // ---------- charts ----------
  // days: ['2026-12-01', ...]; series: [{ key, color, values: {day: n} }]; stacked bars
  function bars(box, days, series, fmt) {
    clear(box);
    const W = 600, H = 150, pad = 2, n = days.length, bw = (W - 2) / n;
    const tot = days.map(d => series.reduce((s, x) => s + (+x.values[d] || 0), 0));
    const max = Math.max(1e-9, ...tot);
    const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('preserveAspectRatio', 'none');
    const tip = el('div', 'tip', '');
    const base = H - pad;
    [0.5, 1].forEach(f => { const l = document.createElementNS(ns, 'line'); l.setAttribute('x1', 0); l.setAttribute('x2', W); l.setAttribute('y1', base - (base - 4) * f); l.setAttribute('y2', base - (base - 4) * f); l.setAttribute('stroke', '#221d38'); svg.appendChild(l); });
    days.forEach((d, i) => {
      let y = base;
      const g = document.createElementNS(ns, 'g');
      series.forEach(s => {
        const v = +s.values[d] || 0; if (!v) return;
        const h = (base - 4) * v / max, r = document.createElementNS(ns, 'rect');
        r.setAttribute('x', i * bw + 1); r.setAttribute('width', Math.max(1, bw - 2)); r.setAttribute('y', y - h); r.setAttribute('height', h); r.setAttribute('fill', s.color); r.setAttribute('rx', 1.5);
        y -= h; g.appendChild(r);
      });
      const hit = document.createElementNS(ns, 'rect');
      hit.setAttribute('x', i * bw); hit.setAttribute('width', bw); hit.setAttribute('y', 0); hit.setAttribute('height', H); hit.setAttribute('fill', 'transparent');
      const label = () => { tip.textContent = new Date(d + 'T12:00:00Z').toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }) + ': ' + fmt(tot[i]) + (series.length > 1 ? ' · ' + series.filter(s => +s.values[d]).map(s => s.label + ' ' + fmt(+s.values[d])).join(', ') : ''); };
      hit.addEventListener('mouseenter', label); hit.addEventListener('click', label);
      g.appendChild(hit); svg.appendChild(g);
    });
    const fd = d => new Date(d + 'T12:00:00Z').toLocaleDateString('es-MX', { day: 'numeric', month: 'short' });
    const ax = el('div', 'ax'); add(ax, el('span', '', fd(days[0])), el('span', '', 'máx ' + fmt(max) + ' al día'), el('span', '', fd(days[n - 1])));
    tip.textContent = 'Total: ' + fmt(tot.reduce((a, b) => a + b, 0)) + ' · toca una barra para ver el día';
    add(box, svg, ax, tip);
  }
  function lastDays(n) { const out = [], now = new Date(); for (let i = n - 1; i >= 0; i--) { const d = new Date(now.getTime() - i * 864e5); out.push(d.toLocaleDateString('en-CA', { timeZone: TZ })); } return out; }

  // ---------- dashboard ----------
  async function loadDash() {
    $('#dstamp').textContent = 'Cargando…';
    let D, costs;
    try { const r = await api('dash'); D = r.d; costs = r.costs; }
    catch (e) { $('#dstamp').textContent = e.message === 'signin' ? '' : e.message; return; }
    $('#dstamp').textContent = 'Al ' + dt(D.now) + ' (hora de Ciudad de México)';
    const days = lastDays(30);
    // AI cost per day and plan
    const aiByPlan = {}, aiMonth = { cost: 0, n: 0 }, mStart = new Date().toISOString().slice(0, 7);
    (D.ai_daily || []).forEach(a => {
      const c = (+a.n || 0) * (costs[a.kind] || 0);
      (aiByPlan[a.plan] = aiByPlan[a.plan] || {})[a.day] = ((aiByPlan[a.plan] || {})[a.day] || 0) + c;
      if (String(a.day).slice(0, 7) === mStart) { aiMonth.cost += c; aiMonth.n += +a.n || 0; }
    });
    // pages listened with the Pulp voices (ElevenLabs): one 'voice' use = one page (a long book page can be 2)
    const vzByPlan = {}, vzMonth = { n: 0, cost: 0 }, today = new Date().toISOString().slice(0, 10);
    let vzToday = 0;
    const vzReal = (D.ai_cost || []).find(r => r.task === 'voice'), vzEach = vzReal && +vzReal.each ? +vzReal.each : (costs.voice || 0);
    (D.ai_daily || []).filter(a => a.kind === 'voice').forEach(a => {
      const n = +a.n || 0;
      (vzByPlan[a.plan] = vzByPlan[a.plan] || {})[a.day] = ((vzByPlan[a.plan] || {})[a.day] || 0) + n;
      if (String(a.day).slice(0, 7) === mStart) { vzMonth.n += n; vzMonth.cost += n * vzEach; }
      if (String(a.day).slice(0, 10) === today) vzToday += n;
    });
    const plans = D.plans || [];
    const paid = plans.reduce((s, p) => s + (+p.paid || 0), 0), given = plans.reduce((s, p) => s + (+p.given || 0), 0);
    const kp = clear($('#kpis'));
    const kpi = (v, l, sub, warn) => add(kp, add(el('div', 'kpi' + (warn ? ' warn' : '')), el('b', '', v), el('span', '', l), sub ? el('em', '', sub) : null));
    const A = D.accounts || {};
    kpi(num(A.total), 'Cuentas', '+' + num(A.new_7) + ' en 7 días · +' + num(A.new_30) + ' en 30');
    kpi(num(A.seen_7), 'Entraron en 7 días', num(A.seen_30) + ' en 30 días');
    kpi(num(paid), 'Planes pagados activos', num(given) + ' de cortesía' + (D.pending_emails ? ' · ' + D.pending_emails + ' sin cuenta aún' : ''));
    const revK = el('b', '', '…'), revS = el('em', '', 'Paddle');
    add(kp, add(el('div', 'kpi'), revK, el('span', '', 'Ventas en 30 días'), revS));
    kpi(money(aiMonth.cost), 'IA este mes (estimado)', num(aiMonth.n) + ' usos', aiMonth.cost > 50);
    kpi(num(vzMonth.n), 'Páginas escuchadas este mes', num(vzToday) + ' hoy · ~' + money(vzMonth.cost) + ' (voces Pulp)');
    const C = D.cloud || {};
    kpi(bytes(C.bytes), 'Nube usada', num(C.files) + ' archivos · ' + num(C.people) + ' personas');
    const F = D.feedback || {};
    kpi(F.avg ? F.avg + ' / 5' : '—', 'Opiniones', num(F.answers) + ' en total · ' + num(F.last_7) + ' esta semana');

    // charts
    const planKeys = Object.keys(aiByPlan).sort();
    bars($('#ch-ai'), days, planKeys.map(p => ({ key: p, label: PLAN_ES[p] || p, color: PLAN_COL[p] || '#888', values: aiByPlan[p] })), v => money(v));
    const lg = clear($('#ai-legend'));
    planKeys.forEach(p => { const s = el('span'); const i = el('i'); i.style.background = PLAN_COL[p] || '#888'; add(lg, add(s, i, PLAN_ES[p] || p)); });
    add(lg, el('span', '', 'Costo por uso: ' + Object.keys(costs).map(k => k + ' $' + costs[k]).join(', ')));
    const vzKeys = Object.keys(vzByPlan).sort();
    bars($('#ch-vz'), days, vzKeys.map(p => ({ key: p, label: PLAN_ES[p] || p, color: PLAN_COL[p] || '#888', values: vzByPlan[p] })), num);
    $('#vz-note').textContent = 'Cuenta las páginas que ElevenLabs leyó con las voces Pulp (narrador, hombre, mujer). Las páginas que ya estaban guardadas en el equipo y la voz del dispositivo no cuestan y no se cuentan aquí. Los créditos que quedan se ven en ElevenLabs > Subscription.';
    const acc = {}; (D.new_accounts_daily || []).forEach(x => acc[x.day] = x.n);
    bars($('#ch-acc'), days, [{ key: 'n', label: 'Nuevas', color: '#3ef3ff', values: acc }], num);
    const dev = {}, devNew = {}; (D.devices_daily || []).forEach(x => { dev[x.day] = (+x.active_people || 0) - (+x.new_people || 0); devNew[x.day] = x.new_people; });
    bars($('#ch-dev'), days, [{ key: 'old', label: 'Que vuelven', color: '#a5b4fc', values: dev }, { key: 'new', label: 'Nuevos', color: '#ff3fb4', values: devNew }], num);

    // plans
    clear($('#plans')).appendChild(table([
      { l: 'Plan', f: r => pill(r.plan) }, { l: 'Activos', k: 'total', n: 1 }, { l: 'Pagados', k: 'paid', n: 1 }, { l: 'Cortesía', k: 'given', n: 1 },
    ], plans));
    // funnel
    const fu = D.funnel || {}, top = +fu.people || 0, fbox = clear($('#funnel')), fl = el('div', 'fun');
    [['people', 'Llegaron'], ['added_a_comic', 'Agregaron un cómic'], ['read_1_or_more', 'Leyeron 1+'], ['read_3_or_more', 'Leyeron 3+'], ['came_back_another_day', 'Volvieron otro día'], ['signed_in', 'Iniciaron sesión'], ['trial_ended', 'Terminaron la prueba'], ['saw_plans_wall', 'Vieron los planes'], ['opened_checkout', 'Abrieron el pago'], ['paid', 'Pagaron']].forEach(([k, l]) => {
      const v = +fu[k] || 0, pct = top ? Math.round(v * 100 / top) : 0, tr = el('div', 'tr'), i = el('i');
      i.style.width = pct + '%'; tr.appendChild(i);
      const vv = el('div', 'v'); add(vv, el('b', '', num(v)), ' ' + pct + '%');
      add(fl, add(el('div', 'st'), el('div', '', l), tr, vv));
    });
    const conv = fu.trial_ended ? Math.round((+fu.paid || 0) * 1000 / fu.trial_ended) / 10 : null;
    add(fbox, fl, el('p', 'mut small', conv == null ? 'Aún nadie terminó la prueba.' : 'De quienes terminaron la prueba, ' + conv + '% pagó.'));
    // expiring
    clear($('#expiring')).appendChild(table([
      { l: 'Correo', k: 'email' }, { l: 'Plan', f: r => add(el('span'), pill(r.plan), el('span', 'src', SRC_ES[r.source] || r.source)) }, { l: 'Vence', f: r => day(r.expires_at) },
    ], D.expiring, r => openUser(r.email)));
    clear($('#aitop')).appendChild(table([
      { l: 'Correo', k: 'email' }, { l: 'Plan', f: r => pill(r.plan) }, { l: 'Traducción', k: 'translate', n: 1 }, { l: 'Fichas', k: 'card', n: 1 }, { l: 'Total', k: 'total', n: 1 },
    ], D.ai_top, r => openUser(r.email)));
    const cb = clear($('#cloud'));
    add(cb, el('p', 'mut small', bytes(C.bytes) + ' en ' + num(C.files) + ' archivos de ' + num(C.people) + ' personas. R2 cobra ~US$0.015 por GB al mes: unos ' + money((+C.bytes || 0) / 1e9 * 0.015) + ' al mes.'));
    cb.appendChild(table([{ l: 'Correo', k: 'email' }, { l: 'Plan', f: r => pill(r.plan) }, { l: 'Archivos', k: 'files', n: 1 }, { l: 'Usa', f: r => bytes(r.bytes), n: 1 }], D.cloud_top, r => openUser(r.email)));

    // real AI spend measured by the AI server
    const TASK_ES = { translate: 'Traducir (motor actual)', translate2: 'Traducir (dos pasos)', voice: 'Leer en voz alta (voces Pulp)', 'voice-script': 'Guion para la voz del dispositivo', identify: 'Identificar', explain: 'Explicar', quote: 'Citas del Pad', panels: 'Viñetas con IA', card: 'Fichas' };
    const ac = clear($('#aicost')), rows = D.ai_cost || [];
    ac.appendChild(table([{ l: 'Qué', f: r => TASK_ES[r.task] || r.task }, { l: 'Usos', f: r => num(r.n), n: 1 }, { l: 'Total', f: r => money(r.usd), n: 1 },
      { l: 'Por uso', f: r => 'US$' + (+r.each || 0).toFixed(4), n: 1 }], rows));
    const tot = rows.reduce((a, r) => a + (+r.usd || 0), 0);
    add(ac, el('p', 'mut small', rows.length ? 'Total medido: ' + money(tot) + '. Sale de los tokens reales de cada respuesta (las fichas todavía no se miden). Compara aquí el costo por página de los dos motores de traducción.' : 'Empieza a contar desde esta versión.'));

    // revenue (Paddle, slower: separate)
    try {
      const R = (await api('revenue', { days: 30 })).r;
      if (R.error) { revK.textContent = '—'; revS.textContent = 'ver nota'; $('#rev-note').textContent = R.error; clear($('#ch-rev')); clear($('#sales')).appendChild(el('p', 'empty', R.error)); return; }
      const usd = R.by.USD || { total: 0, earnings: 0, n: 0 };
      revK.textContent = money(usd.total);
      revS.textContent = num(R.n) + ' ventas · te quedan ' + money(usd.earnings) + ' tras Paddle';
      bars($('#ch-rev'), days, [{ key: 'usd', label: 'USD', color: '#34d399', values: R.daily }], v => money(v));
      const others = Object.keys(R.by).filter(k => k !== 'USD');
      $('#rev-note').textContent = 'Total cobrado con impuestos; "te quedan" ya descuenta impuestos y la comisión de Paddle.' + (others.length ? ' Otras monedas: ' + others.map(k => money(R.by[k].total, k)).join(', ') + '.' : '');
      clear($('#sales')).appendChild(table([{ l: 'Cuándo', f: r => dt(r.at) }, { l: 'Plan', k: 'plan' }, { l: 'Total', f: r => money(r.total, r.cur), n: 1 }], R.recent));
    } catch (e) { revK.textContent = '—'; revS.textContent = e.message; }
  }
  $('#dre').addEventListener('click', () => loadDash());

  // ---------- users ----------
  // app versions: "123|2026-12-24" = PR number|build date, the same label as Tu cuenta > Versión in the app
  const verParts = v => { const m = /^(\d*)\|(\d{4}-\d\d-\d\d)$/.exec(v || ''); return m && { pr: +m[1] || 0, day: m[2] }; };
  const verDay = d => new Date(d + 'T12:00:00Z').toLocaleDateString('es-MX', { timeZone: 'UTC', day: 'numeric', month: 'short' });
  const verText = v => { const m = verParts(v); return m ? (m.pr ? 'PR ' + m.pr : verDay(m.day)) : 'anterior a PR 123'; };   // PR 123 is the first one that reports it
  let liveVer = '';
  async function loadLive() {
    try { const m = /LABEL = '([^']*)'/.exec(await (await fetch('/app/sw.js', { cache: 'no-store' })).text()); liveVer = m && verParts(m[1]) ? m[1] : ''; } catch (e) {}
  }
  function verTag(v) {
    const s = el('span', '', verText(v));
    if (liveVer) s.className = v === liveVer ? 'ver ok' : 'ver old';
    const m = verParts(v); if (m) s.title = 'Versión del ' + verDay(m.day);
    return s;
  }
  // the list shows the device used last; the rest are in the person's sheet
  function verCell(devs) {
    if (!devs || !devs.length) return '—';
    const c = add(el('span'), verTag(devs[0].v));
    if (devs.length > 1) add(c, el('span', 'src', '+' + (devs.length - 1) + (devs.length > 2 ? ' equipos' : ' equipo')));
    return c;
  }
  async function loadUsers(q) {
    const box = clear($('#ulist')); add(box, el('p', 'empty', 'Buscando…'));
    try {
      const [{ users, versions }] = await Promise.all([api('users', { q }), loadLive()]);
      clear(box).appendChild(table([
        { l: 'Correo', f: r => add(el('span'), r.email || '—', r.user_id ? null : el('span', 'src', 'sin cuenta aún')) },
        { l: 'Plan', f: r => r.plan ? add(el('span'), pill(r.plan), el('span', 'src', SRC_ES[r.source] || r.source || '')) : pill('free') },
        { l: 'Vence', f: r => r.plan ? (r.until ? day(r.until) : 'nunca') : '' },
        { l: 'Nota', f: r => r.note || '' },
        { l: 'Última vez', f: r => r.user_id ? ago(r.last_sign_in_at) : '' },
        { l: 'Versión', f: r => r.user_id && versions ? verCell(versions[r.user_id]) : '' },
        { l: 'IA mes', k: 'ai_month', n: 1 },
        { l: 'Nube', f: r => +r.cloud_bytes ? bytes(r.cloud_bytes) : '', n: 1 },
      ], users, r => openUser(r.email)));
      add(box, el('p', 'mut small', !versions ? 'Para ver la versión de cada quien falta correr supabase/app-versions.sql en Supabase.'
        : 'Versión: la del último equipo que usó cada persona' + (liveVer ? '. La más reciente es ' + verText(liveVer) + ' (en verde)' : '') + '.'));
      if (users && users.length >= 100) add(box, el('p', 'mut small', 'Se muestran las primeras 100. Busca para afinar.'));
    } catch (e) { clear(box).appendChild(el('p', 'empty', e.message)); }
  }
  $('#uf').addEventListener('submit', e => { e.preventDefault(); loadUsers($('#uq').value.trim()); });
  $('#gnew').addEventListener('click', () => openGrant(''));

  // the side sheet
  const sheet = $('#sheet');
  const closeSheet = () => sheet.classList.add('hid');
  $('#sx').addEventListener('click', closeSheet);
  sheet.addEventListener('click', e => { if (e.target === sheet) closeSheet(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
  function openSheet() { sheet.classList.remove('hid'); return clear($('#sbody')); }

  function planSelect(val) { const s = el('select'); ['basic', 'plus', 'pro', 'founder'].forEach(p => { const o = el('option', '', PLAN_ES[p]); o.value = p; if (p === val) o.selected = true; s.appendChild(o); }); return s; }
  function lengthSelect(withKeep) {
    const s = el('select');
    (withKeep ? [['', 'No cambiar']] : []).concat([['1', '1 mes'], ['3', '3 meses'], ['6', '6 meses'], ['12', '1 año'], ['24', '2 años'], ['date', 'Hasta una fecha…'], ['never', 'Sin vencimiento']]).forEach(([v, l]) => { const o = el('option', '', l); o.value = v; s.appendChild(o); });
    if (!withKeep) s.value = '12';
    return s;
  }
  function lengthBody(sel, date) { const v = sel.value; return v === 'never' ? { never: true } : v === 'date' ? { until: date.value ? date.value + 'T23:59:59-06:00' : '' } : v ? { months: +v } : {}; }

  function openGrant(email) {
    const b = openSheet();
    add(b, el('h2', '', 'Dar un plan de cortesía'), el('p', 'mut small', 'Funciona aunque la persona aún no tenga cuenta: el plan se le activa la primera vez que entre con ese correo.'));
    const f = el('form', 'form2');
    const em = el('input'); em.type = 'email'; em.required = true; em.value = email || ''; em.placeholder = 'persona@correo.com'; em.autocapitalize = 'off';
    const pl = planSelect('pro'), len = lengthSelect(false), dte = el('input'); dte.type = 'date';
    const nm = el('input'); nm.placeholder = 'p. ej. Efrain Torres'; const nt = el('input'); nt.placeholder = 'p. ej. podcast Digging for Kryptonite';
    const dl = add(el('label', 'full hid'), 'Fecha', dte);
    len.addEventListener('change', () => dl.classList.toggle('hid', len.value !== 'date'));
    add(f, add(el('label', 'full'), 'Correo', em), add(el('label'), 'Plan', pl), add(el('label'), 'Duración', len), dl,
      add(el('label'), 'Nombre (para la referencia)', nm), add(el('label'), 'Nota', nt));
    const go = el('button', 'btn pri full', 'Dar plan'); go.type = 'submit'; f.appendChild(go);
    f.addEventListener('submit', async e => {
      e.preventDefault(); if (go.disabled) return; go.disabled = true;
      try {
        const body = Object.assign({ email: em.value.trim(), plan: pl.value, name: nm.value, note: nt.value }, lengthBody(len, dte));
        const { row } = await api('grant', null, body);
        toast('Listo: ' + (PLAN_ES[row.plan] || row.plan) + ' para ' + row.email + ' (' + row.ref + ').');
        loaded.dash = false; openUser(row.email); if (tab === 'users') loadUsers($('#uq').value.trim());
      } catch (err) { toast(err.message, true); } finally { go.disabled = false; }
    });
    b.appendChild(f); em.focus();
  }

  async function openUser(email) {
    const b = openSheet(); add(b, el('p', 'empty', 'Cargando…'));
    let u, devs; try { const [d] = await Promise.all([api('user', { email }), loadLive()]); u = d.u; devs = d.versions && d.versions[u.user_id] || []; } catch (e) { clear(b).appendChild(el('p', 'empty', e.message)); return; }
    clear(b);
    add(b, el('h2', '', u.email));
    const cur = u.current;
    const head = el('div', 'row'); add(head, cur ? pill(cur.plan) : pill('free'), el('span', 'mut small', cur ? (SRC_ES[cur.source] || cur.source) + ' · ' + left(cur.expires_at) : 'sin plan activo: prueba o se le acabó'));
    b.appendChild(head);
    const facts = el('dl', 'facts');
    const fact = (k, v) => add(facts, el('dt', '', k), el('dd', '', v));
    fact('Cuenta', u.user_id ? 'creada ' + day(u.created_at) : 'todavía no entra a Pulp con este correo');
    if (u.user_id) fact('Última vez', dt(u.last_sign_in_at) + ' (' + ago(u.last_sign_in_at) + ')');
    const ai = u.ai_month || {};
    fact('IA este mes', Object.keys(ai).length ? Object.keys(ai).map(k => k + ' ' + ai[k]).join(' · ') : 'nada');
    fact('IA desde siempre', num(u.ai_total) + ' usos');
    fact('Nube', +u.cloud_files ? bytes(u.cloud_bytes) + ' en ' + num(u.cloud_files) + ' archivos' : 'nada');
    add(b, el('h3', '', 'Cuenta'), facts);
    if (devs.length) {
      add(b, el('h3', '', 'Equipos'));
      b.appendChild(table([{ l: 'Equipo', k: 'name' }, { l: 'Versión', f: r => verTag(r.v) }, { l: 'Último uso', f: r => verParts('|' + r.at) ? verDay(r.at) : '—' }], devs));
    }

    add(b, el('h3', '', 'Planes'));
    const gb = el('button', 'btn sm', '+ Dar cortesía a este correo'); gb.type = 'button'; gb.addEventListener('click', () => openGrant(u.email)); b.appendChild(gb);
    if (!u.plans.length) add(b, el('p', 'empty', 'Nunca ha tenido un plan.'));
    u.plans.forEach(p => {
      const dead = p.revoked || (p.expires_at && Date.parse(p.expires_at) < Date.now());
      const box = el('div', 'pl' + (dead ? ' dead' : ''));
      add(box, add(el('div', 'top'), pill(p.plan, p.revoked), el('span', 'src', SRC_ES[p.source] || p.source), p.revoked ? el('span', 'src', p.source === 'paddle' ? 'reembolsado' : 'quitado') : null, el('span', 'ref', p.ref)));
      add(box, el('div', 'meta', 'Desde ' + day(p.created_at) + ' · ' + left(p.expires_at) + (p.updated_at ? ' · cambiado ' + day(p.updated_at) : '')));
      if (p.note) add(box, el('div', 'meta', '📝 ' + p.note));
      if (p.source === 'courtesy' || p.source === 'manual') {
        const acts = el('div', 'acts');
        const ed = el('button', 'btn sm', 'Cambiar'); ed.type = 'button';
        const rv = el('button', 'btn sm' + (p.revoked ? '' : ' danger'), p.revoked ? 'Reactivar' : 'Quitar'); rv.type = 'button';
        ed.addEventListener('click', () => editPlan(box, p, u.email));
        rv.addEventListener('click', async () => {
          if (!p.revoked && !confirm('¿Quitar el plan ' + (PLAN_ES[p.plan] || p.plan) + ' a ' + u.email + '? Lo pierde en cuanto la app vuelva a revisar su plan.')) return;
          rv.disabled = true;
          try { await api('revoke', null, { id: p.id, on: !!p.revoked }); toast(p.revoked ? 'Plan reactivado.' : 'Plan quitado.'); loaded.dash = false; openUser(u.email); }
          catch (err) { toast(err.message, true); rv.disabled = false; }
        });
        add(acts, ed, rv); box.appendChild(acts);
      } else if (p.source === 'paddle') add(box, el('div', 'meta', 'Pagado: reembolsos y cancelaciones van en Paddle.'));
      b.appendChild(box);
    });
    if (u.log && u.log.length) {
      add(b, el('h3', '', 'Cambios desde el panel'));
      b.appendChild(table([{ l: 'Cuándo', f: r => dt(r.at) }, { l: 'Qué', f: r => ({ grant: 'dio', update: 'cambió', revoke: 'quitó', restore: 'reactivó' }[r.action] || r.action) }, { l: 'Ref', k: 'ref' }], u.log));
    }
  }

  function editPlan(box, p, email) {
    if (box.querySelector('form')) return;
    const f = el('form', 'form2');
    const pl = planSelect(p.plan), len = lengthSelect(true), dte = el('input'); dte.type = 'date';
    const nt = el('input'); nt.value = p.note || '';
    const dl = add(el('label', 'full hid'), 'Fecha', dte);
    len.addEventListener('change', () => dl.classList.toggle('hid', len.value !== 'date'));
    add(f, add(el('label'), 'Plan', pl), add(el('label'), 'Vencimiento (desde hoy)', len), dl, add(el('label', 'full'), 'Nota', nt));
    const row = el('div', 'row full'), go = el('button', 'btn pri sm', 'Guardar'), no = el('button', 'btn sm', 'Cancelar');
    go.type = 'submit'; no.type = 'button'; no.addEventListener('click', () => f.remove());
    add(row, go, no); f.appendChild(row);
    f.addEventListener('submit', async e => {
      e.preventDefault(); if (go.disabled) return; go.disabled = true;
      try {
        await api('update', null, Object.assign({ id: p.id, plan: pl.value, note: nt.value }, lengthBody(len, dte)));
        toast('Plan actualizado.'); loaded.dash = false; openUser(email);
      } catch (err) { toast(err.message, true); go.disabled = false; }
    });
    box.appendChild(f);
  }

  // ---------- feedback ----------
  async function loadFb() {
    const box = clear($('#flist')); add(box, el('p', 'empty', 'Cargando…'));
    try {
      const d = await api('feedback', { asked: $('#fa').value, score: $('#fs').value, text: $('#ft').checked ? '1' : '', limit: 200 });
      clear($('#fsum')).appendChild(table([
        { l: 'Dónde', f: r => FB_WHERE[r.asked] || r.asked }, { l: 'Respuestas', k: 'answers', n: 1 }, { l: 'Promedio', k: 'avg_score', n: 1 },
        { l: '😣🙁', k: 'unhappy', n: 1 }, { l: '🙂😍', k: 'happy', n: 1 }, { l: 'Con comentario', k: 'with_comment', n: 1 }, { l: 'Última', f: r => dt(r.last_at) },
      ], d.sum));
      clear(box);
      if (!d.items.length) add(box, el('p', 'empty', 'Nada con estos filtros.'));
      d.items.forEach(o => {
        const c = el('div', 'op');
        add(c, el('span', 'f', FACES[o.score] || '·'), el('b', '', FB_WHERE[o.asked] || o.asked),
          el('span', 'mut small', ' · ' + dt(o.at) + ' · ' + [o.st === 'paid' ? 'pagó' : o.st === 'over' ? 'prueba terminada' : o.st === 'trial' ? 'en prueba' : '', PLAN_ES[o.plan] || o.plan, o.lang, o.dev, o.country].filter(Boolean).join(' · ')));
        if (o.comment) add(c, el('div', 'c', o.comment));
        if (o.email) { const a = el('a', '', o.email); a.href = 'mailto:' + encodeURIComponent(o.email).replace(/%40/g, '@'); add(c, add(el('div'), a)); }
        box.appendChild(c);
      });
    } catch (e) { clear(box).appendChild(el('p', 'empty', e.message)); }
  }
  ['#fa', '#fs', '#ft'].forEach(s => $(s).addEventListener('change', loadFb));

  // ---------- switches ----------
  const THEMES = [['heroes', 'Héroes'], ['villains', 'Villanos'], ['classic', 'Clásico']];
  const KINDS = [['identify', 'Identificar'], ['explain', 'Explicar y citas'], ['translate', 'Traducir páginas'], ['card', 'Fichas del número']];
  const AI_ROWS = [['AI_LIMITS_FREE', 'Prueba (en total)'], ['AI_LIMITS_PLUS_MONTH', 'Plus (al mes)'], ['AI_LIMITS_PRO_MONTH', 'Pro (al mes)'], ['AI_LIMITS_MONTH', 'Fundador (al mes)']];
  async function loadSet() {
    const box = clear($('#setlist')); add(box, el('p', 'empty', 'Cargando…'));
    let list;
    try { list = (await api('settings')).list; } catch (e) { clear(box).appendChild(el('p', 'empty', e.message)); return; }
    const S = {}; list.forEach(x => S[x.key] = x);
    clear(box);
    const save = async (key, value, btn) => {
      if (btn) btn.disabled = true;
      try { await api('setting', null, { key, value }); toast(value == null ? 'Volvió al valor de Cloudflare.' : 'Guardado. La app lo verá en unos minutos.'); loadSet(); }
      catch (e) { toast(e.message, true); if (btn) btn.disabled = false; }
    };
    const card = (title, keys, body, onSave, wide) => {
      const c = el('div', 'box' + (wide ? ' wide' : '')); add(c, el('h2', '', title)); c.appendChild(body);
      const row = el('div', 'row'), go = el('button', 'btn pri sm', 'Guardar'); go.type = 'button';
      go.addEventListener('click', () => onSave(go)); row.appendChild(go);
      const mine = keys.filter(k => S[k] && S[k].panel != null);
      if (mine.length) {
        const back = el('button', 'btn sm', 'Volver a Cloudflare'); back.type = 'button';
        back.addEventListener('click', async () => { back.disabled = true; for (const k of mine) await save(k, null); });
        row.appendChild(back);
        const last = mine.map(k => S[k]).sort((a, b) => String(b.at).localeCompare(String(a.at)))[0];
        add(c, el('p', 'mut small', 'Cambiado desde el panel el ' + dt(last.at) + (wide ? '' : ' · En Cloudflare: ' + keys.map(k => S[k].cloudflare === '' ? '(vacío)' : S[k].cloudflare).join(' · '))));
      } else add(c, el('p', 'mut small', 'Hoy usa el valor de Cloudflare.'));
      c.appendChild(row); box.appendChild(c);
    };
    // purchase
    const po = el('label', 'chk'), poi = el('input'); poi.type = 'checkbox'; poi.checked = S.PAY_OPEN.use !== '0';
    add(po, poi, 'Compra abierta (botones de pago visibles)');
    card('Compra', ['PAY_OPEN'], add(el('div'), po, el('p', 'mut small', 'Apágalo si algo falla con Paddle: la app dice "abre muy pronto" y nadie puede pagar.')), b => save('PAY_OPEN', poi.checked ? '1' : '0', b));
    // themes
    const on = String(S.FREE_THEMES.use || '').split(',').filter(Boolean), tb = el('div'), checks = [];
    THEMES.forEach(([id, l]) => { const lb = el('label', 'chk'), i = el('input'); i.type = 'checkbox'; i.checked = on.includes(id); i.value = id; checks.push(i); add(lb, i, l); tb.appendChild(lb); });
    add(tb, el('p', 'mut small', 'Cyberpunk y Minimalista siempre son gratis. Los marcados aquí se abren para todos, también en la prueba y en Básico.'));
    card('Temas gratis para todos', ['FREE_THEMES'], tb, b => save('FREE_THEMES', checks.filter(i => i.checked).map(i => i.value).join(','), b));
    // trial
    const num2 = (v, min, max) => { const i = el('input'); i.type = 'number'; i.min = min; i.max = max; i.value = v; return i; };
    const td = num2(S.TRIAL_DAYS.use, 1, 60), tc = num2(S.TRIAL_COMICS.use, 1, 200), tf = el('div', 'form2');
    add(tf, add(el('label'), 'Días', td), add(el('label'), 'Cómics', tc), el('p', 'mut small full', 'Lo que pase primero. Cuenta para equipos nuevos y para los que ya están en prueba.'));
    card('Prueba gratis', ['TRIAL_DAYS', 'TRIAL_COMICS'], tf, async b => { await save('TRIAL_DAYS', td.value, b); await save('TRIAL_COMICS', tc.value, b); });
    // cloud
    const gp = num2(S.CLOUD_GB_PLUS.use, 1, 2000), gr = num2(S.CLOUD_GB_PRO.use, 1, 2000), gf = num2(S.CLOUD_GB_FOUNDER.use, 1, 2000), gfm = el('div', 'form2');
    add(gfm, add(el('label'), 'Plus (GB)', gp), add(el('label'), 'Pro (GB)', gr), add(el('label'), 'Fundador (GB)', gf));
    card('Nube por plan', ['CLOUD_GB_PLUS', 'CLOUD_GB_PRO', 'CLOUD_GB_FOUNDER'], gfm, async b => { await save('CLOUD_GB_PLUS', gp.value, b); await save('CLOUD_GB_PRO', gr.value, b); await save('CLOUD_GB_FOUNDER', gf.value, b); });
    // AI limits
    const t = el('table'), h = el('tr'), inputs = {};
    add(h, el('th', '', 'Plan')); KINDS.forEach(([, l]) => add(h, el('th', 'n', l))); t.appendChild(h);
    AI_ROWS.forEach(([k, l]) => {
      let v = {}; try { v = JSON.parse(S[k].use || '{}'); } catch (e) {}
      const tr = el('tr'); add(tr, el('td', '', l)); inputs[k] = {};
      KINDS.forEach(([kind]) => { const i = num2(v[kind] != null ? v[kind] : '', 0, 100000); i.className = 'mini'; inputs[k][kind] = i; add(tr, add(el('td', 'n'), i)); });
      t.appendChild(tr);
    });
    card('Límites de IA', AI_ROWS.map(r => r[0]), add(el('div'), add(el('div', 'wrap'), t), el('p', 'mut small', '0 = no incluido. Los planes pagados tienen además un tope por día (Cloudflare AI_LIMITS). Con los créditos de IA activos (credits.sql), traducir, voz y fichas usan créditos en vez de estos topes al mes.')), async b => {
      for (const [k] of AI_ROWS) { const o = {}; KINDS.forEach(([kind]) => { if (inputs[k][kind].value !== '') o[kind] = +inputs[k][kind].value; }); await save(k, JSON.stringify(o), b); }
    }, true);
    // AI credits (supabase/credits.sql): what each plan gets a month (trial: in total) and what each use spends
    const CR_PLANS = [['free', 'Prueba (en total)'], ['basic', 'Básico'], ['plus', 'Plus'], ['pro', 'Pro'], ['founder', 'Fundador']];
    const CR_COST = [['translate', 'Página traducida'], ['voice', 'Página con voces Pulp'], ['card', 'Ficha del número']];
    const crIn = {}, crBox = el('div'), crForm = el('div', 'form2');
    let crv = {}, ccv = {}; try { crv = JSON.parse(S.AI_CREDITS.use || '{}'); ccv = JSON.parse(S.AI_CREDIT_COST.use || '{}'); } catch (e) {}
    CR_PLANS.forEach(([k, l]) => { crIn['p.' + k] = num2(crv[k] != null ? crv[k] : '', 0, 100000); add(crForm, add(el('label'), l, crIn['p.' + k])); });
    const ccForm = el('div', 'form2');
    CR_COST.forEach(([k, l]) => { crIn['c.' + k] = num2(ccv[k] != null ? ccv[k] : '', 0, 1000); add(ccForm, add(el('label'), l, crIn['c.' + k])); });
    add(crBox, el('p', 'mut small', 'Créditos al mes por plan (no se acumulan). Los paquetes comprados no vencen y se usan después de los del plan.'), crForm,
      el('p', 'mut small', 'Cuánto gasta cada uso. Identificar, explicar, citas y viñetas no gastan créditos.'), ccForm);
    card('Créditos de IA', ['AI_CREDITS', 'AI_CREDIT_COST'], crBox, async b => {
      const p = {}, c = {};
      CR_PLANS.forEach(([k]) => { if (crIn['p.' + k].value !== '') p[k] = +crIn['p.' + k].value; });
      CR_COST.forEach(([k]) => { if (crIn['c.' + k].value !== '') c[k] = +crIn['c.' + k].value; });
      await save('AI_CREDITS', JSON.stringify(p), b); await save('AI_CREDIT_COST', JSON.stringify(c), b);
    }, true);
    // unlimited AI for a few accounts (no credits, no limits): emails live only here or in Cloudflare
    const ul = el('textarea'); ul.rows = 2; ul.value = String(S.AI_UNLIMITED.use || '').split(',').filter(Boolean).join(', '); ul.style.width = '100%';
    card('IA ilimitada', ['AI_UNLIMITED'], add(el('div'), ul, el('p', 'mut small', 'Correos de las cuentas sin límite de IA, separados por coma. No gastan créditos ni tienen topes por día o por mes. Las voces Pulp siguen saliendo del saldo de ElevenLabs.')), b => save('AI_UNLIMITED', ul.value, b), true);
    // discounts
    const dbx = clear($('#disc')); add(dbx, el('p', 'empty', 'Cargando…'));
    try {
      const r = (await api('discounts')).r;
      clear(dbx);
      if (r.error) { add(dbx, el('p', 'empty', r.error)); return; }
      dbx.appendChild(table([
        { l: 'Código', f: x => x.code || '(sin código)' }, { l: 'Qué', f: x => x.type === 'percentage' ? x.amount + '%' : money((+x.amount || 0) / 100, x.currency) },
        { l: 'Usos', f: x => num(x.used) + (x.limit ? ' / ' + num(x.limit) : ''), n: 1 }, { l: 'Vence', f: x => x.expires_at ? day(x.expires_at) : 'nunca' },
        { l: 'Estado', f: x => x.status === 'active' ? 'activo' : 'archivado' }, { l: 'Nota', f: x => x.description || '' },
      ], r.list));
    } catch (e) { clear(dbx).appendChild(el('p', 'empty', e.message)); }
  }

  // ---------- go ----------
  if (ses) start().catch(e => { if (e.message !== 'signin') showLogin(e.message); });
  else showLogin();
})();
