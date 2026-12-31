// Spike S15: Discord-inloggning. Sessionen är en signerad kaka, ingen databas.
export const GUILD = '1584151089983524887';
export const CLIENT_ID = '1584311845135720662';
const enc = new TextEncoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const key = (env) => crypto.subtle.importKey('raw', enc.encode('dbg-session:' + env.DISCORD_CLIENT_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);

export async function sign(env, data) {
  const body = b64(enc.encode(JSON.stringify(data)));
  return body + '.' + b64(await crypto.subtle.sign('HMAC', await key(env), enc.encode(body)));
}
export async function verify(env, token) {
  if (!env.DISCORD_CLIENT_SECRET || !token) return null;
  try {
    const [body, sig] = token.split('.');
    if (!(await crypto.subtle.verify('HMAC', await key(env), unb64(sig), enc.encode(body)))) return null;
    const data = JSON.parse(new TextDecoder().decode(unb64(body)));
    return data.exp > Date.now() ? data : null;
  } catch { return null; }
}
export const cookie = (req, name) => (req.headers.get('Cookie') || '').split(/;\s*/).find((c) => c.startsWith(name + '='))?.slice(name.length + 1);
export const setCookie = (name, value, maxAge) => `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export function page(title, body, status = 200, head = '') {
  return new Response(`<!doctype html><html lang="sv"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title>${head}
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#e8ece4;color:#1d2a24;font:18px/1.5 Georgia,serif}main{max-width:26rem;padding:2rem;text-align:center}h1{font-size:1.8rem;margin:.5rem 0}img{width:96px;height:96px;border-radius:50%}img.logga{width:230px;height:auto;border-radius:0}a.b{display:inline-block;margin-top:1rem;padding:.75rem 1.25rem;border-radius:8px;background:#5865f2;color:#fff;text-decoration:none;font-family:system-ui,sans-serif}a{color:#1d2a24}small{opacity:.75}</style><main>${body}</main></html>`,
    { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store' } });
}

// Sidans server signerar anropen till databasen. Nyckeln härleds ur hemligheten, så bara den publika delen (/auth/key) behöver finnas i Supabase.
async function signKey(env) {
  const seed = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode('dbg-arkiv-sign:' + env.DISCORD_CLIENT_SECRET)));
  const pkcs8 = new Uint8Array([0x30, 0x2e, 2, 1, 0, 0x30, 5, 6, 3, 0x2b, 0x65, 0x70, 4, 0x22, 4, 0x20, ...seed]);
  return crypto.subtle.importKey('pkcs8', pkcs8, { name: 'Ed25519' }, true, ['sign']);
}
export const publicKey = async (env) => (await crypto.subtle.exportKey('jwk', await signKey(env))).x;
export async function callFn(env, fn, body) {
  const ts = String(Date.now());
  const sig = b64(await crypto.subtle.sign('Ed25519', await signKey(env), enc.encode(ts + '.' + body)));
  return fetch('https://ylnqruxgubwnnqxzkdpy.supabase.co/functions/v1/' + fn, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-arkiv-ts': ts, 'x-arkiv-sig': sig }, body });
}
export const callArkiv = (env, body) => callFn(env, 'dbg-arkiv', body);
// Bara vanliga sökvägar på den här sidan, aldrig en annan webbplats.
export const safeNext = (s) => (/^\/([a-z0-9-]+(\/[a-z0-9-]+)*)?$/.test(s || '') ? s : '/');
