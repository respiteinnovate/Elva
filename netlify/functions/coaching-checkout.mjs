/* POST -> creates a Stripe Checkout session for the one-off 60-minute coaching session and returns its hosted-page URL. No account needed; Stripe collects the buyer's email. */
import { payLink, env, siteUrl, json, fail, sameSiteRequest } from './_lib.mjs';
import { stripeApi } from './checkout.mjs';
export const config = { path: '/api/coaching/checkout' };
export const COACHING_CENTS = 9900;
export const COACHING_NAME = 'Elva Coaching Session (60 minutes)';

export default async (req) => {
  if (req.method !== 'POST') return fail(405, 'Method not allowed');
  if (!sameSiteRequest(req)) return fail(403, 'Forbidden');
  const pl = payLink('coaching'); if (pl) return json({ url: pl });
  if (!env('STRIPE_SECRET_KEY')) return fail(503, 'Payments are not configured.');
  const params = {
    mode: 'payment', 'metadata[product]': 'coaching',
    success_url: siteUrl(req) + '/coaching/thanks/', cancel_url: siteUrl(req) + '/?canceled=1#pricing',
    'payment_intent_data[description]': COACHING_NAME, 'payment_intent_data[metadata][product]': 'coaching',
    'line_items[0][price_data][currency]': 'usd', 'line_items[0][price_data][unit_amount]': String(COACHING_CENTS),
    'line_items[0][price_data][product_data][name]': COACHING_NAME, 'line_items[0][quantity]': '1'
  };
  try { const s = await stripeApi('checkout/sessions', params); return json({ url: s.url }); }
  catch (e) { return fail(502, 'We could not start the payment. You have not been charged.'); }
};
