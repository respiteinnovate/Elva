import { env, siteUrl, rand, sign, cookie, fail } from './_lib.mjs';
export const config = { path: '/api/auth/google/start' };
export default async () => {
  const id = env('GOOGLE_CLIENT_ID');
  if (!id) return fail(503, 'Google sign-in is not configured.');
  const state = rand(24);
  const q = new URLSearchParams({ client_id: id, redirect_uri: siteUrl() + '/api/auth/google/callback', response_type: 'code', scope: 'openid email profile', state, prompt: 'select_account' });
  return new Response(null, { status: 302, headers: { Location: 'https://accounts.google.com/o/oauth2/v2/auth?' + q, 'Set-Cookie': cookie('elva_oauth', sign({ state, exp: Date.now() + 10 * 60000 }), 600), 'Cache-Control': 'no-store' } });
};
