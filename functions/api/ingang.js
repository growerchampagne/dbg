import { CLIENT_ID, GUILD, sign } from '../_auth.js';

// Inloggning inifrån Discord. Sidan som körs inne i Discord får en engångskod av Discord och byter den här mot samma session
// som den vanliga inloggningen ger. Anropet kommer via edge function dbg-ingang, eftersom sidan i Discord bara når Supabase.
const json = (o, status) => Response.json(o, { status, headers: { 'Cache-Control': 'private, no-store' } });
export async function onRequestPost({ request, env }) {
  if (!env.DISCORD_CLIENT_SECRET) return json({ fel: 'internt' }, 503);
  let code;
  try { code = String((await request.json()).code || ''); } catch { return json({ fel: 'format' }, 400); }
  if (!/^[\w-]{10,200}$/.test(code)) return json({ fel: 'format' }, 400);
  const api = env.DISCORD_API || 'https://discord.com';

  const tok = await fetch(api + '/api/v10/oauth2/token', {
    method: 'POST',
    body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: env.DISCORD_CLIENT_SECRET, grant_type: 'authorization_code', code }),
  });
  // 401 och inte 502: Cloudflare byter ut ett 502-svar mot sin egen felsida.
  if (!tok.ok) return json({ fel: 'discord', kod: tok.status }, 401);
  const { access_token } = await tok.json();

  const res = await fetch(`${api}/api/v10/users/@me/guilds/${GUILD}/member`, { headers: { Authorization: 'Bearer ' + access_token } });
  if (res.status === 404) return json({ fel: 'medlem' }, 403);
  if (!res.ok) return json({ fel: 'discord', kod: res.status }, 401);
  const m = await res.json();

  // Kortare än på webben: sessionen ligger bara i sidans minne och hämtas på nytt varje gång sidan öppnas i Discord.
  const name = m.nick || m.user.global_name || m.user.username;
  return json({ s: await sign(env, { id: m.user.id, name, avatar: m.user.avatar, exp: Date.now() + 12 * 36e5 }), namn: name }, 200);
}
