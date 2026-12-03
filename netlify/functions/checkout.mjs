/* POST -> creates a Stripe Checkout session for the $29 lifetime plan and returns its hosted-page URL. Card details are only ever typed on Stripe's page. */
import { payLink, env, siteUrl, currentUser, json, fail, sameSiteRequest, PRICE_CENTS, PLAN_NAME } from './_lib.mjs';
export const config = { path: '/api/checkout' };

export async function stripeApi(path, params, method = 'POST') {
  const r = await fetch('https://api.stripe.com/v1/' + path, {
    method, headers: { Authorization: 'Bearer ' + env('STRIPE_SECRET_KEY'), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: method === 'POST' ? new URLSearchParams(params) : undefined
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((data.error && data.error.message) || 'Stripe error ' + r.status);
  return data;
}

export default async (req) => {
  if (req.method !== 'POST') return fail(405, 'Method not allowed');
  if (!sameSiteRequest(req)) return fail(403, 'Forbidden');
  const u = await currentUser(req);
  if (!u) return fail(401, 'Please create an account or sign in first.');
  if (u.member) return fail(409, 'You already have lifetime access.');
  let body = {}; try { body = await req.clone().json(); } catch (e) { }
  const returnTo = body && body.return_to === 'landing' ? 'landing' : 'map';
  const pl = payLink('lifetime', u.email); if (pl) return json({ url: pl });
  if (!env('STRIPE_SECRET_KEY')) return fail(503, 'Payments are not configured.');
  const params = {
    mode: 'payment', customer_email: u.email, client_reference_id: u.email, 'metadata[email]': u.email,
    success_url: siteUrl(req) + '/app/?session_id={CHECKOUT_SESSION_ID}&return_to=' + returnTo,
    cancel_url: siteUrl(req) + '/app/?canceled=1&return_to=' + returnTo,
    'payment_intent_data[description]': PLAN_NAME, 'payment_intent_data[metadata][email]': u.email
  };
  if (env('STRIPE_PRICE_ID')) { params['line_items[0][price]'] = env('STRIPE_PRICE_ID'); params['line_items[0][quantity]'] = '1'; }
  else {
    params['line_items[0][price_data][currency]'] = 'usd'; params['line_items[0][price_data][unit_amount]'] = String(PRICE_CENTS);
    params['line_items[0][price_data][product_data][name]'] = PLAN_NAME; params['line_items[0][quantity]'] = '1';
  }
  try { const s = await stripeApi('checkout/sessions', params); return json({ url: s.url }); }
  catch (e) { return fail(502, 'We could not start the payment. You have not been charged.'); }
};
