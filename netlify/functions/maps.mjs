/* Saved maps. Members only. GET list | POST { map } save | PATCH { id, name } rename | DELETE ?id= */
import { store, key, currentUser, json, fail, sameSiteRequest } from './_lib.mjs';
export const config = { path: '/api/maps' };
const MAX_MAPS = 500, MAX_BYTES = 200000;

function clean(m, old) {
  if (!m || typeof m !== 'object' || typeof m.id !== 'string' || !/^[\w-]{1,64}$/.test(m.id)) return null;
  const d = m.data;
  if (!d || typeof d !== 'object' || !Array.isArray(d.order) || typeof d.sel !== 'object' || !d.intake || typeof d.intake !== 'object') return null;
  if (JSON.stringify(d).length > MAX_BYTES) return null;
  const now = Date.now();
  return {
    id: m.id, name: String(m.name || 'Map').trim().slice(0, 60) || 'Map',
    createdAt: old ? old.createdAt : now, updatedAt: now,
    areas: Math.max(0, Math.min(1000, parseInt(m.areas, 10) || 0)), lines: Math.max(0, Math.min(100, parseInt(m.lines, 10) || 0)),
    data: { order: d.order.map(String).slice(0, 1000), sel: d.sel, intake: { q1: String(d.intake.q1 || ''), q2: String(d.intake.q2 || ''), q3: String(d.intake.q3 || '') } }
  };
}

export default async (req) => {
  const u = await currentUser(req);
  if (!u) return fail(401, 'Please sign in.');
  if (!u.member) return fail(403, 'Lifetime access is required to save maps.');
  const st = await store('maps'), k = key(u.email);
  const list = (await st.get(k, { type: 'json' })) || [];
  if (req.method === 'GET') return json({ maps: list });
  if (!sameSiteRequest(req)) return fail(403, 'Forbidden');
  if (req.method === 'POST') {
    let b; try { b = await req.json(); } catch (e) { return fail(400, 'Invalid request'); }
    const i = list.findIndex((x) => x.id === (b && b.map && b.map.id)), m = clean(b && b.map, i > -1 ? list[i] : null);
    if (!m) return fail(400, 'Invalid map.');
    if (i < 0 && list.length >= MAX_MAPS) return fail(400, 'Map limit reached.');
    if (i < 0) list.push(m); else list[i] = m;
    await st.setJSON(k, list); return json({ map: m });
  }
  if (req.method === 'PATCH') {
    let b; try { b = await req.json(); } catch (e) { return fail(400, 'Invalid request'); }
    const m = list.find((x) => x.id === (b && b.id)); if (!m) return fail(404, 'Map not found.');
    m.name = String(b.name || '').trim().slice(0, 60) || m.name; m.updatedAt = Date.now();
    await st.setJSON(k, list); return json({ map: m });
  }
  if (req.method === 'DELETE') {
    const id = new URL(req.url).searchParams.get('id'); await st.setJSON(k, list.filter((x) => x.id !== id)); return json({ ok: true });
  }
  return fail(405, 'Method not allowed');
};
