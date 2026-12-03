/* POST (no sign-in needed) -> creates a Stripe Checkout session for the $29 lifetime plan. Stripe asks for the email on its own page.
   After paying, the person lands on /app/ and creates a password to claim what they bought. */
import { payLink, env, siteUrl, json, fail, sameSiteRequest, PRICE_CENTS, PLAN_NAME } from './_lib.mjs';
import { stripeApi } from './checkout.mjs';
export const config = { path: '/api/checkout/guest' };

export default async (req) => {
  if (req.method !== 'POST') return fail(405, 'Method not allowed');
  if (!sameSiteRequest(req)) return fail(403, 'Forbidden');
  const pl = payLink('lifetime'); if (pl) return json({ url: pl });
  if (!env('STRIPE_SECRET_KEY')) return fail(503, 'Payments are not configured.');
  const params = {
    mode: 'payment', 'metadata[product]': 'lifetime', 'metadata[guest]': '1',
    success_url: siteUrl(req) + '/app/?session_id={CHECKOUT_SESSION_ID}', cancel_url: siteUrl(req) + '/#pricing',
    'payment_intent_data[description]': PLAN_NAME
  };
  if (env('STRIPE_PRICE_ID')) { params['line_items[0][price]'] = env('STRIPE_PRICE_ID'); params['line_items[0][quantity]'] = '1'; }
  else {
    params['line_items[0][price_data][currency]'] = 'usd'; params['line_items[0][price_data][unit_amount]'] = String(PRICE_CENTS);
    params['line_items[0][price_data][product_data][name]'] = PLAN_NAME; params['line_items[0][quantity]'] = '1';
  }
  try { const s = await stripeApi('checkout/sessions', params); return json({ url: s.url }); }
  catch (e) { return fail(502, 'We could not start the payment. You have not been charged.'); }
};
