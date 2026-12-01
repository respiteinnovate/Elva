/* GET ?session_id=... -> when the person lands back from Stripe, ask Stripe directly whether this session was paid (does not depend on the webhook being first). */
import { currentUser, json, fail } from './_lib.mjs';
import { stripeApi } from './checkout.mjs';
import { grantMembership } from './_member.mjs';
export const config = { path: '/api/checkout/verify' };
export default async (req) => {
  const u = await currentUser(req);
  const id = new URL(req.url).searchParams.get('session_id') || '';
  if (!/^cs_[\w]+$/.test(id)) return fail(400, 'Invalid session.');
  try {
    const s = await stripeApi('checkout/sessions/' + id, null, 'GET');
    const guest = !s.client_reference_id && !(s.metadata && s.metadata.email);
    if (!guest) {
      if (!u) return fail(401, 'Please sign in first.');
      if ((s.client_reference_id || '').toLowerCase() !== u.email) return fail(403, 'This payment belongs to another account.');
    }
    const m = await grantMembership(s);
    /* a payment made without an account: tell the page which email to finish setting up (only while no password has been chosen) */
    if (guest && m && m.member && m.pending && m.stripeSessionId === id) return json({ member: true, claim: true, email: m.email });
    return json({ member: !!(m && m.member) });
  } catch (e) { return fail(502, 'We could not confirm the payment yet.'); }
};
