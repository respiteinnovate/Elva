import { json, clearCookie, sameSiteRequest, fail } from './_lib.mjs';
export const config = { path: '/api/logout' };
export default async (req) => {
  if (req.method !== 'POST') return fail(405, 'Method not allowed');
  if (!sameSiteRequest(req)) return fail(403, 'Forbidden');
  return json({ ok: true }, 200, { 'Set-Cookie': clearCookie('elva_session') });
};
