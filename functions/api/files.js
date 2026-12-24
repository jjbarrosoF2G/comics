// Pulp Reader cloud library (Plus, Pro, Founder): each person's own comic files in a private Cloudflare R2 bucket.
// Nothing here is public: every call needs a signed-in Pulp Reader account (Supabase access token as
// Authorization: Bearer ...), and a person can only reach objects under their own key prefix u/<user id>/.
// Uploading needs a plan with cloud storage (Joaquin 2026-12-17): Plus 20 GB, Pro 100 GB, Founder 20 GB; Basic and free none.
// Reading and deleting what you already uploaded keeps working without it.
//
//   GET  /api/files                       -> { ok, pro, plan, used, quota, files: [{ id, bytes, name, title, at }] }
//                                            (pro = may upload; the name is older than Plus)
//   GET  /api/files?op=get&id=<id>        -> the file's bytes (streamed)
//   POST /api/files?op=start   { id, name, title, bytes } -> { ok, mode: "single" } or { ok, mode: "multi", upload, part }
//   PUT  /api/files?op=put&id=<id>        body = whole file (up to PART bytes)            -> { ok }
//   PUT  /api/files?op=part&id=<id>&upload=<u>&n=<1..>  body = one part (PART bytes, last may be smaller) -> { ok, etag }
//   POST /api/files?op=done    { id, upload, parts: [{ n, etag }] } -> { ok }
//   POST /api/files?op=del     { id }     -> { ok }
//   PUT  /api/files?op=cover&id=<id>      body = small cover JPEG (up to 400 KB)           -> { ok }
//   GET  /api/files?op=cover&id=<id>      -> the cover JPEG, so other devices can show the comic before downloading it
//
// Settings (Cloudflare > Workers & Pages > comics > Settings):
//   Binding  PULP_FILES          R2 bucket (e.g. "pulp-files"), Bindings > Add > R2 bucket
//   Secret   SUPABASE_SECRET_KEY already set for payments; writes the file list (table pulp_cloud_files)
//   Text     CLOUD_GB_PRO        optional, Pro storage in GB (default 100; the older CLOUD_GB also works)
//   Text     CLOUD_GB_PLUS       optional, Plus storage in GB (default 20)
//   Text     CLOUD_GB_FOUNDER    optional, Founder storage in GB (default 20)
// Run supabase/cloud.sql once in Supabase > SQL Editor.

import { cloudGbFor } from '../_lib/limits.js';
import { withSettings } from '../_lib/settings.js';

const SB_URL = 'https://moryktiqumyfhhghcgws.supabase.co';
const SB_KEY = 'sb_publishable_olo4fOR9i7YuN5uoWXj7ww_EsJbLZ9t'; // public key, same one the app uses
const PART = 16 * 1024 * 1024; // the app sends files in 16 MB parts (Pages Functions take up to 100 MB per request)

const json = (o, status) => new Response(JSON.stringify(o), { status: status || 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const fail = (status, code, error) => json({ ok: false, code, error }, status);
const sb = env => (env.SUPABASE_URL || SB_URL);

async function hex(s) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}
// who is calling: Supabase checks the token inside pulp_cloud_me() and answers user id, plan and storage used
// readOnly = only getting a file or cover: the plan doesn't matter, so it isn't asked for
async function me(request, env, readOnly) {
  const auth = request.headers.get('Authorization') || '';
  if (!/^Bearer\s+\S+/.test(auth)) return null;
  const rpc = fn => fetch(sb(env) + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { apikey: SB_KEY, Authorization: auth, 'Content-Type': 'application/json' }, body: '{}' });
  // the plan comes from pulp_plan() (supabase/founders.sql), so no new SQL is needed for Plus and Founder storage
  const [r, pr] = await Promise.all([rpc('pulp_cloud_me'), readOnly ? null : rpc('pulp_plan').catch(() => null)]);
  if (!r.ok) return null;
  const d = await r.json().catch(() => null);
  if (!d || !d.user_id) return null;
  const p = pr && pr.ok ? await pr.json().catch(() => null) : null;
  d.plan = (p && p.plan) || (d.pro ? 'pro' : 'free');
  return d;
}
// writes to the file list use the secret key (people can read their own rows, never write them)
async function admin(env, path, method, body) {
  const r = await fetch(sb(env) + '/rest/v1/' + path, { method, headers: { apikey: env.SUPABASE_SECRET_KEY, Authorization: 'Bearer ' + env.SUPABASE_SECRET_KEY, 'Content-Type': 'application/json', Prefer: 'return=minimal,resolution=merge-duplicates' }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error('file list ' + r.status + ' ' + (await r.text()).slice(0, 200));
}
// bytes this comic already takes: sending it again (pages deleted in the app) replaces it, so it must not count twice
async function held(env, u, id) {
  const r = await fetch(sb(env) + '/rest/v1/pulp_cloud_files?select=bytes&user_id=eq.' + u.user_id + '&id=eq.' + encodeURIComponent(id), { headers: { apikey: env.SUPABASE_SECRET_KEY, Authorization: 'Bearer ' + env.SUPABASE_SECRET_KEY } }).catch(() => null);
  const d = r && r.ok ? await r.json().catch(() => null) : null;
  return (Array.isArray(d) && d[0] && +d[0].bytes) || 0;
}
const validId = id => typeof id === 'string' && id.length > 0 && id.length <= 400;
const keyOf = async (u, id) => 'u/' + u.user_id + '/' + await hex(id);

export async function onRequest({ request, env: cfEnv }) {
  const env = await withSettings(cfEnv); // cloud sizes may come from the admin panel
  const url = new URL(request.url), op = url.searchParams.get('op') || '';
  if (!env.PULP_FILES) return fail(503, 'not_set_up', 'The cloud library is not set up yet.');
  let u;
  try { u = await me(request, env, request.method === 'GET' && (op === 'cover' || op === 'get')); } catch (e) { return fail(502, 'auth_unreachable', 'Could not check your account. Try again.'); }
  if (!u) return fail(401, 'signed_out', 'Sign in to use your cloud library.');
  const quota = cloudGbFor(env, u.plan) * 1e9;
  u.pro = quota > 0; // may upload
  const B = env.PULP_FILES, m = request.method;
  try {
    if (m === 'GET' && !op) {
      const r = await fetch(sb(env) + '/rest/v1/pulp_cloud_files?select=id,bytes,name,title,created_at&order=created_at', { headers: { apikey: SB_KEY, Authorization: request.headers.get('Authorization') } });
      const rows = r.ok ? await r.json() : [];
      return json({ ok: true, pro: !!u.pro, plan: u.plan, used: +u.used || 0, quota, part: PART, files: rows.map(x => ({ id: x.id, bytes: +x.bytes, name: x.name, title: x.title, at: x.created_at })) });
    }
    const id = url.searchParams.get('id');
    if (m === 'GET' && op === 'get') {
      if (!validId(id)) return fail(400, 'bad_id', 'Which comic?');
      const obj = await B.get(await keyOf(u, id));
      if (!obj) return fail(404, 'not_found', 'That comic is not in your cloud library.');
      return new Response(obj.body, { headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(obj.size), 'Cache-Control': 'private, no-store' } });
    }
    if (op === 'cover') {
      if (!validId(id)) return fail(400, 'bad_id', 'Which comic?');
      const ck = await keyOf(u, id) + '.c';
      if (m === 'GET') {
        const obj = await B.get(ck);
        if (!obj) return fail(404, 'not_found', 'No cover.');
        return new Response(obj.body, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=86400' } });
      }
      if (m === 'PUT') {
        if (!u.pro) return fail(403, 'not_pro', 'The cloud library comes with Plus and Pro.');
        const len = +request.headers.get('Content-Length');
        if (!(len > 0) || len > 400 * 1024) return fail(413, 'too_big', 'Cover too big.');
        await B.put(ck, await request.arrayBuffer(), { httpMetadata: { contentType: 'image/jpeg' } });
        return json({ ok: true });
      }
    }
    if (m === 'POST' && op === 'start') {
      if (!u.pro) return fail(403, 'not_pro', 'The cloud library comes with Plus and Pro.');
      const b = await request.json().catch(() => ({}));
      const bytes = +b.bytes;
      if (!validId(b.id) || !(bytes > 0)) return fail(400, 'bad_request', 'Missing comic id or size.');
      if ((+u.used || 0) - await held(env, u, b.id) + bytes > quota) return fail(413, 'full', 'Your cloud library is full.');
      if (bytes <= PART) return json({ ok: true, mode: 'single', part: PART });
      const mp = await B.createMultipartUpload(await keyOf(u, b.id));
      return json({ ok: true, mode: 'multi', upload: mp.uploadId, part: PART });
    }
    if (m === 'PUT' && (op === 'put' || op === 'part')) {
      if (!u.pro) return fail(403, 'not_pro', 'The cloud library comes with Plus and Pro.');
      if (!validId(id)) return fail(400, 'bad_id', 'Which comic?');
      const len = +request.headers.get('Content-Length');
      if (!(len > 0) || len > PART) return fail(413, 'too_big', 'Send the file in parts of up to 16 MB.');
      const data = await request.arrayBuffer();
      const key = await keyOf(u, id);
      if (op === 'put') {
        if ((+u.used || 0) - await held(env, u, id) + data.byteLength > quota) return fail(413, 'full', 'Your cloud library is full.');
        await B.put(key, data);
        await admin(env, 'pulp_cloud_files', 'POST', { user_id: u.user_id, id, k: key, bytes: data.byteLength, name: (url.searchParams.get('name') || '').slice(0, 300), title: (url.searchParams.get('title') || '').slice(0, 300) });
        return json({ ok: true });
      }
      const n = parseInt(url.searchParams.get('n'), 10), upload = url.searchParams.get('upload');
      if (!(n >= 1 && n <= 10000) || !upload) return fail(400, 'bad_part', 'Which part?');
      const part = await B.resumeMultipartUpload(key, upload).uploadPart(n, data);
      return json({ ok: true, etag: part.etag });
    }
    if (m === 'POST' && op === 'done') {
      if (!u.pro) return fail(403, 'not_pro', 'The cloud library comes with Plus and Pro.');
      const b = await request.json().catch(() => ({}));
      if (!validId(b.id) || !b.upload || !Array.isArray(b.parts) || !b.parts.length) return fail(400, 'bad_request', 'Missing parts.');
      const key = await keyOf(u, b.id);
      const had = await held(env, u, b.id);
      const obj = await B.resumeMultipartUpload(key, b.upload).complete(b.parts.map(p => ({ partNumber: +p.n, etag: String(p.etag) })));
      if ((+u.used || 0) - had + obj.size > quota) { await B.delete(key); return fail(413, 'full', 'Your cloud library is full.'); }
      await admin(env, 'pulp_cloud_files', 'POST', { user_id: u.user_id, id: b.id, k: key, bytes: obj.size, name: String(b.name || '').slice(0, 300), title: String(b.title || '').slice(0, 300) });
      return json({ ok: true });
    }
    if (m === 'POST' && op === 'del') {
      const b = await request.json().catch(() => ({}));
      if (!validId(b.id)) return fail(400, 'bad_id', 'Which comic?');
      const key = await keyOf(u, b.id);
      await B.delete([key, key + '.c']);
      await admin(env, 'pulp_cloud_files?user_id=eq.' + u.user_id + '&id=eq.' + encodeURIComponent(b.id), 'DELETE');
      return json({ ok: true });
    }
    return fail(405, 'bad_op', 'Unknown request.');
  } catch (e) {
    return fail(500, 'error', 'Something went wrong in the cloud library: ' + String(e && e.message || e).slice(0, 200));
  }
}
