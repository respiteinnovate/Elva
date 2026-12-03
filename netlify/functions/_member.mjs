/* Membership is granted only from a verified Stripe Checkout Session for the $29 lifetime product.
   Supports both paid sessions and 100%-discount sessions (no_payment_required). Safe to call repeatedly. */
import { getUser, putUser, normEmail, store, key } from './_lib.mjs';
const LIFETIME_CENTS = 2900;

export async function grantMembership(session) {
  if (!session || session.mode !== 'payment') return null;
  if (session.metadata && session.metadata.product === 'coaching') return null;

  const isPaid = session.payment_status === 'paid';
  const isFullyDiscounted = session.payment_status === 'no_payment_required' && session.amount_total === 0;
  if (!isPaid && !isFullyDiscounted) return null;

  /* Identify the $29 lifetime product by its pre-discount subtotal. Payment Links do not
     carry our custom product metadata, so their subtotal is the product identifier. */
  const subtotal = session.amount_subtotal;
  const isLifetimeProduct = subtotal === LIFETIME_CENTS ||
    (subtotal == null && session.metadata && session.metadata.product === 'lifetime') ||
    (subtotal == null && isPaid && session.amount_total === LIFETIME_CENTS);
  if (!isLifetimeProduct) return null;

  const guest = !session.client_reference_id && !(session.metadata && session.metadata.email);
  const email = normEmail(
    session.client_reference_id ||
    (session.metadata && session.metadata.email) ||
    (guest && ((session.customer_details && session.customer_details.email) || session.customer_email))
  );
  if (!email) return null;

  const u = (await getUser(email)) || (guest
    ? { email, provider: 'stripe', pending: true, createdAt: Date.now() }
    : { email, provider: 'email', createdAt: Date.now() });

  /* This is the only operation that grants membership. Account creation and login never do. */
  if (!u.member) {
    u.member = true;
    u.memberSince = Date.now();
    u.stripeSessionId = session.id;
    u.amountPaid = session.amount_total;
  }
  await putUser(u);

  /* Store a receipt only after the verified lifetime purchase has granted membership. */
  if (session.id) {
    const st = await store('sessions');
    if (!(await st.get(key(session.id), { type: 'json' }))) {
      await st.setJSON(key(session.id), { email });
    }
  }
  return u;
}
