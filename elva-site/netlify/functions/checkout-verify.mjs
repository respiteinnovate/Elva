/* GET ?session_id=... -> when the person lands back from Stripe, ask Stripe directly whether this session was paid (does not depend on the webhook being first). */
import { currentUser, json, fail } from './_lib.mjs';
import { stripeApi } from './checkout.mjs';
import { grantMembership } from './_member.mjs';
export const config = { path: '/api/checkout/verify' };
export default async (req) => {
  const u = await currentUser(req);
  if (!u) return fail(401, 'Please sign in first.');
  const id = new URL(req.url).searchParams.get('session_id') || '';
  if (!/^cs_[\w]+$/.test(id)) return fail(400, 'Invalid session.');
  try {
    const s = await stripeApi('checkout/sessions/' + id, null, 'GET');
    if ((s.client_reference_id || '').toLowerCase() !== u.email) return fail(403, 'This payment belongs to another account.');
    const m = await grantMembership(s);
    return json({ member: !!(m && m.member) });
  } catch (e) { return fail(502, 'We could not confirm the payment yet.'); }
};
