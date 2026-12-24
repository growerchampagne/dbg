import { CLIENT_ID, GUILD, sign, cookie, setCookie, page, publicKey, safeNext } from '../_auth.js';

export async function onRequestGet({ request, env, params }) {
  const url = new URL(request.url);
  const api = env.DISCORD_API || 'https://discord.com';
  const redirect_uri = url.origin + '/auth/callback';
  const again = '<a class="b" href="/auth/login">Försök igen</a>';

  if (url.hostname === 'www.dbget.al') return Response.redirect('https://dbget.al' + url.pathname + url.search, 302);

  if (params.action === 'logout')
    return new Response(null, { status: 302, headers: { Location: '/inloggad', 'Set-Cookie': setCookie('dbg_s', '', 0) } });

  if (!env.DISCORD_CLIENT_SECRET) return page('Inte klart', '<h1>Inte klart än</h1><p>Nyckeln från Discord saknas.</p>', 503);

  if (params.action === 'key') return new Response(await publicKey(env));

  if (params.action === 'login') {
    const state = crypto.randomUUID();
    const q = new URLSearchParams({ client_id: CLIENT_ID, response_type: 'code', redirect_uri, scope: 'identify guilds.members.read', state, prompt: 'none' });
    const headers = new Headers({ Location: `${api}/oauth2/authorize?${q}` });
    headers.append('Set-Cookie', setCookie('dbg_state', state, 600));
    headers.append('Set-Cookie', setCookie('dbg_next', safeNext(url.searchParams.get('next')), 600));
    return new Response(null, { status: 302, headers });
  }
  if (params.action !== 'callback') return page('Finns inte', '<h1>Finns inte</h1>', 404);

  const state = url.searchParams.get('state');
  if (!state || state !== cookie(request, 'dbg_state')) return page('Avbrutet', `<h1>Inloggningen gick inte att bekräfta</h1>${again}`, 400);
  const code = url.searchParams.get('code');
  if (!code) return page('Avbrutet', `<h1>Inloggningen avbröts</h1>${again}`, 400);

  const tok = await fetch(api + '/api/v10/oauth2/token', {
    method: 'POST',
    body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: env.DISCORD_CLIENT_SECRET, grant_type: 'authorization_code', code, redirect_uri }),
  });
  if (!tok.ok) return page('Fel', `<h1>Discord godkände inte inloggningen</h1><p>Felkod ${tok.status}.</p>${again}`, 502);
  const { access_token } = await tok.json();

  const res = await fetch(`${api}/api/v10/users/@me/guilds/${GUILD}/member`, { headers: { Authorization: 'Bearer ' + access_token } });
  if (res.status === 404) return page('Bara för DBG', '<h1>Bara för DBG</h1><p>Du är inloggad i Discord, men inte med på vår server.</p>', 403);
  if (!res.ok) return page('Fel', `<h1>Kunde inte läsa medlemskapet</h1><p>Felkod ${res.status}.</p>${again}`, 502);
  const m = await res.json();

  // 90 dagar (Rasmus, 2026-12-24): länkarna från Discord är bara smidiga när man redan är inloggad. Följden är att den som lämnar servern kommer in lika länge till.
  const days = 90;
  const session = await sign(env, { id: m.user.id, name: m.nick || m.user.global_name || m.user.username, avatar: m.user.avatar, exp: Date.now() + days * 864e5 });
  const headers = new Headers({ Location: safeNext(cookie(request, 'dbg_next')) });
  headers.append('Set-Cookie', setCookie('dbg_s', session, days * 86400));
  headers.append('Set-Cookie', setCookie('dbg_state', '', 0));
  return new Response(null, { status: 302, headers });
}
