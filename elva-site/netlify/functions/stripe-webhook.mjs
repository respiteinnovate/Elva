/* Stripe -> us. The signature is checked before anything is trusted. Set up in Stripe: event "checkout.session.completed" (and "checkout.session.async_payment_succeeded"). */
import crypto from 'node:crypto';
import { env, json, fail } from './_lib.mjs';
import { grantMembership } from './_member.mjs';
export const config = { path: '/api/stripe/webhook' };

export function verifySignature(raw, header, secret, toleranceSec = 300, now = Date.now()) {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=')).filter((p) => p.length === 2));
  const t = Number(parts.t), v1 = header.split(',').filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
  if (!t || !v1.length || Math.abs(now / 1000 - t) > toleranceSec) return false;
  const expected = crypto.createHmac('sha256', secret).update(t + '.' + raw).digest('hex');
  return v1.some((s) => s.length === expected.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected)));
}

export default async (req) => {
  if (req.method !== 'POST') return fail(405, 'Method not allowed');
  const raw = await req.text();
  if (!verifySignature(raw, req.headers.get('stripe-signature'), env('STRIPE_WEBHOOK_SECRET'))) return fail(400, 'Bad signature');
  let ev; try { ev = JSON.parse(raw); } catch (e) { return fail(400, 'Bad payload'); }
  if (ev.type === 'checkout.session.completed' || ev.type === 'checkout.session.async_payment_succeeded') await grantMembership(ev.data && ev.data.object);
  return json({ received: true });
};
