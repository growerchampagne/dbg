import { verify, cookie, page } from '../../_auth.js';

// Skalet innehåller inget ur arkivet. Allt hämtas av /arkiv/app.js via /api/arkiv efter inloggning.
export async function onRequestGet({ request, env, params }) {
  const path = `/arkiv/${params.kampanj}/${params.nr}`;
  if (!/^\/arkiv\/[a-z0-9-]+\/\d{1,3}$/.test(path)) return page('Finns inte', '<h1>Finns inte</h1>', 404);
  if (!(await verify(env, cookie(request, 'dbg_s'))))
    return page('DBG et al.', `<h1>Bara för DBG</h1><p>Logga in för att läsa arkivet.</p><a class="b" href="/auth/login?next=${path}">Logga in med Discord</a>`, 401);
  return new Response(`<!doctype html><html lang="sv"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>DBG-arkivet</title>
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Alegreya+Sans:wght@400;500;700&family=Grenze+Gotisch:wght@600&display=swap" rel="stylesheet"><link rel="stylesheet" href="/arkiv/app.css">
<body data-kampanj="${params.kampanj}" data-nr="${params.nr}"><div id="app"><p class="wait">Hämtar passet …</p></div><script src="/arkiv/app.js"></script></body></html>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' } });
}
