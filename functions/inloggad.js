import { verify, cookie, page, esc } from './_auth.js';

export async function onRequestGet({ request, env }) {
  const me = await verify(env, cookie(request, 'dbg_s'));
  if (!me) return page('DBG et al.', '<h1>Bara för DBG</h1><p>Logga in för att se sidan.</p><a class="b" href="/auth/login">Logga in med Discord</a>', 401);
  const img = me.avatar ? `<img alt="" src="https://cdn.discordapp.com/avatars/${esc(me.id)}/${esc(me.avatar)}.png?size=192">` : '';
  return page('DBG et al.', `${img}<h1>Hej ${esc(me.name)}!</h1><p>Du är inne. Den här sidan syns bara för den som är med på DBG:s Discord.</p><small>Testsida · <a href="/auth/logout">Logga ut</a></small>`);
}
