/* GET shows a "Continue" button (so email scanners that pre-open links cannot use the token up); POST signs the person in. */
import { siteUrl, store, sha, upsertUser, sessionCookie, esc, readCookie } from './_lib.mjs';
export const config = { path: '/api/auth/email/verify' };

const page = (inner, status = 200) => new Response(
  `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Elva</title>` +
  `<body style="font:16px/1.6 system-ui,sans-serif;background:#EAF2F0;color:#2C4457;margin:0;display:grid;place-items:center;min-height:100vh"><main style="background:#fff;border-radius:18px;padding:32px;max-width:380px;margin:16px;text-align:center">${inner}</main>`,
  { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
const bad = () => page('<h1 style="font-size:22px">This link has expired</h1><p>Sign-in links work once and last 15 minutes.</p><p><a href="/" style="color:#2F7B80">Back to Elva to request a new one</a></p>', 400);

export default async (req) => {
  const url = new URL(req.url);
  if (req.method === 'GET') {
    const t = url.searchParams.get('token') || '';
    if (!/^[\w-]{20,80}$/.test(t)) return bad();
    return page(`<h1 style="font-size:22px">Sign in to Elva</h1><form method="POST" action="/api/auth/email/verify"><input type="hidden" name="token" value="${esc(t)}"><button style="background:#2F7B80;color:#fff;border:0;border-radius:99px;padding:14px 28px;font:600 16px system-ui;cursor:pointer">Continue</button></form>`);
  }
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  let t = ''; try { t = String((await req.formData()).get('token') || ''); } catch (e) { return bad(); }
  const tokens = await store('login-tokens'), k = 't:' + sha(t);
  const rec = await tokens.get(k, { type: 'json' });
  if (!rec) return bad();
  await tokens.delete(k);                                                    /* single use */
  if (rec.exp < Date.now()) return bad();
  await upsertUser(rec.email, 'email');
  return new Response(null, { status: 303, headers: { Location: siteUrl() + '/app/', 'Set-Cookie': sessionCookie(rec.email), 'Cache-Control': 'no-store' } });
};
