import { env, siteUrl, unsign, readCookie, clearCookie, upsertUser, sessionCookie, normEmail } from './_lib.mjs';
export const config = { path: '/api/auth/google/callback' };
const home = (extra = '') => new Response(null, { status: 302, headers: { Location: siteUrl() + '/app/' + extra, 'Cache-Control': 'no-store' } });
export default async (req) => {
  const url = new URL(req.url), code = url.searchParams.get('code'), state = url.searchParams.get('state');
  const saved = unsign(readCookie(req, 'elva_oauth'));
  if (!code || !state || !saved || saved.state !== state) return new Response('Sign-in could not be verified. Please go back and try again.', { status: 400 });
  const tok = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: env('GOOGLE_CLIENT_ID'), client_secret: env('GOOGLE_CLIENT_SECRET'), redirect_uri: siteUrl() + '/api/auth/google/callback', grant_type: 'authorization_code' })
  });
  if (!tok.ok) return new Response('Google sign-in failed. Please try again.', { status: 502 });
  const { id_token } = await tok.json();
  /* Google verifies the token's signature and expiry for us */
  const info = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(id_token || ''));
  if (!info.ok) return new Response('Google sign-in failed. Please try again.', { status: 502 });
  const c = await info.json(), email = normEmail(c.email);
  if (c.aud !== env('GOOGLE_CLIENT_ID') || !email || !(c.email_verified === true || c.email_verified === 'true')) return new Response('Your Google email could not be verified.', { status: 403 });
  await upsertUser(email, 'google');
  const res = home();
  res.headers.append('Set-Cookie', sessionCookie(email)); res.headers.append('Set-Cookie', clearCookie('elva_oauth'));
  return res;
};
