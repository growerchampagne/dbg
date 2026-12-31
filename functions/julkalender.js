// Julkalendern 2026. Filen ligger kvar som index.html i roten, eftersom Discord öppnar den därifrån via GitHub Pages. Öppen för alla.
export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  if (url.pathname.endsWith('/')) return new Response(null, { status: 301, headers: { Location: '/julkalender' + url.search } });
  return env.ASSETS.fetch(new Request(new URL('/', url), request));
}
