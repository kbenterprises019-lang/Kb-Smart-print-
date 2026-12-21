// First-party cookie endpoint. Only the production shop site can call this route.
// No credential, cookie, or response is logged or placed in a URL.
export async function onRequest({request,env}) {
  const origin='https://kb-smart-print.pages.dev';
  const here=new URL(request.url);
  const json=(body,status)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store, private'}});
  if(here.origin!==origin) return json({supported:false},404);
  if(!['GET','POST'].includes(request.method) || (request.method==='POST' && request.headers.get('X-KB-Admin-Session')!=='1')) return json({error:'Forbidden'},403);
  if(request.method==='POST' && request.headers.get('Origin')!==origin) return json({error:'Forbidden'},403);
  const headers=new Headers({'Origin':origin,'X-KB-Admin-Session':'1','Content-Type':'application/json'});
  const cookie=(request.headers.get('Cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('__Host-kb_admin_device='));
  if(cookie && request.method==='POST') headers.set('Cookie',cookie);
  try {
    const send=env.KB_PRINT_API ? env.KB_PRINT_API.fetch.bind(env.KB_PRINT_API) : fetch;
    const upstream=await send('https://kb-smart-print-api.kbenterprises019.workers.dev/api/auth/trusted-session',{method:request.method,headers,body:request.method==='POST'?await request.text():undefined,redirect:'error'});
    const output=new Headers({'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff'});
    const issued=upstream.headers.get('Set-Cookie');
    if(issued?.startsWith('__Host-kb_admin_device='))output.set('Set-Cookie',issued);
    if(!upstream.headers.get('Content-Type')?.includes('application/json'))return json({supported:false,error:'Trusted session unavailable.'},503);
    return new Response(upstream.body,{status:upstream.status,headers:output});
  } catch { return json({supported:false,error:'Trusted session unavailable.'},503); }
}
