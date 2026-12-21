const MAIN_HOST = 'kb-smart-print.pages.dev';

export async function onRequest(context) {
  const url = new URL(context.request.url);
  if (!url.hostname.endsWith('.' + MAIN_HOST)) return context.next();

  // Never forward uploads or authentication requests across origins.
  if (!['GET', 'HEAD'].includes(context.request.method)) {
    return new Response(JSON.stringify({ error: 'Open https://' + MAIN_HOST + ' to continue.' }), {
      status: 421,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }

  url.hostname = MAIN_HOST;
  url.protocol = 'https:';
  url.port = '';
  return new Response(null, {
    status: 302,
    headers: { Location: url.href, 'Cache-Control': 'no-store' },
  });
}
