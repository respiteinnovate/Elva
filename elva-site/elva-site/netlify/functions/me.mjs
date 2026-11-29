import { currentUser, json, publicUser } from './_lib.mjs';
export const config = { path: '/api/me' };
export default async (req) => {
  const u = await currentUser(req);
  return json({ user: publicUser(u), member: !!(u && u.member) });
};
