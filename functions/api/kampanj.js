import { verify, cookie, callFn } from '../_auth.js';

// Skickar vidare till edge function dbg-kampanj, signerat, med vem som är inloggad.
const json = (o, status) => Response.json(o, { status, headers: { 'Cache-Control': 'private, no-store' } });
export async function onRequestPost({ request, env }) {
  // Inne i Discord finns ingen kaka. Där skickas sessionen i ett huvud (se /api/ingang).
  const me = await verify(env, cookie(request, 'dbg_s') || request.headers.get('x-dbg-s'));
  if (!me) return json({ fel: 'utloggad' }, 401);
  if (!(request.headers.get('Content-Type') || '').startsWith('application/json')) return json({ fel: 'format' }, 415);
  const text = await request.text();
  if (text.length > 3_000_000) return json({ fel: 'bild' }, 413);
  let p;
  try { p = JSON.parse(text); } catch { return json({ fel: 'format' }, 400); }
  const r = await callFn(env, 'dbg-kampanj', JSON.stringify({ ...p, user: { id: me.id, name: me.name } }));
  return new Response(r.body, { status: r.status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' } });
}
