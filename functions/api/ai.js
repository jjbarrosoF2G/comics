// Pulp Reader AI server: POST /api/ai (app.pulpreader.com/api/ai and pulpreader.com/api/ai).
// The Anthropic API key lives only here, as the Cloudflare secret ANTHROPIC_API_KEY.
// Every call needs a signed-in Pulp Reader account (Supabase access token in Authorization: Bearer ...).
// Supabase counts uses per person per day (function public.pulp_ai_take, see supabase/ai-limits.sql), and
// _lib/limits.js decides per plan: daily + monthly limits for paid plans, no AI for Basic, a small total during the
// first days of a free account (the trial). There is also a daily cap for everyone together (AI_GLOBAL_DAILY).
//
// Tasks (JSON body):
//   { task: "identify",  name, pages?, cover?: dataURL/base64 jpeg, info?: {ComicInfo fields} }
//   { task: "translate", image: dataURL/base64 jpeg|png|webp, lang: "es" }
//   { task: "translate2", image, lang, context?: [lines of the pages before], title? }  (test engine: Haiku reads, Sonnet translates the text)
//   { task: "explain",   image, question?, title?, lang? }
//   { task: "quote",     image, lang? }  (Pad: the words inside one clipped panel; counts as explain)
//   { task: "card",      series, issue, year?, publisher?, title?, gcd?, lang? }  (issue card; its own limit, "card")
//   { task: "panels",    images: [up to 4 page pictures], rtl? }  (Panels view: where each panel is, in reading order;
//                        one use of the Identify allowance per request, whatever the number of pages)
// Answer: { ok: true, task, result, usage: { used, plan } } or { ok: false, error, code } with an HTTP status.
// Codes when a limit stops the use: limit (today's), month (this month's), plan (Basic: no AI), trial (free trial used up or over).
import Anthropic from '../_lib/anthropic.mjs';
import { gate, giveBack, isUnlimited, emailOf } from '../_lib/credits.js';
import { withSettings } from '../_lib/settings.js';

const SB_URL = 'https://moryktiqumyfhhghcgws.supabase.co';
const SB_KEY = 'sb_publishable_olo4fOR9i7YuN5uoWXj7ww_EsJbLZ9t'; // public key, same one the app uses
const MODEL = 'claude-haiku-5-5';
// balloon translation needs precise balloon positions: Haiku placed them badly in real pages, Sonnet 5.5 does it well
const TRANSLATE_MODEL = 'claude-sonnet-5-5';
const GLOBAL_DAILY = 2000; // all users together; override with AI_GLOBAL_DAILY
const MAX_IMAGE = 2.5 * 1024 * 1024; // base64 characters

const LANGS = { es: 'Spanish (Latin America)', 'es-419': 'Spanish (Latin America)', 'es-ES': 'Spanish (Spain)', en: 'English', fr: 'French', it: 'Italian', pt: 'Portuguese (Brazil)', de: 'German' };

const json = (o, status) => new Response(JSON.stringify(o), { status: status || 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const fail = (status, code, error) => json({ ok: false, code, error }, status);

function intEnv(v, d) { const n = parseInt(v, 10); return n > 0 ? n : d; }
// "data:image/jpeg;base64,...." or bare base64 -> { media_type, data }
function imageOf(s) {
  if (typeof s !== 'string' || !s) return null;
  let media = 'image/jpeg', data = s;
  const m = s.match(/^data:(image\/(?:jpeg|png|webp|gif));base64,/);
  if (m) { media = m[1]; data = s.slice(m[0].length); }
  if (data.length > MAX_IMAGE || !/^[A-Za-z0-9+/=\s]+$/.test(data.slice(0, 200))) return null;
  return { type: 'image', source: { type: 'base64', media_type: media, data } };
}
const clip = (s, n) => String(s == null ? '' : s).slice(0, n);

/* ---------- the three tasks: prompt, output shape, and how much they may write ---------- */
const nul = t => ({ type: [t, 'null'] });
const IDENTIFY_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['series', 'issue', 'volume_year', 'title', 'publisher', 'year', 'writer', 'artist', 'confidence', 'note'],
  properties: {
    series: nul('string'), issue: nul('string'), volume_year: nul('integer'), title: nul('string'), publisher: nul('string'),
    year: nul('integer'), writer: nul('string'), artist: nul('string'),
    confidence: { type: 'string', enum: ['high', 'medium', 'low'] }, note: nul('string'),
  },
};
const TRANSLATE_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['source', 'items'],
  properties: {
    source: { type: 'string' },
    items: { type: 'array', items: {
      type: 'object', additionalProperties: false, required: ['box', 'kind', 'style', 'speaker', 'text', 'tr'],
      properties: {
        box: { type: 'array', items: { type: 'number' } },
        kind: { type: 'string', enum: ['speech', 'thought', 'caption', 'whisper'] },
        style: { type: 'string', enum: ['balloon', 'box', 'floating'] },
        speaker: { type: 'string' }, text: { type: 'string' }, tr: { type: 'string' },
      },
    } },
  },
};

function identifyRequest(b) {
  const name = clip(b.name, 300);
  if (!name) return null;
  const info = b.info && typeof b.info === 'object' ? JSON.stringify(b.info).slice(0, 1500) : '';
  const content = [];
  const img = imageOf(b.cover);
  if (img) content.push(img);
  content.push({ type: 'text', text:
    'Identify this comic book for a reader\'s library.\n' +
    'File name: ' + name + '\n' +
    (b.pages ? 'Pages: ' + (+b.pages || '') + '\n' : '') +
    (info ? 'ComicInfo.xml inside the file: ' + info + '\n' : '') +
    (img ? 'The picture is its first page (usually the cover).\n' : 'There is no picture.\n') +
    'Give the series name as printed on the cover (no issue number, no year), the issue number as a string (e.g. "1", "0", "12.1", "Annual 2"), ' +
    'volume_year = the year that volume of the series started, title = the story title if there is one, the publisher, the cover year, and the main writer and artist if you know them. ' +
    'Use null for anything you cannot tell. confidence: high only if the cover and the name agree and you are sure; low if you are guessing. note: one short line if something is odd, else null.' });
  return { max_tokens: 600, schema: IDENTIFY_SCHEMA, messages: [{ role: 'user', content }] };
}

const translatePrompt = lang => `You are a professional comic book letterer and translator. Look at this comic page and find every speech balloon, thought balloon, caption box and floating caption that has words. Skip sound effects drawn into the art, signs, logos and the credits list (writer, artist, editor names). Do include recap text ("Previously..." pages, the story so far), story titles and long captions, even in small letters.
For each one give: box = the tight rectangle around the lettered words only (not the whole balloon or its tail) as [x, y, w, h], fractions from 0 to 1 of the page width and height, measured from the top-left corner; kind; style (balloon for any balloon shape, box for a caption in a coloured box, floating for words lettered straight on the art); speaker (who says it, or Narrator); text = the words exactly as lettered, keeping the capitals as they appear; tr = the ${lang} translation. One item per balloon, in reading order. source = the language of the lettering.
Translate the way a professional comics translator would for a published ${lang} edition: natural, in each character's voice and register, keeping names (Batman, Gotham), ellipses and dashes that run across balloons. Keep each translation about as long as the original so it fits the same balloon. Wrap the words that carry the emphasis (the bold or italic words of the original) in *asterisks*. Write in normal sentence case; the app sets capitals.`;

function translateRequest(b) {
  const img = imageOf(b.image), lang = LANGS[b.lang] || LANGS.es;
  if (!img) return null;
  return { max_tokens: 6000, schema: TRANSLATE_SCHEMA, messages: [{ role: 'user', content: [img, { type: 'text', text: translatePrompt(lang) }] }] };
}

function explainRequest(b) {
  const img = imageOf(b.image), lang = LANGS[b.lang] || LANGS.es;
  if (!img) return null;
  const q = clip(b.question, 1000).trim();
  return {
    max_tokens: 1500,
    system: 'You help people enjoy the comics they are reading in Pulp Reader. Answer in ' + lang + ', in a friendly, short way (at most about 120 words unless asked for more). ' +
      'Talk about what is on the page: who the characters are, what is happening, references and context a reader might miss. Do not spoil later issues unless asked. Plain text, no headings.',
    messages: [{ role: 'user', content: [img, { type: 'text', text: (b.title ? 'Comic: ' + clip(b.title, 200) + '\n' : '') + (q || 'Explain this page: what is going on and anything a reader might miss.') }] }],
  };
}

// Pad: read the words of one clipped panel so the reader can keep them as a quote
const QUOTE_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['quotes'],
  properties: { quotes: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['speaker', 'text'], properties: { speaker: nul('string'), text: { type: 'string' } } } } },
};
function quoteRequest(b) {
  const img = imageOf(b.image);
  if (!img) return null;
  return {
    max_tokens: 1200, schema: QUOTE_SCHEMA,
    messages: [{ role: 'user', content: [img, { type: 'text', text: 'This picture is one panel (or a piece of a page) that a reader clipped from a comic or a book to keep as a quote. ' +
      'Transcribe the lettered words in reading order, one item per balloon, caption or paragraph. Keep the original language (do not translate). ' +
      'Comics letter in capitals: write the words in normal sentence case instead (keep names, acronyms and shouted words that are clearly emphasised in capitals), and join words split across lines. ' +
      'Leave out sound effects unless they are the only words. speaker = the character who says it when the picture makes it clear, Narrator for captions, otherwise null. If there are no words, return an empty list.' }] }],
  };
}

// Panels view: the panel boxes of up to 4 pages, in reading order. The app moves each edge onto the gutter itself,
// so the boxes only need to be close; what matters is which panels there are and their order.
const PANELS_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['pages'],
  properties: { pages: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['panels'],
    properties: { panels: { type: 'array', items: { type: 'array', items: { type: 'number' } } } } } } },
};
const panelsPrompt = (n, rtl) => `${n > 1 ? 'These are ' + n + ' comic book pages, in order' : 'This is a comic book page'}. A reader app zooms from one panel to the next, so it needs every panel of ${n > 1 ? 'each page' : 'the page'} in reading order.
For each page give panels = a list of boxes [x, y, w, h], in thousandths (0 to 1000) of the page width and height, measured from the top-left corner. Each box is the outer edge of one panel: its border line, or where the art stops at the gutter when there is no border. Art that bleeds off the page edge goes to 0 or 1000.
A panel is one picture frame. Caption boxes, balloons and sound effects that sit on a panel or cross into the gutter belong to the panel they are on: never list them alone, and never let one balloon join two panels into one. An inset panel drawn over a bigger one is its own panel, listed after the panel it sits on. Leave out page headers, page numbers, logos and credits. A cover, a splash page, an ad or a page of text with no panels is one box around the whole art.
Panels sit side by side or one under the other even when the borders are slanted or the gutters are thin, black or broken by art: separate them anyway. Reading order: ${rtl ? 'manga, right to left: top row first, right to left inside each row' : 'top row first, left to right inside each row; when a tall panel spans several rows on one side, read the column next to it top to bottom before moving on'}.
Return one entry in pages for each picture, in the same order.`;
function panelsRequest(b) {
  const list = (Array.isArray(b.images) ? b.images : []).slice(0, 4).map(imageOf);
  if (!list.length || list.some(x => !x)) return null;
  const content = [];
  list.forEach((img, i) => { if (list.length > 1) content.push({ type: 'text', text: 'Page ' + (i + 1) + ':' }); content.push(img); });
  content.push({ type: 'text', text: panelsPrompt(list.length, !!b.rtl) });
  return { max_tokens: 400 + 500 * list.length, schema: PANELS_SCHEMA, messages: [{ role: 'user', content }] };
}

/* ---------- balloon translation in two steps (test engine, task "translate2") ----------
   Step 1: Haiku reads the page: where each balloon is and its words, in the original language (no translation).
           Its boxes only need to land inside the balloon: the app finds the real balloon from the pixels.
   Step 2: Sonnet translates the words only (no picture), with the dialogue of the pages before as context, so
           names, voices and sentences that run from one page to the next stay consistent.
   Same quota as "translate" (one page per request). Every answer carries cost = what this page cost in US$,
   from the real token counts, so the two engines can be compared on real comics.
   Who can use it: Pro accounts, the emails in TR2_USERS (comma separated), or everybody when TR2_OPEN=1.
   Models: AI_MODEL_TR2_READ (default Haiku 5.5), AI_MODEL_TR2_TEXT (default Sonnet 5.5). */
const TR2_READ_MODEL = 'claude-haiku-5-5', TR2_TEXT_MODEL = 'claude-sonnet-5-5';
// US$ per million tokens (input, output), list prices December 2026
const PRICES = { 'claude-haiku-5-5': [0.10, 0.50], 'claude-sonnet-5-5': [2, 10], 'claude-sonnet-5': [2, 10], 'claude-opus-5-5': [4, 20] };
function usd(model, u) {
  const p = PRICES[model] || PRICES[Object.keys(PRICES).find(k => model.indexOf(k) === 0)] || [2, 10];
  if (!u) return 0;
  const inp = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) * 1.25 + (u.cache_read_input_tokens || 0) * 0.1;
  return (inp * p[0] + (u.output_tokens || 0) * p[1]) / 1e6;
}
// real AI spend, kept per day and task for the admin panel (supabase/admin.sql pulp_ai_cost_add); never blocks the answer
async function costLog(env, task, dollars) {
  if (!env.SUPABASE_SECRET_KEY || !(dollars >= 0)) return;
  try {
    await fetch((env.SUPABASE_URL || 'https://moryktiqumyfhhghcgws.supabase.co') + '/rest/v1/rpc/pulp_ai_cost_add', {
      method: 'POST', signal: AbortSignal.timeout(1500),
      headers: { apikey: env.SUPABASE_SECRET_KEY, Authorization: 'Bearer ' + env.SUPABASE_SECRET_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_task: task, p_usd: Math.round(dollars * 1e6) / 1e6 }),
    });
  } catch (e) { console.log('ai: cost log failed', e && e.message); }
}
const READ_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['source', 'items'],
  properties: {
    source: { type: 'string' },
    items: { type: 'array', items: {
      type: 'object', additionalProperties: false, required: ['box', 'kind', 'style', 'speaker', 'text'],
      properties: {
        box: { type: 'array', items: { type: 'integer' } },
        kind: { type: 'string', enum: ['speech', 'thought', 'caption', 'whisper'] },
        style: { type: 'string', enum: ['balloon', 'box', 'floating'] },
        speaker: { type: 'string' }, text: { type: 'string' },
      },
    } },
  },
};
const READ_PROMPT = `This is a comic book page. A reader app will replace the lettering with a translation, so it needs every speech balloon, thought balloon, caption box and floating caption that has words. Skip sound effects drawn into the art, signs, logos, page numbers and the credits list (writer, artist, editor names). Do include recap text ("Previously..." pages, the story so far), story titles and long captions, even in small letters: they are floating (or box) items.
For each one give: box = the rectangle around its lettered words as [x, y, w, h] in thousandths (0 to 1000) of the page width and height, measured from the top-left corner; the box must sit inside that balloon or caption; kind; style (balloon for any balloon shape, box for a caption in a coloured box, floating for words lettered straight on the art); speaker (who says it, or Narrator); text = the words exactly as lettered, joining words split across lines, keeping capitals as they appear and wrapping the bold or emphasised words in *asterisks*.
One item per balloon, in reading order: top row first, left to right inside each row. A balloon joined to another by a short neck is two items. source = the language of the lettering. If there are no words, return an empty list.`;
const TEXT_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['items'],
  properties: { items: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['i', 'tr'], properties: { i: { type: 'integer' }, tr: { type: 'string' } } } } },
};
const textSystem = lang => `You are a professional comics translator preparing the published ${lang} edition of a comic. You get the lettering of one page, balloon by balloon, sometimes with the dialogue of the pages before it.
Translate each balloon naturally, the way a published edition reads: each character keeps their own voice and register; names, code names and places stay as in the original unless they have a well-known ${lang} form; a sentence that runs across balloons (ending or starting with ... or --) still runs across them in the same places; keep every translation about as long as the original so it fits the same balloon. Keep the *asterisks* around the emphasised words, moving them to the matching ${lang} words. Write in normal sentence case; the app sets capitals.
Return one item per balloon with its number i and the translation tr. Never merge, drop or reorder balloons.`;
function tr2Allowed(env, token, q) {
  if (env.TR2_OPEN === '1' || q.plan === 'pro' || isUnlimited(env, token)) return true;
  const list = String(env.TR2_USERS || '').toLowerCase().split(/[\s,]+/).filter(Boolean);
  if (!list.length) return false;
  try {
    const p = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return list.indexOf(String(p.email || '').toLowerCase()) >= 0;
  } catch (e) { return false; }
}
async function translate2Task(env, token, b) {
  const img = imageOf(b.image), lang = LANGS[b.lang] || LANGS.es;
  if (!img) return fail(400, 'bad_input', 'Missing or unreadable picture.');
  let q;
  try { q = await takeQuota(env, token, 'translate'); } catch (e) { return fail(502, 'usage_down', 'Could not check your daily limit. Try again in a moment.'); }
  if (!q.auth) return fail(401, 'signin', 'Your session ended. Sign in again.');
  if (!tr2Allowed(env, token, q)) return fail(403, 'plan', 'This test is not open for your account.');
  if (q.total > intEnv(env.AI_GLOBAL_DAILY, GLOBAL_DAILY)) return fail(503, 'busy', 'The AI features are resting for today. Try again tomorrow.');
  // AI credits (translate, card) or the per-feature limits (_lib/credits.js, _lib/limits.js)
  const g = await gate(env, q, 'translate', token);
  if (g.no) return refuse(g.no, q);

  const res = await (async () => {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, baseURL: env.ANTHROPIC_BASE_URL || undefined, maxRetries: 1, timeout: 60000 });
  const readModel = env.AI_MODEL_TR2_READ || TR2_READ_MODEL, textModel = env.AI_MODEL_TR2_TEXT || TR2_TEXT_MODEL;
  const err = (e, what) => {
    const st = e && e.status;
    console.log('anthropic error translate2', what, st, e && e.message);
    if (st === 429 || st === 529) return fail(503, 'busy', 'The AI is busy right now. Try again in a minute.');
    if (st === 400) return fail(422, 'rejected', 'The AI could not read this page.');
    return fail(502, 'ai_down', 'The AI did not answer. Try again in a moment.');
  };
  const opts = (model, schema) => Object.assign({ output_config: { effort: 'low', format: { type: 'json_schema', schema } } }, /^claude-haiku/.test(model) ? { thinking: { type: 'disabled' } } : {});
  // step 1: read
  let m1, read;
  try { m1 = await client.messages.create(Object.assign({ model: readModel, max_tokens: 4000, messages: [{ role: 'user', content: [img, { type: 'text', text: READ_PROMPT }] }] }, opts(readModel, READ_SCHEMA))); }
  catch (e) { return err(e, 'read'); }
  if (m1.stop_reason === 'refusal') return fail(422, 'refused', 'The AI declined this page.');
  try { read = JSON.parse(m1.content.filter(c => c.type === 'text').map(c => c.text).join('')); }
  catch (e) { return fail(502, m1.stop_reason === 'max_tokens' ? 'too_long' : 'bad_answer', 'The AI answer was cut off. Try again.'); }
  const items = (Array.isArray(read.items) ? read.items : []).slice(0, 60).filter(it => it && it.text && Array.isArray(it.box) && it.box.length === 4).map(it => {
    const k = it.box.some(v => v > 1.5) ? 1000 : 1;
    return { box: it.box.map(v => Math.round(Math.min(Math.max(v / k, 0), 1) * 10000) / 10000), kind: it.kind, style: it.style, speaker: clip(it.speaker, 80), text: clip(it.text, 600) };
  });
  const cost = { read: usd(readModel, m1.usage), text: 0 };
  const tok = { read: [m1.usage && m1.usage.input_tokens, m1.usage && m1.usage.output_tokens], text: [0, 0] };
  // step 2: translate the words, with the pages before as context
  if (items.length) {
    const ctx = (Array.isArray(b.context) ? b.context : []).map(x => clip(x, 400)).join('\n').slice(-int(b.contextMax, 3000));
    const lines = items.map((it, i) => i + '. [' + (it.speaker || '?') + ', ' + it.kind + '] ' + it.text).join('\n');
    const text = (b.title ? 'Comic: ' + clip(b.title, 200) + '\n' : '') +
      (ctx ? 'Dialogue of the pages before (original -> translation already used), for context only:\n' + ctx + '\n\n' : '') +
      'Lettering of this page (' + (read.source || 'English') + '), translate to ' + lang + ':\n' + lines;
    let m2, out;
    try { m2 = await client.messages.create(Object.assign({ model: textModel, max_tokens: 4000, system: textSystem(lang), messages: [{ role: 'user', content: text }] }, opts(textModel, TEXT_SCHEMA))); }
    catch (e) { return err(e, 'text'); }
    if (m2.stop_reason === 'refusal') return fail(422, 'refused', 'The AI declined this page.');
    try { out = JSON.parse(m2.content.filter(c => c.type === 'text').map(c => c.text).join('')); }
    catch (e) { return fail(502, m2.stop_reason === 'max_tokens' ? 'too_long' : 'bad_answer', 'The AI answer was cut off. Try again.'); }
    (Array.isArray(out.items) ? out.items : []).forEach(x => { if (x && items[x.i] && typeof x.tr === 'string') items[x.i].tr = clip(x.tr, 600); });
    cost.text = usd(textModel, m2.usage);
    tok.text = [m2.usage && m2.usage.input_tokens, m2.usage && m2.usage.output_tokens];
  }
  const total = Math.round((cost.read + cost.text) * 1e6) / 1e6;
  console.log('ai translate2 read', readModel, tok.read.join('/'), 'text', textModel, tok.text.join('/'), 'usd', total);
  await costLog(env, 'translate2', total);
  return json({ ok: true, task: 'translate2', result: { source: read.source || '', items: items.filter(it => it.tr), cost: total, costs: cost, tokens: tok, models: [readModel, textModel] }, usage: { used: q.used, plan: q.plan || null, credits: g.credits || undefined } });
  })();
  if (!res.ok) await giveBack(env, g.ticket); // the AI failed: the credits go back
  return res;
}
const int = (v, d) => { const n = parseInt(v, 10); return n > 0 && n <= 8000 ? n : d; };

const TASKS = { identify: identifyRequest, translate: translateRequest, explain: explainRequest, quote: quoteRequest, panels: panelsRequest };
// tasks that share another task's allowance (the database knows identify, translate, explain and card)
const QUOTA_OF = { quote: 'explain', panels: 'identify' };

// a refused use: the limit reached, or no AI credits left (then with the balance, so the app can offer a pack)
function refuse(no, q) {
  const usage = { used: no.limit, limit: no.limit, plan: q.plan || null };
  if (no.code === 'credits') usage.credits = { left: no.left || 0, packs: no.packs || 0, cost: no.cost || 0 };
  return json({ ok: false, code: no.code, error: no.error, usage }, no.status);
}

/* ---------- Supabase: who is asking, and count the use (atomic, in the database) ---------- */
async function takeQuota(env, token, task) {
  const r = await fetch((env.SUPABASE_URL || SB_URL) + '/rest/v1/rpc/pulp_ai_take', {
    method: 'POST',
    headers: { apikey: env.SUPABASE_KEY || SB_KEY, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_kind: task }),
  });
  let d = null; try { d = await r.json(); } catch (e) {}
  if (r.status === 401 || r.status === 403) return { auth: false };
  // before supabase/ai-limits.sql the counter only knows identify/translate/explain: count cards as explain
  if (!r.ok && task === 'card' && d && /unknown kind/.test(d.message || '')) return takeQuota(env, token, 'explain');
  if (!r.ok || !d) throw new Error('usage counter failed (' + r.status + ')' + (d && d.message ? ': ' + d.message : ''));
  const num = v => v == null ? null : +v || 0;
  return { auth: true, used: +d.used || 0, month: num(d.month), ever: num(d.ever), joined: d.joined || null, total: +d.total || 0, plan: d.plan || null };
}

/* ---------- Grand Comics Database (optional, preferred): confirm series + issue when GCD_USER + GCD_PASS (or GCD_TOKEN) are set ----------
   GCD data is CC BY-SA 4.0 (commercial use allowed with credit; changes to their data stay CC BY-SA).
   API v2: 2,000 requests a day per GCD account (shared by all Pulp Reader users), so answers are cached for a week. */
const GCD = 'https://www.comics.org/api/v2';
async function gcdGet(env, path) {
  const url = GCD + path, cache = typeof caches !== 'undefined' ? caches.default : null, key = new Request(url);
  if (cache) { const hit = await cache.match(key); if (hit) return hit.json(); }
  const r = await fetch(url, { headers: { Accept: 'application/json', Authorization: env.GCD_TOKEN ? 'Token ' + env.GCD_TOKEN : 'Basic ' + btoa(env.GCD_USER + ':' + env.GCD_PASS), 'User-Agent': 'PulpReader/1.0 (+https://pulpreader.com)' } });
  if (!r.ok) throw new Error('GCD ' + r.status);
  const d = await r.json();
  if (cache) await cache.put(key, new Response(JSON.stringify(d), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=604800' } }));
  return d;
}
const norm = s => String(s || '').toLowerCase().replace(/^the\s+/, '').replace(/[^a-z0-9]+/g, ' ').trim();
async function gcdCheck(env, r) {
  if (!(env.GCD_TOKEN || (env.GCD_USER && env.GCD_PASS)) || !r || !r.series || !r.issue) return null;
  try {
    const ser = await gcdGet(env, '/series/?name=' + encodeURIComponent(r.series) + (r.volume_year ? '&year_began=' + r.volume_year : '') + '&page_size=20');
    let list = (ser && ser.results) || [];
    const want = norm(r.series);
    list = list.filter(x => norm(x.name) === want).concat(list.filter(x => norm(x.name) !== want));
    for (const s of list.slice(0, 3)) {
      const iss = await gcdGet(env, '/issues/?series=' + s.id + '&number=' + encodeURIComponent(r.issue) + '&variant_of=false&page_size=5');
      const i = iss && iss.results && iss.results[0];
      if (i) return { found: true, id: i.id, series_id: s.id, series: s.name || null, year_began: s.year_began || null,
        date: i.key_date || i.publication_date || null, url: 'https://www.comics.org/issue/' + i.id + '/' };
    }
    return { found: false };
  } catch (e) { return { found: false, error: String(e && e.message || e).slice(0, 120) }; }
}

/* ---------- Metron (optional): confirm series + issue when METRON_USER / METRON_PASS are set ---------- */
async function metronCheck(env, r) {
  if (!env.METRON_USER || !env.METRON_PASS || !r || !r.series || !r.issue) return null;
  try {
    const u = 'https://metron.cloud/api/issue/?series_name=' + encodeURIComponent(r.series) + '&number=' + encodeURIComponent(r.issue);
    const res = await fetch(u, { headers: { Authorization: 'Basic ' + btoa(env.METRON_USER + ':' + env.METRON_PASS), Accept: 'application/json', 'User-Agent': 'PulpReader/1.0' } });
    if (!res.ok) return { found: false, status: res.status };
    const d = await res.json(), list = (d && d.results) || [];
    if (!list.length) return { found: false };
    let best = list[0];
    if (r.volume_year) best = list.find(x => x.series && +x.series.year_began === +r.volume_year) || best;
    return { found: true, id: best.id, name: best.issue || null, series: best.series && best.series.name || null, volume: best.series && best.series.volume || null,
      year_began: best.series && best.series.year_began || null, cover_date: best.cover_date || null, image: best.image || null, matches: list.length };
  } catch (e) { return { found: false, error: String(e && e.message || e).slice(0, 120) }; }
}

/* ---------- issue card ("Ficha del número"): story arc, other issues of the arc, characters, premise ----------
   Facts from the Grand Comics Database when it is set up, then Claude Sonnet with web search fills in the arc and
   checks the rest. Cards are the same for everybody, so each one is kept 30 days in Cloudflare's cache and a cached
   card costs nobody any quota. Has its own limit ("card"): it is the most expensive AI use. */
const CARD_MODEL = 'claude-sonnet-5-5';
const CARD_TTL = 30 * 86400;
const strs = v => Array.isArray(v) ? v.map(x => typeof x === 'string' ? x : x && (x.name || (x.character && x.character.name) || (x.creator && x.creator.name)) || '').filter(Boolean) : typeof v === 'string' ? v.split(/;\s*/).filter(Boolean) : [];
async function gcdFacts(env, b) {
  if (!(env.GCD_TOKEN || (env.GCD_USER && env.GCD_PASS))) return null;
  try {
    let id = +b.gcd || 0;
    if (!id) { const g = await gcdCheck(env, { series: b.series, issue: b.issue, volume_year: b.year }); if (g && g.found) id = g.id; }
    if (!id) return null;
    const d = await gcdGet(env, '/issues/' + id + '/');
    const st = (d.stories || []).filter(x => !x.type || /comic story/i.test(x.type.name || x.type)).slice(0, 4).map(x => ({
      title: x.title || null, feature: x.feature || null, script: strs(x.script).slice(0, 3), pencils: strs(x.pencils).slice(0, 3),
      characters: strs(x.characters).join('; ').slice(0, 900) || null, synopsis: clip(x.synopsis, 600) || null }));
    return { id, url: 'https://www.comics.org/issue/' + id + '/', date: d.key_date || d.publication_date || null, title: d.title || null, stories: st };
  } catch (e) { return null; }
}
const cardPrompt = (b, lang, facts) => `Make the info card for one comic book issue in a comic reader app.
Comic: ${clip(b.series, 120)} #${clip(b.issue, 20)}${b.year ? ' (volume started ' + (+b.year) + ')' : ''}${b.publisher ? ', ' + clip(b.publisher, 80) : ''}${b.title ? ', story "' + clip(b.title, 150) + '"' : ''}
${facts ? 'Grand Comics Database record (reliable): ' + JSON.stringify(facts).slice(0, 3500) : 'No database record.'}
Search the web (1 to 3 searches) to find the story arc this issue belongs to and the other issues of that arc. Prefer publisher pages, wikis and comic databases.
Reply with ONLY one JSON object, no other text:
{"story_title": string or null,
 "premise": "1 or 2 sentences that set up the issue WITHOUT spoilers (nothing past its first pages)",
 "arc": null or {"name": string, "part": number or null, "parts": number or null, "issues": [{"series": string, "issue": string, "volume_year": number or null}]},
 "characters": [{"name": string, "alias": string or null, "who": "one short line: who they are, no spoilers"}],
 "writer": string or null, "artist": string or null,
 "confidence": "high" | "medium" | "low"}
Rules: in arc.issues, write every issue of this same series with exactly the series name "${clip(b.series, 120)}" and volume_year = the year that volume started${b.year ? ' (' + (+b.year) + ')' : ''}; other series by their usual name and the year their volume started; arc only if a source names it; issues in reading order, this issue included, at most 12; at most 8 main characters, most important first; names as printed in the original; write premise and "who" in ${lang}; never invent: use null or leave things out when unsure.`;
function cardParse(text) {
  const a = text.indexOf('{'), z = text.lastIndexOf('}');
  if (a < 0 || z <= a) return null;
  let o; try { o = JSON.parse(text.slice(a, z + 1)); } catch (e) { return null; }
  const s = (v, n) => v == null || v === '' ? null : clip(v, n);
  const arc = o.arc && o.arc.name ? { name: s(o.arc.name, 120), part: +o.arc.part || null, parts: +o.arc.parts || null,
    issues: (Array.isArray(o.arc.issues) ? o.arc.issues : []).slice(0, 12).filter(x => x && x.series && x.issue != null).map(x => ({ series: s(x.series, 120), issue: s(x.issue, 20), volume_year: +x.volume_year || +x.year || null })) } : null;
  return { story_title: s(o.story_title, 200), premise: s(o.premise, 600), arc,
    characters: (Array.isArray(o.characters) ? o.characters : []).slice(0, 8).filter(x => x && x.name).map(x => ({ name: s(x.name, 80), alias: s(x.alias, 80), who: s(x.who, 200) })),
    writer: s(o.writer, 120), artist: s(o.artist, 120), confidence: ['high', 'medium', 'low'].indexOf(o.confidence) >= 0 ? o.confidence : 'low' };
}
async function cardTask(env, token, b) {
  const series = clip(b.series, 120).trim(), issue = clip(b.issue, 20).trim(), lang = LANGS[b.lang] ? b.lang : 'es';
  if (!series || !issue) return fail(400, 'bad_input', 'Missing series or issue.');
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const key = new Request('https://cache.pulpreader.com/card/v2/' + lang + '/' + encodeURIComponent(norm(series)) + '/' + (+b.year || '') + '/' + encodeURIComponent(issue.toLowerCase()));
  if (cache) { const hit = await cache.match(key); if (hit) { const result = await hit.json(); return json({ ok: true, task: 'card', result, cached: true }); } }

  let q;
  try { q = await takeQuota(env, token, 'card'); } catch (e) { return fail(502, 'usage_down', 'Could not check your daily limit. Try again in a moment.'); }
  if (!q.auth) return fail(401, 'signin', 'Your session ended. Sign in again.');
  if (q.total > intEnv(env.AI_GLOBAL_DAILY, GLOBAL_DAILY)) return fail(503, 'busy', 'The AI features are resting for today. Try again tomorrow.');
  // AI credits (translate, card) or the per-feature limits (_lib/credits.js, _lib/limits.js)
  const g = await gate(env, q, 'card', token);
  if (g.no) return refuse(g.no, q);

  const res = await (async () => {
  const facts = await gcdFacts(env, b);
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, baseURL: env.ANTHROPIC_BASE_URL || undefined, maxRetries: 1, timeout: 90000 });
  const tools = [{ type: 'web_search_20250305', name: 'web_search', max_uses: 3 }];
  const messages = [{ role: 'user', content: cardPrompt(b, LANGS[lang], facts) }];
  let msg, urls = [];
  try {
    for (let i = 0; i < 3; i++) {
      msg = await client.messages.create({ model: env.AI_MODEL_CARD || CARD_MODEL, max_tokens: 3000, output_config: { effort: 'low' }, tools, messages });
      for (const c of msg.content) if (c.type === 'web_search_tool_result' && Array.isArray(c.content)) for (const r of c.content) if (r && r.url && urls.length < 6 && urls.indexOf(r.url) < 0) urls.push(r.url);
      if (msg.stop_reason !== 'pause_turn') break;
      messages.push({ role: 'assistant', content: msg.content });
    }
  } catch (e) {
    const st = e && e.status;
    console.log('anthropic error card', st, e && e.message);
    if (st === 429 || st === 529) return fail(503, 'busy', 'The AI is busy right now. Try again in a minute.');
    return fail(502, 'ai_down', 'The AI did not answer. Try again in a moment.');
  }
  if (msg.stop_reason === 'refusal') return fail(422, 'refused', 'The AI declined this comic.');
  const card = cardParse(msg.content.filter(c => c.type === 'text').map(c => c.text).join(''));
  if (!card) return fail(502, 'bad_answer', 'The AI answer was cut off. Try again.');
  card.sources = urls.slice(0, 3);
  if (facts) card.gcd = facts.url;
  card.made = new Date().toISOString().slice(0, 10);
  console.log('ai card in', msg.usage && msg.usage.input_tokens, 'out', msg.usage && msg.usage.output_tokens);
  if (cache && card.confidence !== 'low') await cache.put(key, new Response(JSON.stringify(card), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=' + CARD_TTL } }));
  return json({ ok: true, task: 'card', result: card, usage: { used: q.used, plan: q.plan || null, credits: g.credits || undefined } });
  })();
  if (!res.ok) await giveBack(env, g.ticket); // the AI failed: the credits go back
  return res;
}

/* ---------- the endpoint ---------- */
export async function onRequestPost(ctx) {
  const { request } = ctx;
  const env = await withSettings(ctx.env); // AI limits and trial days may come from the admin panel
  if (!env.ANTHROPIC_API_KEY) return fail(503, 'not_configured', 'The AI server is not set up yet (missing ANTHROPIC_API_KEY).');
  const auth = request.headers.get('Authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) return fail(401, 'signin', 'Sign in to use the AI features.');
  const len = +request.headers.get('Content-Length') || 0;
  if (len > 6 * 1024 * 1024) return fail(413, 'too_big', 'The picture is too big.');
  let b; try { b = await request.json(); } catch (e) { return fail(400, 'bad_json', 'Bad request.'); }
  const task = b && b.task;
  if (task === 'card') return cardTask(env, token, b);
  if (task === 'translate2') return translate2Task(env, token, b);
  if (!TASKS[task]) return fail(400, 'bad_task', 'Unknown task.');
  const req = TASKS[task](b);
  if (!req) return fail(400, 'bad_input', task === 'identify' ? 'Missing the file name.' : 'Missing or unreadable picture.');

  const kind = QUOTA_OF[task] || task;
  let q;
  try { q = await takeQuota(env, token, kind); } catch (e) { return fail(502, 'usage_down', 'Could not check your daily limit. Try again in a moment.'); }
  if (!q.auth) return fail(401, 'signin', 'Your session ended. Sign in again.');
  if (q.total > intEnv(env.AI_GLOBAL_DAILY, GLOBAL_DAILY)) return fail(503, 'busy', 'The AI features are resting for today. Try again tomorrow.');
  // AI credits (translate, card) or the per-feature limits (_lib/credits.js, _lib/limits.js)
  const g = await gate(env, q, kind, token);
  if (g.no) return refuse(g.no, q);

  const res = await (async () => {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, baseURL: env.ANTHROPIC_BASE_URL || undefined, maxRetries: 1, timeout: 60000 });
  let msg;
  try {
    const model = task === 'translate' ? (env.AI_MODEL_TRANSLATE || TRANSLATE_MODEL) : task === 'panels' ? (env.AI_MODEL_PANELS || env.AI_MODEL || MODEL) : (env.AI_MODEL || MODEL);
    const p = {
      model,
      max_tokens: req.max_tokens,
      output_config: Object.assign({ effort: 'low' }, req.schema ? { format: { type: 'json_schema', schema: req.schema } } : {}),
      messages: req.messages,
    };
    if (req.system) p.system = req.system;
    // quick look-and-answer jobs: lowest effort; Haiku runs without thinking (Sonnet 5.5 does not accept thinking off)
    if (/^claude-haiku/.test(model)) p.thinking = { type: 'disabled' };
    msg = await client.messages.create(p);
  } catch (e) {
    const st = e && e.status;
    console.log('anthropic error', task, st, e && e.message);
    if (st === 429 || st === 529) return fail(503, 'busy', 'The AI is busy right now. Try again in a minute.');
    if (st === 400) return fail(422, 'rejected', 'The AI could not read this page.');
    return fail(502, 'ai_down', 'The AI did not answer. Try again in a moment.');
  }
  if (msg.stop_reason === 'refusal') return fail(422, 'refused', 'The AI declined this page.');
  const text = msg.content.filter(c => c.type === 'text').map(c => c.text).join('');
  let result = text;
  if (req.schema) {
    try { result = JSON.parse(text); }
    catch (e) { return fail(502, msg.stop_reason === 'max_tokens' ? 'too_long' : 'bad_answer', 'The AI answer was cut off. Try again.'); }
  }
  if (task === 'identify' && result && result.confidence !== 'low') {
    const g = await gcdCheck(env, result); if (g) result.gcd = g;
    if (!g || !g.found) { const m = await metronCheck(env, result); if (m) result.metron = m; }
  }
  console.log('ai', task, 'in', msg.usage && msg.usage.input_tokens, 'out', msg.usage && msg.usage.output_tokens);
  await costLog(env, task, usd(msg.model || (task === 'translate' ? (env.AI_MODEL_TRANSLATE || TRANSLATE_MODEL) : (env.AI_MODEL || MODEL)), msg.usage));
  // what this answer cost (the reader no longer shows it; kept in the answer for testing)
  if (task === 'translate' && result && typeof result === 'object') { const mdl = env.AI_MODEL_TRANSLATE || TRANSLATE_MODEL; result.cost = Math.round(usd(mdl, msg.usage) * 1e6) / 1e6; result.tokens = [msg.usage && msg.usage.input_tokens, msg.usage && msg.usage.output_tokens]; }
  return json({ ok: true, task, result, usage: { used: q.used, plan: q.plan || null, credits: g.credits || undefined } });
  })();
  if (!res.ok) await giveBack(env, g.ticket); // the AI failed: the credits go back
  return res;
}

// GET /api/ai (signed in): does this account have unlimited AI? The app shows it in Tu cuenta > Plan.
export async function onRequestGet(ctx) {
  const env = await withSettings(ctx.env);
  const auth = ctx.request.headers.get('Authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) return fail(401, 'signin', 'Sign in.');
  if (!isUnlimited(env, token)) return json({ ok: true, unlimited: false });
  // the email in the token only counts once Supabase confirms the token
  const r = await fetch((env.SUPABASE_URL || SB_URL) + '/auth/v1/user', { headers: { apikey: env.SUPABASE_KEY || SB_KEY, Authorization: 'Bearer ' + token } });
  const u = r.ok ? await r.json() : null;
  return json({ ok: true, unlimited: !!(u && String(u.email || '').toLowerCase() === emailOf(token)) });
}
export function onRequest() { return fail(405, 'method', 'Use POST.'); }
