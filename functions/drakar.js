// Sidan flyttade till /dimmornasdal den 2 januari 2027 (Rasmus). Kampanjen heter fortfarande drakar i databasen, och Skrivarens länkar går hit.
// Webbläsaren tar själv med det som står efter #.
export const onRequestGet = ({ request }) => new Response(null, { status: 302, headers: { Location: '/dimmornasdal' + new URL(request.url).search } });
