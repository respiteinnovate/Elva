import crypto from 'node:crypto';
export const SITE = 'https://elva.example';
export function memStore() {
  const data = {};
  globalThis.__ELVA_STORE = (name) => {
    const m = (data[name] = data[name] || new Map());
    return { async get(k, o) { const v = m.get(k); return v === undefined ? null : JSON.parse(v); }, async setJSON(k, v) { m.set(k, JSON.stringify(v)); }, async delete(k) { m.delete(k); } };
  };
  return data;
}
export function setEnv(extra = {}) {
  globalThis.__ELVA_ENV = { SITE_URL: SITE, SESSION_SECRET: 'x'.repeat(40), RESEND_API_KEY: 're_test', MAIL_FROM: 'Elva <hello@elva.example>', GOOGLE_CLIENT_ID: 'gid.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'gsecret', STRIPE_SECRET_KEY: 'sk_test_123', STRIPE_WEBHOOK_SECRET: 'whsec_test', PAY_LINK_LIFETIME: '', PAY_LINK_COACHING: '', ...extra };
}
/* a fake internet: routes keyed by "METHOD host/path" */
export function fakeFetch(routes) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(url), k = (init.method || 'GET') + ' ' + u.host + u.pathname;
    calls.push({ key: k, url: String(url), init });
    const h = routes[k]; if (!h) return new Response(JSON.stringify({ error: { message: 'no route ' + k } }), { status: 404 });
    const r = await h(init, u); return new Response(JSON.stringify(r.body), { status: r.status || 200, headers: { 'Content-Type': 'application/json' } });
  };
  return calls;
}
export function req(path, { method = 'GET', body, cookie, app = true, headers = {}, raw } = {}) {
  const h = { ...headers }; if (cookie) h.cookie = cookie; if (app) h['x-elva'] = '1'; if (body !== undefined && !raw) h['content-type'] = 'application/json';
  return new Request(SITE + path, { method, headers: h, body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined });
}
export const cookieFrom = (res, name = 'elva_session') => { for (const c of res.headers.getSetCookie()) if (c.startsWith(name + '=')) return c.split(';')[0]; return null; };
export const stripeSig = (raw, secret = 'whsec_test', t = Math.floor(Date.now() / 1000)) => `t=${t},v1=${crypto.createHmac('sha256', secret).update(t + '.' + raw).digest('hex')}`;
