/* GET ?session_id=... -> when the person lands back from Stripe, ask Stripe directly whether this session was paid (does not depend on the webhook being first). */
import { currentUser, getUser, putUser, unrefId, store, key, json, fail } from './_lib.mjs';
import { stripeApi } from './checkout.mjs';
import { grantMembership } from './_member.mjs';
export const config = { path: '/api/checkout/verify' };
export default async (req) => {
  const u = await currentUser(req);
  const id = new URL(req.url).searchParams.get('session_id') || '';
  if (!/^cs_[\w]+$/.test(id)) return fail(400, 'Invalid session.');
  /* a payment we already heard about from Stripe's webhook: the receipt number is the proof */
  const st = await store('sessions'), rec = await st.get(key(id), { type: 'json' });
  if (rec) {
    if (u) {
      if (rec.usedBy && rec.usedBy !== u.email) return fail(403, 'This payment was already used for another account.');
      if (!u.member) { u.member = true; u.memberSince = Date.now(); u.stripeSessionId = id; await putUser(u); }
      if (!rec.usedBy) await st.setJSON(key(id), { ...rec, usedBy: u.email });
      return json({ member: true });
    }
    const pu = await getUser(rec.email);
    if (pu && pu.member && pu.pending && pu.stripeSessionId === id) return json({ member: true, claim: true, email: pu.email });
    return fail(401, 'Please sign in first.');
  }
  try {
    const s = await stripeApi('checkout/sessions/' + id, null, 'GET');
    const owner = unrefId(s.client_reference_id) || unrefId(s.metadata && s.metadata.email);
    const guest = !owner;
    if (!guest) {
      if (!u) return fail(401, 'Please sign in first.');
      if (owner !== u.email) return fail(403, 'This payment belongs to another account.');
    }
    const m = await grantMembership(s);
    /* a payment made without an account: tell the page which email to finish setting up (only while no password has been chosen) */
    if (guest && m && m.member && m.pending && m.stripeSessionId === id) return json({ member: true, claim: true, email: m.email });
    return json({ member: !!(m && m.member) });
  } catch (e) { return fail(502, 'We could not confirm the payment yet.'); }
};
