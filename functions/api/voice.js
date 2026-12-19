// Pulp Reader read aloud ("Leer en voz alta"): POST /api/voice (app.pulpreader.com/api/voice).
// Reads one page aloud with three ElevenLabs voices: a narrator, a man and a woman.
//   Comics: Claude Haiku reads the page (balloons and captions in reading order) and says who speaks each one:
//           narrator (captions, recaps, titles), male or female. When the reader shows a balloon translation, the app
//           sends those translated lines and Haiku only picks the voice of each one.
//   Books:  the app sends the paragraphs of the page (from the PDF's text); the narrator reads them.
// The ElevenLabs key lives only here, as the Cloudflare secret ELEVENLABS_API_KEY (the Anthropic one is ANTHROPIC_API_KEY).
// Every call needs a signed-in Pulp Reader account (Supabase access token in Authorization: Bearer ...).
//
// Body (JSON):
//   { image?: page JPEG (comics), lines?: [{ speaker, text }] (comics, the translation on screen), texts?: [paragraphs] (books),
//     lang?: 'es' | 'en' | ..., audio?: true (default) }
//   audio: false = only the script (who says what), for the device's own voices: counts as one "explain" use.
//   audio: true  = script + ElevenLabs audio: counts as one "voice" use (supabase/voice.sql) and spends AI credits
//                  (4 a page, _lib/credits.js + supabase/credits.sql; before credits.sql: the limits in _lib/limits.js).
// Answer: { ok: true, result: { source, lines: [{ who, speaker, text, audio? (base64 mp3) }], chars, cost }, usage }
//         or { ok: false, code, error } (same codes as /api/ai: signin, plan, trial, limit, month, credits, busy, not_configured...).
//
// Settings (Cloudflare variables, all optional):
//   TTS_MODEL        ElevenLabs model, default eleven_v4_turbo (fast, expressive, US$0.04 per 1,000 characters on the API price list)
//   TTS_VOICES       JSON to change the voices: {"es":{"narrator":"id","male":"id","female":"id"},"en":{...}}
//   TTS_USD_PER_1K   what 1,000 characters cost you, for the admin panel's AI spend (default 0.04)
//   AI_MODEL_VOICE   the model that reads comic pages, default claude-haiku-5-5
import Anthropic from '../_lib/anthropic.mjs';
import { gate, giveBack } from '../_lib/credits.js';
import { withSettings } from '../_lib/settings.js';

const SB_URL = 'https://moryktiqumyfhhghcgws.supabase.co';
const SB_KEY = 'sb_publishable_olo4fOR9i7YuN5uoWXj7ww_EsJbLZ9t'; // public key, same one the app uses
const READ_MODEL = 'claude-haiku-5-5';
const TTS_MODEL = 'eleven_v4_turbo';
const GLOBAL_DAILY = 2000;
const MAX_IMAGE = 2.5 * 1024 * 1024;
const MAX_CHARS = 3000; // per page; a comic page is usually 200 to 800 characters, the app sends books in pieces
// voices picked from the ElevenLabs library (Joaquin can change them with TTS_VOICES). Spanish: Mexican voices.
const VOICES = {
  es: {
    narrator: 'hyNQoer8UTzqD00Z2eMq', // Alcar: grave, profunda, documental (Joaquin's pick 2026-12-19)
    male: 'tnBkvv65Q7ApopoTflpb',     // Juan: serio y claro (Joaquin's pick 2026-12-19)
    female: 'lP1VZ61RLnDtOoz41b3D',   // Jade: alegre, dinámica, con rango emocional
  },
  en: {
    narrator: 'JBFqnCBsd6RMkjVDRZzb', // George: warm storyteller (ElevenLabs default voice)
    male: 'zQNiwolOV2Hsl3n1S16k',     // Josh: expressive character actor
    female: 'ZF6FPAbjXT4488VcRRnw',   // Amelia: young, expressive
  },
};
// prices per million tokens (input, output) for the cost line in the admin panel
const PRICES = { 'claude-haiku-5-5': [0.10, 0.50], 'claude-sonnet-5-5': [2, 10] };

const json = (o, status) => new Response(JSON.stringify(o), { status: status || 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const fail = (status, code, error) => json({ ok: false, code, error }, status);
const clip = (s, n) => String(s == null ? '' : s).slice(0, n);
const intEnv = (v, d) => { const n = parseInt(v, 10); return n > 0 ? n : d; };

function imageOf(s) {
  if (typeof s !== 'string' || !s) return null;
  let media = 'image/jpeg', data = s;
  const m = s.match(/^data:(image\/(?:jpeg|png|webp));base64,/);
  if (m) { media = m[1]; data = s.slice(m[0].length); }
  if (data.length > MAX_IMAGE || !/^[A-Za-z0-9+/=\s]+$/.test(data.slice(0, 200))) return null;
  return { type: 'image', source: { type: 'base64', media_type: media, data } };
}
function usd(model, u) {
  const p = PRICES[model] || PRICES[Object.keys(PRICES).find(k => String(model).indexOf(k) === 0)] || [2, 10];
  return u ? ((u.input_tokens || 0) * p[0] + (u.output_tokens || 0) * p[1]) / 1e6 : 0;
}
async function costLog(env, task, dollars) {
  if (!env.SUPABASE_SECRET_KEY || !(dollars >= 0)) return;
  try {
    await fetch((env.SUPABASE_URL || SB_URL) + '/rest/v1/rpc/pulp_ai_cost_add', {
      method: 'POST', signal: AbortSignal.timeout(1500),
      headers: { apikey: env.SUPABASE_SECRET_KEY, Authorization: 'Bearer ' + env.SUPABASE_SECRET_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_task: task, p_usd: Math.round(dollars * 1e6) / 1e6 }),
    });
  } catch (e) { console.log('voice: cost log failed', e && e.message); }
}
// the same counter as /api/ai (supabase/voice.sql adds the "voice" kind)
async function takeQuota(env, token, kind) {
  const r = await fetch((env.SUPABASE_URL || SB_URL) + '/rest/v1/rpc/pulp_ai_take', {
    method: 'POST',
    headers: { apikey: env.SUPABASE_KEY || SB_KEY, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_kind: kind }),
  });
  let d = null; try { d = await r.json(); } catch (e) {}
  if (r.status === 401 || r.status === 403) return { auth: false };
  if (!r.ok && d && /unknown kind/.test(d.message || '')) return { auth: true, unknown: true };
  if (!r.ok || !d) throw new Error('usage counter failed (' + r.status + ')' + (d && d.message ? ': ' + d.message : ''));
  const num = v => v == null ? null : +v || 0;
  return { auth: true, used: +d.used || 0, month: num(d.month), ever: num(d.ever), joined: d.joined || null, total: +d.total || 0, plan: d.plan || null };
}

/* ---------- step 1: who says what ---------- */
const VOICE = { type: 'string', enum: ['narrator', 'male', 'female'] };
const READ_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['source', 'items'],
  properties: {
    source: { type: 'string' },
    items: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['speaker', 'voice', 'text'], properties: { speaker: { type: 'string' }, voice: VOICE, text: { type: 'string' } } } },
  },
};
const PICK_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['items'],
  properties: { items: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['i', 'voice'], properties: { i: { type: 'integer' }, voice: VOICE } } } },
};
const WHO = `Voices: narrator for captions, narration, recap text ("Previously..."), story titles and anything no character says out loud; male or female for the character who speaks or thinks it (judge from the art and the story: a man, boy or masculine creature is male, a woman or girl is female; robots, monsters and animals by how the story presents them; if you can't tell, male).`;
const READ_PROMPT = `This is a comic book page. A reader app will read it aloud with three voices: a narrator, a man and a woman.
List every speech balloon, thought balloon, caption box and floating caption that has words, in reading order: top row first, left to right inside each row, following the order the letterer intended. Skip sound effects drawn into the art, signs, logos, page numbers and the credits list (writer, artist, editor names).
For each one give: speaker (who says it, or Narrator); voice; text = the words, joining words split across lines, written in normal sentence case (not ALL CAPITALS) with the original punctuation, ready to be read aloud. ${WHO}
One item per balloon. source = the language of the lettering. If there are no words, return an empty list.`;
const pickPrompt = lines => `This is a comic book page. A reader app will read its balloons aloud with three voices: a narrator, a man and a woman. Here are the balloons in reading order, as the reader shows them (maybe translated):
${lines.map((l, i) => i + '. [' + (l.speaker || '?') + '] ' + l.text).join('\n')}
For each balloon number i give the voice that reads it. ${WHO}`;

async function script(env, b) {
  const img = imageOf(b.image);
  const given = (Array.isArray(b.lines) ? b.lines : []).slice(0, 60).map(l => ({ speaker: clip(l && l.speaker, 80), text: clip(l && l.text, 600).trim() })).filter(l => l.text);
  if (!img && !given.length) return { error: fail(400, 'bad_input', 'Missing or unreadable picture.') };
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, baseURL: env.ANTHROPIC_BASE_URL || undefined, maxRetries: 1, timeout: 45000 });
  const model = env.AI_MODEL_VOICE || READ_MODEL;
  const schema = given.length ? PICK_SCHEMA : READ_SCHEMA;
  const content = (img ? [img] : []).concat({ type: 'text', text: given.length ? pickPrompt(given) : READ_PROMPT });
  let m;
  try {
    m = await client.messages.create(Object.assign({ model, max_tokens: 4000, messages: [{ role: 'user', content }], output_config: { effort: 'low', format: { type: 'json_schema', schema } } },
      /^claude-haiku/.test(model) ? { thinking: { type: 'disabled' } } : {}));
  } catch (e) {
    const st = e && e.status;
    console.log('voice: anthropic error', st, e && e.message);
    if (st === 429 || st === 529) return { error: fail(503, 'busy', 'The AI is busy right now. Try again in a minute.') };
    if (st === 400) return { error: fail(422, 'rejected', 'The AI could not read this page.') };
    return { error: fail(502, 'ai_down', 'The AI did not answer. Try again in a moment.') };
  }
  if (m.stop_reason === 'refusal') return { error: fail(422, 'refused', 'The AI declined this page.') };
  let out; try { out = JSON.parse(m.content.filter(c => c.type === 'text').map(c => c.text).join('')); }
  catch (e) { return { error: fail(502, 'bad_answer', 'The AI answer was cut off. Try again.') }; }
  const cost = usd(m.model || model, m.usage);
  if (given.length) {
    const v = {}; (Array.isArray(out.items) ? out.items : []).forEach(x => { if (x && given[x.i]) v[x.i] = x.voice; });
    return { source: '', cost, lines: given.map((l, i) => ({ who: v[i] || (/^narra/i.test(l.speaker) ? 'narrator' : 'male'), speaker: l.speaker, text: l.text })) };
  }
  return { source: clip(out.source, 40), cost, lines: (Array.isArray(out.items) ? out.items : []).slice(0, 60).filter(x => x && x.text).map(x => ({ who: x.voice, speaker: clip(x.speaker, 80), text: clip(x.text, 600) })) };
}

/* ---------- step 2: the voices ---------- */
// what the voice should say: no *emphasis* marks, no ALL CAPITALS (some voices spell those out), tidy dashes and spaces
function speakable(t) {
  let s = String(t || '').replace(/\*/g, '').replace(/\s*--+\s*/g, ' — ').replace(/\s+/g, ' ').trim();
  const letters = s.replace(/[^A-Za-zÀ-ÿ]/g, ''), caps = s.replace(/[^A-ZÀ-ÖØ-Þ]/g, '');
  if (letters.length > 3 && caps.length / letters.length > 0.7) {
    s = s.toLowerCase().replace(/(^|[.!?¡¿…]\s*|—\s*)([a-zà-ÿ])/g, (a, p, c) => p + c.toUpperCase()).replace(/\bi\b/g, 'I');
  }
  return s;
}
function voiceSet(env, lang) {
  const base = /^es/i.test(lang || '') ? 'es' : 'en';
  let mine = null; try { mine = env.TTS_VOICES ? JSON.parse(env.TTS_VOICES) : null; } catch (e) { console.log('voice: TTS_VOICES is not valid JSON'); }
  return Object.assign({}, VOICES[base], mine && mine[base] || {});
}
function b64(buf) {
  const u = new Uint8Array(buf); let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}
async function speak(env, voiceId, text) {
  const r = await fetch('https://api.elevenlabs.io/v1/text-to-speech/' + encodeURIComponent(voiceId) + '?output_format=mp3_44100_64', {
    method: 'POST', signal: AbortSignal.timeout(40000),
    headers: { 'xi-api-key': env.ELEVENLABS_API_KEY, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({ text, model_id: env.TTS_MODEL || TTS_MODEL }),
  });
  if (!r.ok) {
    let why = ''; try { why = (await r.text()).slice(0, 300); } catch (e) {}
    const e = new Error('elevenlabs ' + r.status + ' ' + why); e.status = r.status; e.why = why; throw e;
  }
  return b64(await r.arrayBuffer());
}
// a few at a time (ElevenLabs plans allow 2 to 15 requests at once), in order
async function speakAll(env, lines, voices) {
  const out = new Array(lines.length); let next = 0;
  const one = async () => { while (next < lines.length) { const i = next++; out[i] = await speak(env, voices[lines[i].who] || voices.narrator, lines[i].say); } };
  await Promise.all([one(), one()]);
  return out;
}

/* ---------- the endpoint ---------- */
export async function onRequestPost(ctx) {
  const env = await withSettings(ctx.env);
  const auth = ctx.request.headers.get('Authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) return fail(401, 'signin', 'Sign in to use the AI features.');
  if ((+ctx.request.headers.get('Content-Length') || 0) > 6 * 1024 * 1024) return fail(413, 'too_big', 'The picture is too big.');
  let b; try { b = await ctx.request.json(); } catch (e) { return fail(400, 'bad_json', 'Bad request.'); }
  const audio = b.audio !== false, book = Array.isArray(b.texts);
  if (audio && !env.ELEVENLABS_API_KEY) return fail(503, 'not_configured', 'The Pulp voices are not switched on yet (missing ELEVENLABS_API_KEY).');
  if (!book && !env.ANTHROPIC_API_KEY) return fail(503, 'not_configured', 'The AI server is not set up yet (missing ANTHROPIC_API_KEY).');
  if (book && !audio) return fail(400, 'bad_input', 'Books use the device voice without the server.');

  const kind = audio ? 'voice' : 'explain';
  let q;
  try { q = await takeQuota(env, token, kind); } catch (e) { console.log('voice: counter', e.message); return fail(502, 'usage_down', 'Could not check your limit. Try again in a moment.'); }
  if (!q.auth) return fail(401, 'signin', 'Your session ended. Sign in again.');
  if (q.unknown) return fail(503, 'not_configured', 'Read aloud is not switched on yet (run supabase/voice.sql).');
  if (q.total > intEnv(env.AI_GLOBAL_DAILY, GLOBAL_DAILY)) return fail(503, 'busy', 'The AI features are resting for today. Try again tomorrow.');
  // a Pulp voice page spends AI credits (_lib/credits.js); the script alone keeps the explain limit
  const g = await gate(env, q, kind, token);
  if (g.no) {
    const usage = { used: g.no.limit, limit: g.no.limit, plan: q.plan || null };
    if (g.no.code === 'credits') usage.credits = { left: g.no.left || 0, packs: g.no.packs || 0, cost: g.no.cost || 0 };
    return json({ ok: false, code: g.no.code, error: g.no.error, usage }, g.no.status);
  }
  const res = await speakPage(env, b, q, g, audio, book);
  // the voices failed, or the page had nothing to read: the credits go back
  if (!res.ok || res.headers.get('X-Pulp-Empty') === '1') await giveBack(env, g.ticket);
  return res;
}
async function speakPage(env, b, q, g, audio, book) {
  let s;
  // books: the paragraphs go as one piece, so the narrator reads the page in one breath (fewer calls, better flow)
  if (book) s = { source: '', cost: 0, lines: [{ who: 'narrator', speaker: '', text: b.texts.slice(0, 40).map(t => clip(t, MAX_CHARS)).join('\n\n') }] };
  else { s = await script(env, b); if (s.error) return s.error; }
  // keep the page under MAX_CHARS
  let room = MAX_CHARS;
  const lines = [];
  for (const l of s.lines) { const say = speakable(l.text); if (!say || room <= 0) continue; const cut = say.slice(0, room); room -= cut.length; lines.push(Object.assign({}, l, { say: cut, text: l.text })); }
  const chars = lines.reduce((n, l) => n + l.say.length, 0);
  let sounds = null;
  if (audio && lines.length) {
    try { sounds = await speakAll(env, lines, voiceSet(env, b.lang || s.source)); }
    catch (e) {
      console.log('voice:', e.message);
      if (e.status === 401) return fail(503, 'not_configured', 'The Pulp voices are not set up right (ElevenLabs key).');
      if (e.status === 429) return fail(503, 'busy', 'The voices are busy right now. Try again in a minute.');
      if (/voice_not_found|voice.*not.*found/i.test(e.why || '')) return fail(503, 'not_configured', 'One of the Pulp voices is not in the ElevenLabs account yet.');
      if (/quota|credits|limit/i.test(e.why || '')) return fail(503, 'busy', 'The voices are resting for today. Try again later.');
      return fail(502, 'ai_down', 'The voices did not answer. Try again in a moment.');
    }
  }
  const cost = s.cost + (audio ? chars / 1000 * (parseFloat(env.TTS_USD_PER_1K) || 0.04) : 0);
  await costLog(env, audio ? 'voice' : 'voice-script', cost);
  console.log('voice', book ? 'book' : 'comic', 'lines', lines.length, 'chars', chars, 'usd', cost.toFixed(5));
  const out = json({
    ok: true, task: 'voice',
    result: { source: s.source, chars, cost: Math.round(cost * 1e6) / 1e6, lines: lines.map((l, i) => Object.assign({ who: l.who, speaker: l.speaker, text: l.say }, sounds ? { audio: sounds[i] } : {})) },
    usage: { used: q.used, plan: q.plan || null, credits: chars ? g.credits || undefined : undefined },
  });
  if (!chars) out.headers.set('X-Pulp-Empty', '1');
  return out;
}
export function onRequest() { return fail(405, 'method', 'Use POST.'); }
