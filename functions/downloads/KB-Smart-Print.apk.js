// The origin is a configured immutable, signed asset. Customers never follow an external redirect.
export async function onRequest({ request, env }) {
  if (!['GET','HEAD'].includes(request.method)) return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
  const asset = env.KB_ANDROID_APK_URL || '';
  const approved = /^https:\/\/github\.com\/kbenterprises019-lang\/kb-smart-print-app\/releases\/download\/android-native-[a-f0-9]{12}\/KB-Smart-Print\.apk$/;
  if (!approved.test(asset)) return new Response('Signed Android release not yet available.',{status:503,headers:{'Cache-Control':'no-store'}});
  try {
    const upstream = await fetch(asset,{method:request.method,redirect:'follow'});
    if (!upstream.ok || !/^application\/(octet-stream|vnd\.android\.package-archive)/i.test(upstream.headers.get('Content-Type')||'')) throw Error('Invalid APK response');
    const headers = new Headers({
      'Content-Type':'application/vnd.android.package-archive',
      'Content-Disposition':'attachment; filename="KB-Smart-Print.apk"',
      'X-Content-Type-Options':'nosniff',
      'Cache-Control':'no-store',
    });
    const length=upstream.headers.get('Content-Length');
    if(length)headers.set('Content-Length',length);
    return new Response(request.method==='HEAD'?null:upstream.body,{status:200,headers});
  } catch { return new Response('Android download unavailable.',{status:503,headers:{'Cache-Control':'no-store'}}); }
}
