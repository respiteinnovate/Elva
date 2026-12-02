/* Shared helpers: configuration, storage, signed session cookie, responses. */
import crypto from 'node:crypto';

const rawEnv = (k) => (globalThis.__ELVA_ENV && k in globalThis.__ELVA_ENV ? globalThis.__ELVA_ENV[k] : process.env[k]);
/* A value pasted into Netlify often carries a hidden space, line break or quotes; those make Stripe's key unusable, so they are removed. */
export const env = (k) => { const v = rawEnv(k); return typeof v === 'string' ? v.trim().replace(/^["']+|["']+$/g, '').replace(/^Bearer\s+/i, '').trim() : v; };
export const PRICE_CENTS = 2900;
export const PLAN_NAME = 'Elva Body Map: Lifetime Founding Member Access';
export const SESSION_DAYS = 30;

/* The site's own address: your own SITE_URL if you set one, otherwise the address Netlify gives every site (URL), otherwise the address the request came to. */
export function siteUrl(req) {
  let u = env('SITE_URL') || env('URL') || '';
  if (!u && req && req.url) { try { u = new URL(req.url).origin; } catch (e) { u = ''; } }
  return String(u).replace(/\/+$/, '');
}

/* ---- storage (Netlify Blobs; tests inject an in-memory store) ---- */
export async function store(name) {
  if (globalThis.__ELVA_STORE) return globalThis.__ELVA_STORE(name);
  const { getStore } = await import('@netlify/blobs');
  return getStore({ name, consistency: 'strong' });
}
export const key = (s) => encodeURIComponent(String(s));
export async function getUser(email) { return (await (await store('users')).get(key(email), { type: 'json' })) || null; }
export async function putUser(u) { await (await store('users')).setJSON(key(u.email), u); return u; }
export async function upsertUser(email, provider) {
  let u = await getUser(email);
  if (!u) u = { email, provider, member: false, createdAt: Date.now() };
  if (!u.provider) u.provider = provider;
  return putUser(u);
}

/* ---- responses ---- */
export function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers } });
}
export const fail = (status, error) => json({ error }, status);

/* ---- cookies: HMAC-signed, HttpOnly ---- */
const b64 = (b) => Buffer.from(b).toString('base64url');
function mac(data) {
  const secret = env('SESSION_SECRET');
  if (!secret || String(secret).length < 24) throw new Error('SESSION_SECRET must be set (24+ characters).');
  return crypto.createHmac('sha256', secret).update(data).digest('base64url');
}
export function sign(payload) { const body = b64(JSON.stringify(payload)); return body + '.' + mac(body); }
export function unsign(token) {
  if (!token || typeof token !== 'string' || token.indexOf('.') < 0) return null;
  const [body, sig] = token.split('.'); let expected;
  try { expected = mac(body); } catch (e) { return null; }
  const a = Buffer.from(sig || ''), c = Buffer.from(expected);
  if (a.length !== c.length || !crypto.timingSafeEqual(a, c)) return null;
  try { const p = JSON.parse(Buffer.from(body, 'base64url').toString()); return p && (!p.exp || p.exp > Date.now()) ? p : null; } catch (e) { return null; }
}
export function readCookie(req, name) {
  const h = req.headers.get('cookie') || '';
  for (const part of h.split(/;\s*/)) { const i = part.indexOf('='); if (i > 0 && part.slice(0, i) === name) return decodeURIComponent(part.slice(i + 1)); }
  return null;
}
export function cookie(name, value, maxAgeSec) {
  const base = String(env('SITE_URL') || env('URL') || ''); const secure = base.startsWith('http://') ? '' : '; Secure';
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secure}`;
}
export const clearCookie = (name) => cookie(name, '', 0);
export function sessionCookie(email) { return cookie('elva_session', sign({ email, exp: Date.now() + SESSION_DAYS * 86400000 }), SESSION_DAYS * 86400); }

/* the signed-in user (from the cookie), or null */
export async function currentUser(req) {
  const p = unsign(readCookie(req, 'elva_session'));
  return p && p.email ? getUser(p.email) : null;
}
export const publicUser = (u) => (u ? { email: u.email, provider: u.provider || 'email' } : null);

/* POSTs/PATCHes/DELETEs from the app carry a custom header, so a form on another site cannot forge them */
export function sameSiteRequest(req) { return req.headers.get('x-elva') === '1'; }

export function normEmail(v) {
  const e = String(v || '').trim().toLowerCase();
  return e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) ? e : null;
}
export const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
export const rand = (n = 32) => crypto.randomBytes(n).toString('base64url');
export const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* Turns a Stripe error into a plain reason the site owner can act on. It never includes a key. */
export function stripeFail(e, fail) {
  const m = String((e && e.message) || '');
  console.error('Stripe checkout error:', m.replace(/(sk|rk|pk)_(live|test)_[A-Za-z0-9*_]+/g, '[key]'));
  let why = 'Stripe did not accept the request.';
  if (/publishable/i.test(m)) why = 'The key saved in Netlify is the publishable key (starts with pk_). Use the secret key (starts with sk_live_).';
  else if (/invalid api key|no api key/i.test(m)) why = 'The Stripe secret key saved in Netlify is not valid. Paste it again from Stripe (Developers, API keys).';
  else if (/no such price|price/i.test(m) && /no such|inactive|not.*active|test mode|live mode/i.test(m)) why = 'The Stripe Price ID saved in Netlify is wrong or from the other mode (test vs live). Delete STRIPE_PRICE_ID in Netlify and the site will use $29 directly.';
  else if (/permission|restricted/i.test(m)) why = 'The Stripe key does not have permission to create Checkout Sessions.';
  else if (/account|activate|business/i.test(m)) why = 'Your Stripe account may still need to finish activation.';
  return fail(502, 'We could not start the payment. You have not been charged. Reason for the site owner: ' + why);
}
