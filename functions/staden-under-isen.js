import { verify, cookie, page } from './_auth.js';

// Skalet innehåller inget ur arkivet. Allt hämtas av /kampanj/app.js via /api/kampanj efter inloggning.
export async function onRequestGet({ request, env }) {
  if (!(await verify(env, cookie(request, 'dbg_s'))))
    return page('DBG et. al', '<h1>Bara för DBG</h1><p>Logga in för att läsa arkivet.</p><a class="b" href="/auth/login?next=/staden-under-isen">Logga in med Discord</a>', 401);
  return new Response(`<!doctype html><html lang="sv"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex"><title>Staden Under Isen · DBG</title>
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Alegreya:ital,wght@0,400;0,500;0,700;1,400;1,500&family=Alegreya+Sans:wght@400;500;700&display=swap" rel="stylesheet"><link rel="stylesheet" href="/kampanj/app.css?v=43">
<body data-kampanj="staden-under-isen"><div id="app"><p class="wait">Hämtar kampanjen …</p></div><script src="/kampanj/app.js?v=43"></script></body></html>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' } });
}
