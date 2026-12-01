/* Marks a person as a lifetime member once Stripe says the payment was made. Safe to call more than once. */
import { getUser, putUser, normEmail } from './_lib.mjs';
export async function grantMembership(session) {
  if (!session || session.payment_status !== 'paid' || session.mode !== 'payment') return null;
  if (session.metadata && session.metadata.product === 'coaching') return null;   /* a coaching session is not a Body Map membership */
  const guest = !session.client_reference_id && !(session.metadata && session.metadata.email);   /* paid without an account: the email comes from Stripe's page */
  const email = normEmail(session.client_reference_id || (session.metadata && session.metadata.email) || (guest && ((session.customer_details && session.customer_details.email) || session.customer_email)));
  if (!email) return null;
  const u = (await getUser(email)) || (guest ? { email, provider: 'stripe', pending: true, createdAt: Date.now() } : { email, provider: 'email', createdAt: Date.now() });
  if (!u.member) { u.member = true; u.memberSince = Date.now(); u.stripeSessionId = session.id; u.amountPaid = session.amount_total; }
  await putUser(u);
  return u;
}
