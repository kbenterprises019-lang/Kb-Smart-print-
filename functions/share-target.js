export async function onRequest(context) {
  if (context.request.method !== 'POST') return Response.redirect(new URL('/',context.request.url),303);
  const headers = new Headers();
  const contentType = context.request.headers.get('Content-Type');
  if(contentType) headers.set('Content-Type',contentType);
  const request = new Request('https://kb-smart-print-api.kbenterprises019.workers.dev/share-target',{method:'POST',headers,body:context.request.body,redirect:'manual'});
  try {
    const upstream = context.env.KB_PRINT_API ? await context.env.KB_PRINT_API.fetch(request) : await fetch(request);
    if(upstream.status>=300&&upstream.status<400){
      const location=upstream.headers.get('Location');
      if(location){
        const target=new URL(location,context.request.url),here=new URL(context.request.url);
        return Response.redirect(new URL(target.pathname+target.search,here.origin),303);
      }
    }
    return upstream;
  } catch {
    return new Response('The print upload service is temporarily unavailable. Open KB Smart Print and upload again.',{status:503,headers:{'Cache-Control':'no-store'}});
  }
}
