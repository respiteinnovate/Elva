/* POST { email } -> emails a one-time sign-in link (valid 15 minutes). Always answers the same, so it never reveals who has an account. */
import { env, siteUrl, store, key, json, fail, sameSiteRequest, normEmail, rand, sha, esc } from './_lib.mjs';
export const config = { path: '/api/auth/email/start' };

export async function sendMail(to, link) {
  const apiKey = env('RESEND_API_KEY'), from = env('MAIL_FROM');
  if (!apiKey || !from) throw new Error('Email sending is not configured (RESEND_API_KEY, MAIL_FROM).');
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from, to: [to], subject: 'Your Elva sign-in link',
      text: `Use this link to sign in to Elva. It works once and expires in 15 minutes.\n\n${link}\n\nIf you did not ask for this, you can ignore this email.`,
      html: `<p>Use this link to sign in to Elva. It works once and expires in 15 minutes.</p><p><a href="${esc(link)}">Sign in to Elva</a></p><p>If you did not ask for this, you can ignore this email.</p>`
    })
  });
  if (!r.ok) throw new Error('Email provider refused the message (' + r.status + ').');
}

export default async (req) => {
  if (req.method !== 'POST') return fail(405, 'Method not allowed');
  if (!sameSiteRequest(req)) return fail(403, 'Forbidden');
  let body; try { body = await req.json(); } catch (e) { return fail(400, 'Invalid request'); }
  const email = normEmail(body && body.email);
  if (!email) return fail(400, 'Please enter a valid email address.');
  const tokens = await store('login-tokens'), now = Date.now();
  const last = await tokens.get('last:' + key(email), { type: 'json' });
  if (last && now - last.at < 60000) return json({ ok: true });            /* one email a minute per address */
  const raw = rand(32);
  await tokens.setJSON('t:' + sha(raw), { email, exp: now + 15 * 60000 });
  await tokens.setJSON('last:' + key(email), { at: now });
  try { await sendMail(email, `${siteUrl()}/api/auth/email/verify?token=${raw}`); }
  catch (e) { return fail(502, 'We could not send the email. Please try again in a moment.'); }
  return json({ ok: true });
};
