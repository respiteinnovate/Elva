import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { memStore, setEnv, fakeFetch, req, cookieFrom, stripeSig, SITE } from './helpers.mjs';
import { putUser, getUser, sign } from '../netlify/functions/_lib.mjs';
import me from '../netlify/functions/me.mjs';
import logout from '../netlify/functions/logout.mjs';
import emailStart from '../netlify/functions/auth-email-start.mjs';
import emailVerify from '../netlify/functions/auth-email-verify.mjs';
import gStart from '../netlify/functions/auth-google-start.mjs';
import gCb from '../netlify/functions/auth-google-callback.mjs';
import pwAuth from '../netlify/functions/auth-password.mjs';
import coaching from '../netlify/functions/coaching-checkout.mjs';
import checkout from '../netlify/functions/checkout.mjs';
import guest from '../netlify/functions/checkout-guest.mjs';
import verify from '../netlify/functions/checkout-verify.mjs';
import webhook from '../netlify/functions/stripe-webhook.mjs';
import maps from '../netlify/functions/maps.mjs';

let sent;
beforeEach(() => { memStore(); setEnv(); sent = []; fakeFetch({ 'POST api.resend.com/emails': async (init) => { sent.push(JSON.parse(init.body)); return { body: { id: 'e1' } }; } }); });

async function signedIn(email = 'lisa@example.com', member = false) {
  await putUser({ email, provider: 'email', member, createdAt: Date.now() });
  const r = await emailStart(req('/api/auth/email/start', { method: 'POST', body: { email } }));
  assert.equal(r.status, 200);
  const link = sent.at(-1).text.match(/https:\/\/\S+/)[0], token = new URL(link).searchParams.get('token');
  const v = await emailVerify(req('/api/auth/email/verify', { method: 'POST', app: false, raw: 'token=' + token, headers: { 'content-type': 'application/x-www-form-urlencoded' } }));
  return cookieFrom(v);
}
const MAP = (id = 'm1', name = 'Map 1') => ({ id, name, areas: 2, lines: 1, data: { order: ['a', 'b'], sel: { a: { type: 'Pain' }, b: { type: '' } }, intake: { q1: 'neck', q2: '', q3: '' } } });

test('email link: sent once, signs in, single use', async () => {
  const r = await emailStart(req('/api/auth/email/start', { method: 'POST', body: { email: 'Lisa@Example.com ' } }));
  assert.equal(r.status, 200); assert.equal(sent.length, 1); assert.deepEqual(sent[0].to, ['lisa@example.com']);
  const link = sent[0].text.match(/https:\/\/\S+/)[0]; assert.ok(link.startsWith(SITE + '/api/auth/email/verify?token='));
  const token = new URL(link).searchParams.get('token');
  const g = await emailVerify(req('/api/auth/email/verify?token=' + token, { app: false }));        /* a scanner opening the link */
  assert.equal(g.status, 200); assert.match(await g.text(), /Continue/);
  const form = () => req('/api/auth/email/verify', { method: 'POST', app: false, raw: 'token=' + token, headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  const p = await emailVerify(form()); assert.equal(p.status, 303); assert.ok(cookieFrom(p)); assert.match(p.headers.getSetCookie()[0], /HttpOnly/);
  assert.equal((await emailVerify(form())).status, 400);                                             /* reused */
  const c = cookieFrom(p), who = await (await me(req('/api/me', { cookie: c }))).json();
  assert.equal(who.user.email, 'lisa@example.com'); assert.equal(who.member, false);
});
test('email link: bad address, cooldown, no CSRF, expired, forged', async () => {
  assert.equal((await emailStart(req('/api/auth/email/start', { method: 'POST', body: { email: 'nope' } }))).status, 400);
  assert.equal((await emailStart(req('/api/auth/email/start', { method: 'POST', body: { email: 'a@b.co' }, app: false }))).status, 403);
  await emailStart(req('/api/auth/email/start', { method: 'POST', body: { email: 'a@b.co' } })); await emailStart(req('/api/auth/email/start', { method: 'POST', body: { email: 'a@b.co' } }));
  assert.equal(sent.length, 1, 'one email a minute');
  const token = new URL(sent[0].text.match(/https:\/\/\S+/)[0]).searchParams.get('token');
  const realNow = Date.now; Date.now = () => realNow() + 16 * 60000;
  try { assert.equal((await emailVerify(req('/api/auth/email/verify', { method: 'POST', app: false, raw: 'token=' + token, headers: { 'content-type': 'application/x-www-form-urlencoded' } }))).status, 400); } finally { Date.now = realNow; }
  const forged = sign({ email: 'x@y.co', exp: Date.now() + 1e9 }).replace(/.$/, (c) => (c === 'A' ? 'B' : 'A'));
  assert.equal((await (await me(req('/api/me', { cookie: 'elva_session=' + forged }))).json()).user, null);
});
test('mail provider failure is reported, not swallowed', async () => {
  fakeFetch({ 'POST api.resend.com/emails': async () => ({ status: 500, body: {} }) });
  assert.equal((await emailStart(req('/api/auth/email/start', { method: 'POST', body: { email: 'a@b.co' } }))).status, 502);
});
test('logout clears the cookie and needs the app header', async () => {
  assert.equal((await logout(req('/api/logout', { method: 'POST', app: false }))).status, 403);
  const r = await logout(req('/api/logout', { method: 'POST' })); assert.match(r.headers.get('set-cookie'), /Max-Age=0/);
});

test('google: start, bad state rejected, good sign-in, unverified email rejected', async () => {
  const s = await gStart(); assert.equal(s.status, 302);
  const loc = new URL(s.headers.get('location')); assert.equal(loc.host, 'accounts.google.com'); assert.equal(loc.searchParams.get('client_id'), 'gid.apps.googleusercontent.com');
  assert.equal(loc.searchParams.get('redirect_uri'), SITE + '/api/auth/google/callback');
  const state = loc.searchParams.get('state'), oauth = cookieFrom(s, 'elva_oauth');
  assert.equal((await gCb(req('/api/auth/google/callback?code=c&state=WRONG', { cookie: oauth, app: false }))).status, 400);
  assert.equal((await gCb(req('/api/auth/google/callback?code=c&state=' + state, { app: false }))).status, 400, 'no state cookie');
  const info = { email: 'g@example.com', email_verified: 'true', aud: 'gid.apps.googleusercontent.com' };
  fakeFetch({ 'POST oauth2.googleapis.com/token': async () => ({ body: { id_token: 'idt' } }), 'GET oauth2.googleapis.com/tokeninfo': async () => ({ body: info }) });
  const ok = await gCb(req('/api/auth/google/callback?code=c&state=' + state, { cookie: oauth, app: false }));
  assert.equal(ok.status, 302); const c = cookieFrom(ok); assert.ok(c);
  assert.equal((await (await me(req('/api/me', { cookie: c }))).json()).user.provider, 'google');
  info.email_verified = 'false'; assert.equal((await gCb(req('/api/auth/google/callback?code=c&state=' + state, { cookie: oauth, app: false }))).status, 403);
  info.email_verified = 'true'; info.aud = 'someone-else'; assert.equal((await gCb(req('/api/auth/google/callback?code=c&state=' + state, { cookie: oauth, app: false }))).status, 403);
});

test('checkout: needs sign-in, creates a $29 payment session, refuses members', async () => {
  assert.equal((await checkout(req('/api/checkout', { method: 'POST' }))).status, 401);
  const c = await signedIn();
  let body; fakeFetch({ 'POST api.stripe.com/v1/checkout/sessions': async (init) => { body = new URLSearchParams(init.body); return { body: { id: 'cs_test_1', url: 'https://checkout.stripe.com/c/pay/cs_test_1' } }; } });
  const r = await checkout(req('/api/checkout', { method: 'POST', cookie: c })); assert.equal(r.status, 200);
  assert.equal((await r.json()).url, 'https://checkout.stripe.com/c/pay/cs_test_1');
  assert.equal(body.get('mode'), 'payment'); assert.equal(body.get('line_items[0][price_data][unit_amount]'), '2900'); assert.equal(body.get('line_items[0][price_data][currency]'), 'usd');
  assert.equal(body.get('client_reference_id'), 'lisa@example.com'); assert.equal(body.get('success_url'), SITE + '/app/?session_id={CHECKOUT_SESSION_ID}');
  const m = await (async () => { const st = globalThis.fetch; fakeFetch({ 'POST api.resend.com/emails': async (i) => { sent.push(JSON.parse(i.body)); return { body: {} }; } }); const c2 = await signedIn('paid@example.com', true); globalThis.fetch = st; return c2; })(); assert.equal((await checkout(req('/api/checkout', { method: 'POST', cookie: m }))).status, 409);
});
test('webhook: bad signature refused, paid session grants lifetime access once', async () => {
  await putUser({ email: 'lisa@example.com', provider: 'email', member: false });
  const ev = JSON.stringify({ type: 'checkout.session.completed', data: { object: { id: 'cs_1', mode: 'payment', payment_status: 'paid', amount_total: 2900, client_reference_id: 'lisa@example.com' } } });
  assert.equal((await webhook(req('/api/stripe/webhook', { method: 'POST', app: false, raw: ev, headers: { 'stripe-signature': 't=1,v1=bad' } }))).status, 400);
  assert.equal((await webhook(req('/api/stripe/webhook', { method: 'POST', app: false, raw: ev }))).status, 400);
  assert.equal((await webhook(req('/api/stripe/webhook', { method: 'POST', app: false, raw: ev, headers: { 'stripe-signature': stripeSig(ev, 'wrong') } }))).status, 400);
  assert.equal((await webhook(req('/api/stripe/webhook', { method: 'POST', app: false, raw: ev, headers: { 'stripe-signature': stripeSig(ev, 'whsec_test', 1000) } }))).status, 400, 'old timestamp');
  assert.equal((await getUser('lisa@example.com')).member, false);
  assert.equal((await webhook(req('/api/stripe/webhook', { method: 'POST', app: false, raw: ev, headers: { 'stripe-signature': stripeSig(ev) } }))).status, 200);
  const u1 = await getUser('lisa@example.com'); assert.equal(u1.member, true); assert.equal(u1.amountPaid, 2900);
  await webhook(req('/api/stripe/webhook', { method: 'POST', app: false, raw: ev, headers: { 'stripe-signature': stripeSig(ev) } }));
  assert.equal((await getUser('lisa@example.com')).memberSince, u1.memberSince, 'idempotent');
});
test('webhook: unpaid sessions grant nothing', async () => {
  await putUser({ email: 'lisa@example.com', provider: 'email', member: false });
  const ev = JSON.stringify({ type: 'checkout.session.completed', data: { object: { id: 'cs_1', mode: 'payment', payment_status: 'unpaid', client_reference_id: 'lisa@example.com' } } });
  await webhook(req('/api/stripe/webhook', { method: 'POST', app: false, raw: ev, headers: { 'stripe-signature': stripeSig(ev) } }));
  assert.equal((await getUser('lisa@example.com')).member, false);
});
test('checkout/verify: confirms a paid session for the right account only', async () => {
  const c = await signedIn();
  const sess = (o) => fakeFetch({ 'GET api.stripe.com/v1/checkout/sessions/cs_test_9': async () => ({ body: { id: 'cs_test_9', mode: 'payment', payment_status: 'paid', amount_total: 2900, ...o } }) });
  sess({ client_reference_id: 'someone.else@example.com' });
  assert.equal((await verify(req('/api/checkout/verify?session_id=cs_test_9', { cookie: c }))).status, 403);
  assert.equal((await getUser('lisa@example.com')).member, false);
  sess({ client_reference_id: 'lisa@example.com', payment_status: 'unpaid' });
  assert.equal((await (await verify(req('/api/checkout/verify?session_id=cs_test_9', { cookie: c }))).json()).member, false);
  sess({ client_reference_id: 'lisa@example.com' });
  assert.equal((await (await verify(req('/api/checkout/verify?session_id=cs_test_9', { cookie: c }))).json()).member, true);
  assert.equal((await verify(req('/api/checkout/verify?session_id=bad id', { cookie: c }))).status, 400);
  assert.equal((await verify(req('/api/checkout/verify?session_id=cs_test_9'))).status, 401);
});

test('maps: members only; save, list, rename, delete; isolated per person', async () => {
  const free = await signedIn('free@example.com', false);
  assert.equal((await maps(req('/api/maps', { cookie: free }))).status, 403);
  assert.equal((await maps(req('/api/maps'))).status, 401);
  const c = await signedIn('lisa@example.com', true), o = await signedIn('other@example.com', true);
  assert.equal((await maps(req('/api/maps', { method: 'POST', body: { map: MAP() }, cookie: c, app: false }))).status, 403, 'needs app header');
  const s = await (await maps(req('/api/maps', { method: 'POST', body: { map: MAP() }, cookie: c }))).json(); assert.equal(s.map.name, 'Map 1'); assert.ok(s.map.createdAt);
  await maps(req('/api/maps', { method: 'POST', body: { map: MAP('m2', 'Map 2') }, cookie: c }));
  assert.equal((await (await maps(req('/api/maps', { cookie: c }))).json()).maps.length, 2);
  assert.equal((await (await maps(req('/api/maps', { cookie: o }))).json()).maps.length, 0, 'other people cannot see them');
  const r = await (await maps(req('/api/maps', { method: 'PATCH', body: { id: 'm1', name: '  Neck and hip  ' }, cookie: c }))).json(); assert.equal(r.map.name, 'Neck and hip');
  assert.equal((await maps(req('/api/maps', { method: 'PATCH', body: { id: 'm1', name: 'x' }, cookie: o }))).status, 404);
  await maps(req('/api/maps?id=m1', { method: 'DELETE', cookie: c }));
  assert.deepEqual((await (await maps(req('/api/maps', { cookie: c }))).json()).maps.map((m) => m.id), ['m2']);
});
test('maps: bad input is refused', async () => {
  const c = await signedIn('lisa@example.com', true);
  for (const bad of [{ id: '../x', name: 'a', data: MAP().data }, { id: 'ok', name: 'a' }, { id: 'ok', name: 'a', data: { order: 'x', sel: {}, intake: {} } }, { id: 'ok', name: 'a', data: { order: [], sel: { x: 'y'.repeat(300000) }, intake: {} } }])
    assert.equal((await maps(req('/api/maps', { method: 'POST', body: { map: bad }, cookie: c }))).status, 400);
  const long = (await (await maps(req('/api/maps', { method: 'POST', body: { map: { ...MAP(), name: 'n'.repeat(200) } }, cookie: c }))).json()).map.name; assert.equal(long.length, 60);
});

test('password: sign up, sign in, wrong password, no leaks, lock-out', async () => {
  const P = (b, o = {}) => pwAuth(req('/api/auth/password', { method: 'POST', body: b, ...o }));
  assert.equal((await P({ mode: 'signup', email: 'nope', password: 'longenough1' })).status, 400);
  assert.equal((await P({ mode: 'signup', email: 'a@b.co', password: 'short' })).status, 400);
  assert.equal((await P({ mode: 'signup', email: 'a@b.co', password: 'longenough1' }, { app: false })).status, 403);
  const up = await P({ mode: 'signup', email: 'Pw@Example.com ', password: 'correct horse 9' });
  assert.equal(up.status, 200); const ck = cookieFrom(up); assert.ok(ck);
  const m = await (await me(req('/api/me', { cookie: ck }))).json();
  assert.equal(m.user.email, 'pw@example.com'); assert.equal(JSON.stringify(m).includes('hash'), false);
  const rec = await getUser('pw@example.com'); assert.ok(rec.pw.hash && rec.pw.salt); assert.equal(JSON.stringify(rec).includes('correct horse'), false);
  assert.equal((await P({ mode: 'signup', email: 'pw@example.com', password: 'another one 1' })).status, 409);
  assert.equal((await P({ mode: 'signin', email: 'pw@example.com', password: 'correct horse 9' })).status, 200);
  assert.equal((await P({ mode: 'signin', email: 'pw@example.com', password: 'wrong password' })).status, 401);
  assert.equal((await P({ mode: 'signin', email: 'nobody@example.com', password: 'wrong password' })).status, 401);
  await putUser({ email: 'g@example.com', provider: 'google', member: false, createdAt: 1 });
  assert.equal((await P({ mode: 'signup', email: 'g@example.com', password: 'takeover attempt 1' })).status, 409);
  for (let i = 0; i < 8; i++) await P({ mode: 'signin', email: 'pw@example.com', password: 'guess number ' + i });
  assert.equal((await P({ mode: 'signin', email: 'pw@example.com', password: 'correct horse 9' })).status, 429);
});

test('coaching: starts a $99 checkout with no sign-in, and never grants membership', async () => {
  const seen = []; const ff = globalThis.fetch;
  globalThis.fetch = async (u, o) => { seen.push({ u: String(u), b: String(o && o.body) }); return new Response(JSON.stringify({ id: 'cs_test_1', url: 'https://checkout.stripe.com/c/pay/cs_test_1' }), { status: 200 }); };
  try {
    assert.equal((await coaching(req('/api/coaching/checkout', { method: 'POST', app: false }))).status, 403);
    const r = await coaching(req('/api/coaching/checkout', { method: 'POST' }));
    assert.equal(r.status, 200); assert.match((await r.json()).url, /^https:\/\/checkout\.stripe\.com\//);
    const b = new URLSearchParams(seen[0].b);
    assert.equal(b.get('line_items[0][price_data][unit_amount]'), '9900'); assert.equal(b.get('metadata[product]'), 'coaching');
    assert.equal(b.get('success_url'), SITE + '/coaching/thanks/'); assert.equal(b.get('client_reference_id'), null);
  } finally { globalThis.fetch = ff; }
  const { grantMembership } = await import('../netlify/functions/_member.mjs');
  assert.equal(await grantMembership({ payment_status: 'paid', mode: 'payment', client_reference_id: 'x@y.co', metadata: { product: 'coaching' } }), null);
});

test('guest checkout: pay first, then claim the account with a password', async () => {
  assert.equal((await guest(req('/api/checkout/guest', { method: 'POST', app: false }))).status, 403);
  let body; fakeFetch({ 'POST api.stripe.com/v1/checkout/sessions': async (init) => { body = new URLSearchParams(init.body); return { body: { id: 'cs_test_g1', url: 'https://checkout.stripe.com/c/pay/cs_test_g1' } }; } });
  const r = await guest(req('/api/checkout/guest', { method: 'POST' })); assert.equal(r.status, 200);
  assert.equal(body.get('line_items[0][price_data][unit_amount]'), '2900'); assert.equal(body.get('customer_email'), null); assert.equal(body.get('client_reference_id'), null);
  assert.equal(body.get('success_url'), SITE + '/app/?session_id={CHECKOUT_SESSION_ID}');
  const paid = (o = {}) => fakeFetch({ 'GET api.stripe.com/v1/checkout/sessions/cs_test_g1': async () => ({ body: { id: 'cs_test_g1', mode: 'payment', payment_status: 'paid', amount_total: 2900, customer_details: { email: 'New.Buyer@Example.com' }, metadata: { product: 'lifetime', guest: '1' }, ...o } }) });
  paid({ payment_status: 'unpaid' });
  assert.equal((await (await verify(req('/api/checkout/verify?session_id=cs_test_g1'))).json()).member, false);
  paid();
  const v = await (await verify(req('/api/checkout/verify?session_id=cs_test_g1'))).json();
  assert.deepEqual(v, { member: true, claim: true, email: 'new.buyer@example.com' });
  /* nobody else can take the paid email: no claim code, or a wrong one, is refused */
  const bad = (claim) => pwAuth(req('/api/auth/password', { method: 'POST', body: { mode: 'signup', email: 'new.buyer@example.com', password: 'longenough1', claim } }));
  assert.equal((await bad(undefined)).status, 409); assert.equal((await bad('cs_test_other')).status, 409);
  assert.equal((await getUser('new.buyer@example.com')).pw, undefined);
  const ok = await bad('cs_test_g1'); assert.equal(ok.status, 200);
  const c = cookieFrom(ok); assert.ok(c);
  const who = await (await me(req('/api/me', { cookie: c }))).json(); assert.equal(who.member, true);
  assert.equal((await getUser('new.buyer@example.com')).pending, undefined);
  /* after that the same payment cannot be claimed again, and the password works for sign-in */
  assert.equal((await bad('cs_test_g1')).status, 409);
  assert.equal((await (await verify(req('/api/checkout/verify?session_id=cs_test_g1'))).json()).claim, undefined);
  assert.equal((await pwAuth(req('/api/auth/password', { method: 'POST', body: { mode: 'signin', email: 'new.buyer@example.com', password: 'longenough1' } }))).status, 200);
});
test('guest checkout: a webhook that arrives first gives the same result; an existing account just gets unlocked', async () => {
  const ev = JSON.stringify({ type: 'checkout.session.completed', data: { object: { id: 'cs_test_g2', mode: 'payment', payment_status: 'paid', amount_total: 2900, customer_details: { email: 'early@example.com' }, metadata: { product: 'lifetime', guest: '1' } } } });
  assert.equal((await webhook(req('/api/stripe/webhook', { method: 'POST', app: false, raw: ev, headers: { 'stripe-signature': stripeSig(ev) } }))).status, 200);
  assert.equal((await getUser('early@example.com')).member, true);
  fakeFetch({ 'GET api.stripe.com/v1/checkout/sessions/cs_test_g2': async () => ({ body: JSON.parse(ev).data.object }) });
  assert.equal((await (await verify(req('/api/checkout/verify?session_id=cs_test_g2'))).json()).claim, true);
  await pwAuth(req('/api/auth/password', { method: 'POST', body: { mode: 'signup', email: 'old@example.com', password: 'longenough1' } }));
  const ev2 = JSON.stringify({ type: 'checkout.session.completed', data: { object: { id: 'cs_test_g3', mode: 'payment', payment_status: 'paid', customer_details: { email: 'old@example.com' }, metadata: { product: 'lifetime', guest: '1' } } } });
  await webhook(req('/api/stripe/webhook', { method: 'POST', app: false, raw: ev2, headers: { 'stripe-signature': stripeSig(ev2) } }));
  const o = await getUser('old@example.com'); assert.equal(o.member, true); assert.ok(o.pw, 'keeps the existing password');
  fakeFetch({ 'GET api.stripe.com/v1/checkout/sessions/cs_test_g3': async () => ({ body: JSON.parse(ev2).data.object }) });
  assert.equal((await (await verify(req('/api/checkout/verify?session_id=cs_test_g3'))).json()).claim, undefined);
});

test('payment links: buttons return the Stripe link; a paid link session unlocks via the webhook and the receipt, no secret key needed', async () => {
  setEnv({ PAY_LINK_LIFETIME: 'https://buy.stripe.com/life', PAY_LINK_COACHING: 'https://buy.stripe.com/coach', STRIPE_SECRET_KEY: '' });
  const c = await signedIn('anna@example.com');
  const calls = fakeFetch({});
  assert.equal((await (await guest(req('/api/checkout/guest', { method: 'POST' }))).json()).url, 'https://buy.stripe.com/life');
  assert.equal((await (await coaching(req('/api/coaching/checkout', { method: 'POST' }))).json()).url, 'https://buy.stripe.com/coach');
  assert.equal((await (await checkout(req('/api/checkout', { method: 'POST', cookie: c }))).json()).url, 'https://buy.stripe.com/life?prefilled_email=anna%40example.com&client_reference_id=e_YW5uYUBleGFtcGxlLmNvbQ');
  const pay = (o) => { const raw = JSON.stringify({ type: 'checkout.session.completed', data: { object: { id: 'cs_live_1', mode: 'payment', payment_link: 'plink_1', payment_status: 'paid', amount_subtotal: 2900, amount_total: 2900, customer_details: { email: 'Buyer@Example.com' }, ...o } } }); return webhook(req('/api/stripe/webhook', { method: 'POST', raw, headers: { 'stripe-signature': stripeSig(raw) } })); };
  /* coaching ($99) never grants membership */
  await pay({ id: 'cs_live_c', amount_subtotal: 9900, amount_total: 9900 });
  assert.equal(await getUser('buyer@example.com'), null);
  /* $29, paid on a link: the buyer lands back with the receipt and is told to choose a password */
  assert.equal((await pay()).status, 200);
  const v = await (await verify(req('/api/checkout/verify?session_id=cs_live_1'))).json();
  assert.deepEqual([v.member, v.claim, v.email], [true, true, 'buyer@example.com']);
  const r = await pwAuth(req('/api/auth/password', { method: 'POST', body: { mode: 'signup', email: 'buyer@example.com', password: 'longenough1', claim: 'cs_live_1' } }));
  assert.equal(r.status, 200);
  assert.equal((await getUser('buyer@example.com')).member, true);
  /* a free promo code (100% off) on the $29 link also unlocks */
  await pay({ id: 'cs_live_2', payment_status: 'no_payment_required', amount_total: 0, customer_details: { email: 'friend@example.com' } });
  assert.equal((await getUser('friend@example.com')).member, true);
  /* someone already signed in with a different email than they paid with: the receipt unlocks the account they are in */
  await pay({ id: 'cs_live_3', customer_details: { email: 'other@example.com' } });
  assert.equal((await (await verify(req('/api/checkout/verify?session_id=cs_live_3', { cookie: c }))).json()).member, true);
  assert.equal((await getUser('anna@example.com')).member, true);
  assert.equal(calls.filter((x) => x.url.includes('api.stripe.com')).length, 0);
});

test('a signed-in account that pays is recorded as a member under its own email, even if another email is typed at Stripe; signing in never grants membership', async () => {
  setEnv({ PAY_LINK_LIFETIME: 'https://buy.stripe.com/life', STRIPE_SECRET_KEY: '' });
  await pwAuth(req('/api/auth/password', { method: 'POST', body: { mode: 'signup', email: 'maya@example.com', password: 'longenough1' } }));
  /* flow 3: sign in again as an unpaid account -> still not a member */
  const si = await pwAuth(req('/api/auth/password', { method: 'POST', body: { mode: 'signin', email: 'maya@example.com', password: 'longenough1' } }));
  const ck = cookieFrom(si);
  assert.equal((await (await me(req('/api/me', { cookie: ck }))).json()).member, false);
  const link = (await (await checkout(req('/api/checkout', { method: 'POST', cookie: ck }))).json()).url;
  const ref = new URL(link).searchParams.get('client_reference_id');
  const raw = JSON.stringify({ type: 'checkout.session.completed', data: { object: { id: 'cs_live_m1', mode: 'payment', payment_link: 'plink_1', payment_status: 'paid', amount_subtotal: 2900, amount_total: 2900, client_reference_id: ref, customer_details: { email: 'typed-elsewhere@example.com' } } } });
  assert.equal((await webhook(req('/api/stripe/webhook', { method: 'POST', app: false, raw, headers: { 'stripe-signature': stripeSig(raw) } }))).status, 200);
  assert.equal((await (await me(req('/api/me', { cookie: ck }))).json()).member, true);
  assert.equal(await getUser('typed-elsewhere@example.com'), null);
  /* a returning member signs in -> member, no payment step */
  const again = await pwAuth(req('/api/auth/password', { method: 'POST', body: { mode: 'signin', email: 'maya@example.com', password: 'longenough1' } }));
  assert.equal((await (await me(req('/api/me', { cookie: cookieFrom(again) }))).json()).member, true);
});
