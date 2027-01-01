import { verify, cookie, page } from './_auth.js';

// Startsidan. Julkalendern låg här till och med 2026 och finns nu på /julkalender (se julkalender.js).
// Gamla länkar som /#lucka-21 syns inte för servern, så de skickas vidare av en rad i sidan.
const GAMMAL = "<script>if(/^#(lucka-\\d+|dm)$/.test(location.hash))location.replace('/julkalender'+location.search+location.hash)</script>";
export async function onRequestGet({ request, env }) {
  const url = new URL(request.url), q = url.searchParams;
  // Öppnas sidan inne i Discord är det kalendern som tar emot knapptrycken.
  if (q.has('frame_id') || q.has('instance_id') || q.has('custom_id')) return env.ASSETS.fetch(request);
  if (q.has('read')) return new Response(null, { status: 302, headers: { Location: '/julkalender' + url.search } });
  if (!(await verify(env, cookie(request, 'dbg_s'))))
    return page('DBG et. al', GAMMAL + '<h1><img class="logga" src="/start/logo.svg" alt="DBG et. al"></h1><p>Arkivet är bara för dem som är med på vår Discord.</p><a class="b" href="/auth/login?next=/">Logga in med Discord</a><p><a href="/julkalender">Öppna julkalendern 2026</a></p>', 200,
      '<meta property="og:title" content="DBG et. al"><meta property="og:description" content="Allt vi har spelat, sedan 2008"><meta property="og:url" content="https://dbget.al/"><meta property="og:image" content="https://dbget.al/start/dela.png">');
  return new Response(`<!doctype html><html lang="sv"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex"><title>DBG et. al</title>${GAMMAL}
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Alegreya:wght@700&family=Alegreya+Sans:wght@400;500;700&display=swap" rel="stylesheet"><link rel="stylesheet" href="/start/app.css?v=4">
<body><div id="app"><p class="wait">Hämtar arkivet …</p></div><script src="/start/app.js?v=5"></script></body></html>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' } });
}
