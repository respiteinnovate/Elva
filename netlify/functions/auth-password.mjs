/* POST { mode: 'signup' | 'signin', email, password } -> signs the person in with an email and password. No email service needed.
   Passwords are never stored: only a salted scrypt hash. Repeated wrong guesses lock the address for 15 minutes. */
import crypto from 'node:crypto';
import { store, key, getUser, putUser, json, fail, sameSiteRequest, normEmail, sessionCookie, publicUser } from './_lib.mjs';
export const config = { path: '/api/auth/password' };

const MIN = 8, MAX = 200, TRIES = 8, LOCK_MS = 15 * 60000;
const scrypt = (pw, salt) => new Promise((res, rej) => crypto.scrypt(pw, salt, 64, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? rej(e) : res(k))));
async function hashPw(pw) { const salt = crypto.randomBytes(16); return { salt: salt.toString('base64'), hash: (await scrypt(pw, salt)).toString('base64') }; }
async function checkPw(pw, rec) {
  const want = Buffer.from(rec.hash, 'base64'), got = await scrypt(pw, Buffer.from(rec.salt, 'base64'));
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}
const cookieRes = (u) => json({ user: publicUser(u) }, 200, { 'Set-Cookie': sessionCookie(u.email) });

async function handle(req) {
  if (req.method !== 'POST') return fail(405, 'Method not allowed');
  if (!sameSiteRequest(req)) return fail(403, 'Forbidden');
  let b; try { b = await req.json(); } catch (e) { return fail(400, 'Invalid request'); }
  const email = normEmail(b && b.email), pw = b && typeof b.password === 'string' ? b.password : '', mode = b && b.mode;
  if (!email) return fail(400, 'Please enter a valid email address.');
  if (mode !== 'signup' && mode !== 'signin') return fail(400, 'Invalid request');
  if (pw.length < MIN) return fail(400, 'Your password needs at least ' + MIN + ' characters.');
  if (pw.length > MAX) return fail(400, 'That password is too long.');
  const guard = await store('login-tokens'), gk = 'fail:' + key(email), now = Date.now();
  const g = (await guard.get(gk, { type: 'json' })) || { n: 0, until: 0 };
  if (g.until > now) return fail(429, 'Too many attempts. Please wait 15 minutes and try again.');
  const u = await getUser(email);

  if (mode === 'signup') {
    if (u && u.pw) return fail(409, 'An account with this email already exists. Please sign in instead.');
    if (u && u.pending) {   /* paid before making an account: only the browser that paid holds the session id */
      if (typeof b.claim !== 'string' || !u.stripeSessionId || b.claim !== u.stripeSessionId) return fail(409, 'This email has already paid. Please open the page you were sent to right after paying, to choose your password.');
      const rec = await hashPw(pw); delete u.pending; u.provider = 'password'; u.pw = rec;
      return cookieRes(await putUser(u));
    }
    if (u) return fail(409, 'This email is already used with another sign-in method. Please use that method to sign in.');
    const rec = await hashPw(pw);
    const nu = await putUser({ email, provider: 'password', member: false, createdAt: now, pw: rec });
    return cookieRes(nu);
  }
  const ok = u && u.pw ? await checkPw(pw, u.pw) : (await scrypt(pw, Buffer.alloc(16)), false);   /* same work either way, so timing does not reveal who has an account */
  if (!ok) {
    const n = g.n + 1; await guard.setJSON(gk, n >= TRIES ? { n: 0, until: now + LOCK_MS } : { n, until: 0 });
    return fail(401, 'That email and password do not match.');
  }
  if (g.n) await guard.delete(gk);
  return cookieRes(u);
}
export default async (req) => {
  try { return await handle(req); }
  catch (e) {
    console.error('auth-password failed:', e && e.stack || e);
    const m = String(e && e.message || '');
    if (/SESSION_SECRET/.test(m)) return fail(500, 'Setup problem: SESSION_SECRET is missing or too short in the Netlify settings (it needs 24 or more characters).');
    if (/blobs|MissingBlobs|token|siteID/i.test(m + (e && e.name || ''))) return fail(500, 'Setup problem: Netlify storage is not available for this site yet.');
    return fail(500, 'Something went wrong on our side. Please try again in a minute.');
  }
};
