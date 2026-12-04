/* Marks a person as a lifetime member once Stripe says the payment was made. Safe to call more than once. */
import { getUser, putUser, normEmail, unrefId, store, key } from './_lib.mjs';
const LIFETIME_CENTS = 2900;
export async function grantMembership(session) {
  if (!session || session.mode !== 'payment') return null;
  const viaLink = !!session.payment_link;   /* paid on a Stripe Payment Link: there is no metadata, so the price before any promo code tells the products apart */
  const free = viaLink && session.payment_status === 'no_payment_required' && session.amount_total === 0;
  if (session.payment_status !== 'paid' && !free) return null;
  if (viaLink && session.amount_subtotal !== LIFETIME_CENTS) return null;   /* the $99 coaching session is not a Body Map membership */
  if (session.metadata && session.metadata.product === 'coaching') return null;
  const ref = unrefId(session.client_reference_id) || normEmail(session.metadata && session.metadata.email);   /* the account that started the payment */
  const guest = !ref;   /* paid without an account: the email comes from Stripe's page */
  const email = ref || normEmail((session.customer_details && session.customer_details.email) || session.customer_email);
  if (!email) return null;
  const u = (await getUser(email)) || (guest ? { email, provider: 'stripe', pending: true, createdAt: Date.now() } : { email, provider: 'email', createdAt: Date.now() });
  if (!u.member) { u.member = true; u.memberSince = Date.now(); u.stripeSessionId = session.id; u.amountPaid = session.amount_total; }
  await putUser(u);
  /* the receipt number Stripe sends the buyer back with proves the payment without asking Stripe again */
  if (session.id) { const st = await store('sessions'); if (!(await st.get(key(session.id), { type: 'json' }))) await st.setJSON(key(session.id), { email }); }
  return u;
}
