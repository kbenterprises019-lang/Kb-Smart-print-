// Serve the build-verified APK from Pages static assets, preserving one direct APK URL.
async function fromPages(request,env,release,etag,range) {
  if (!env.ASSETS) return null;
  const configured=JSON.parse(env.KB_ANDROID_UPDATE_MANIFEST||'null');
  if (!configured || configured.assetUrl!==env.KB_ANDROID_APK_URL || !/^[a-f0-9]{64}$/i.test(configured.sha256||'')) return null;
  const base=new URL('/_kb-apk/'+release+'/',request.url);
  const index=await env.ASSETS.fetch(new Request(new URL('index.json',base)));
  if (!index.ok || !/application\/json/i.test(index.headers.get('Content-Type')||'')) return null;
  const m=await index.json();
  if (m.release!==release || m.sha256!==configured.sha256.toLowerCase() || !Number.isSafeInteger(m.size) || m.size<1 || m.size>400*1024*1024 || m.chunkSize!==20*1024*1024) return null;
  let start=0,end=m.size-1;
  if(range){
    const [a,b]=range.slice(6).split('-');
    if(a){start=Number(a);if(b)end=Math.min(end,Number(b));}
    else {start=Math.max(0,m.size-Number(b));}
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end||start>=m.size){
      return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+m.size,'Cache-Control':'no-store'}});
    }
  }
  const length=end-start+1;
  const headers=new Headers({
    'Content-Type':'application/vnd.android.package-archive',
    'Content-Disposition':'attachment; filename="KB-Smart-Print.apk"',
    'Content-Length':String(length),
    'Accept-Ranges':'bytes','ETag':etag,'Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff','X-KB-APK-Cache':'PAGES',
  });
  if(range)headers.set('Content-Range','bytes '+start+'-'+end+'/'+m.size);
  const status=range?206:200;
  if(request.method==='HEAD')return new Response(null,{status,headers});
  // Fetch first part before returning headers so missing deploy assets fall back safely.
  const first=Math.floor(start/m.chunkSize),last=Math.floor(end/m.chunkSize);
  async function part(i){
    const res=await env.ASSETS.fetch(new Request(new URL('part-'+i+'.bin',base)));
    if(!res.ok || !res.body || !/^application\/octet-stream/i.test(res.headers.get('Content-Type')||''))throw Error('APK part unavailable');
    const expected=Math.min(m.chunkSize,m.size-i*m.chunkSize);
    if(res.headers.has('Content-Length')&&Number(res.headers.get('Content-Length'))!==expected)throw Error('APK part size mismatch');
    return res.body.getReader();
  }
  let i=first,reader=await part(i),offset=i*m.chunkSize;
  const fail=async()=>{try{await reader?.cancel();}catch{}};
  const stream=new ReadableStream({
    async pull(controller){
      try{
        while(i<=last){
          if(!reader){reader=await part(i);offset=i*m.chunkSize;}
          const {done,value}=await reader.read();
          if(done){
            if(offset!==Math.min((i+1)*m.chunkSize,m.size))throw Error('Incomplete APK part');
            reader=null;i++;continue;
          }
          const from=Math.max(0,start-offset),to=Math.min(value.length,end+1-offset);
          offset+=value.length;
          if(to>from){
            controller.enqueue(value.subarray(from,to));
            if(offset>end){await fail();controller.close();}
            return;
          }
        }
        controller.close();
      }catch(e){await fail();controller.error(e);}
    },
    async cancel(){await fail();}
  });
  // Cloudflare needs FixedLengthStream for a known Content-Length on streamed bodies.
  const body=typeof FixedLengthStream==='function'?stream.pipeThrough(new FixedLengthStream(length)):stream;
  return new Response(body,{status,headers});
}
// The origin is a configured immutable, signed asset. Customers never follow an external redirect.
export async function onRequest({ request, env, waitUntil }) {
  if (!['GET','HEAD'].includes(request.method)) return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
  const asset = env.KB_ANDROID_APK_URL || '';
  const approved = /^https:\/\/github\.com\/kbenterprises019-lang\/kb-smart-print-app\/releases\/download\/android-native-[a-f0-9]{12}\/KB-Smart-Print\.apk$/;
  if (!approved.test(asset)) return new Response('Signed Android release not yet available.',{status:503,headers:{'Cache-Control':'no-store'}});
  // Cache only the public APK, keyed by its immutable release (never by user data).
  const release = asset.split('/').at(-2);
  const etag = '"' + release + '"';
  const cacheUrl = new URL('/downloads/KB-Smart-Print.apk', request.url);
  cacheUrl.searchParams.set('__kb_release', release);
  const cacheKey = new Request(cacheUrl);
  const edge = globalThis.caches?.default;
  const requestedRange = request.headers.get('Range');
  const ifRange = request.headers.get('If-Range');
  const range = request.method === 'GET' && /^bytes=(?:\d+-\d*|-\d+)$/.test(requestedRange || '') &&
    (!ifRange || ifRange === etag) ? requestedRange : null;
  const rangeHeaders = range ? {Range:range} : {};
  try {
    try { const local=await fromPages(request,env,release,etag,range); if(local)return local; } catch { /* Fall back to approved origin if a static release is unavailable. */ }
    if (edge) {
      try {
        const cached = await edge.match(new Request(cacheKey, {headers:rangeHeaders}));
        if (cached && (!range || cached.status === 206 || cached.status === 416)) {
          const headers = new Headers(cached.headers);
          headers.set('Cache-Control','no-store');
          headers.set('X-KB-APK-Cache','HIT');
          if (request.method === 'HEAD') await cached.body?.cancel();
          return new Response(request.method === 'HEAD' ? null : cached.body,{status:cached.status,headers});
        }
        if (cached) await cached.body?.cancel();
      } catch { /* Cache unavailable: continue to the signed origin. */ }
    }
    const upstream = await fetch(asset,{method:request.method,redirect:'follow',headers:rangeHeaders});
    if (upstream.status === 416 && range) {
      const headers = new Headers({'Cache-Control':'no-store'});
      const contentRange = upstream.headers.get('Content-Range');
      if (contentRange) headers.set('Content-Range',contentRange);
      return new Response(null,{status:416,headers});
    }
    if (!upstream.ok || !/^application\/(octet-stream|vnd\.android\.package-archive)/i.test(upstream.headers.get('Content-Type')||'')) throw Error('Invalid APK response');
    if (![200,206].includes(upstream.status) || (upstream.status === 206 && (!range || !upstream.headers.get('Content-Range')))) throw Error('Invalid APK range');
    const headers = new Headers({
      'ETag':etag,
      'Accept-Ranges':'bytes',
      'X-KB-APK-Cache':'MISS',
      'Content-Type':'application/vnd.android.package-archive',
      'Content-Disposition':'attachment; filename="KB-Smart-Print.apk"',
      'X-Content-Type-Options':'nosniff',
      'Cache-Control':'no-store',
    });
    const length=upstream.headers.get('Content-Length');
    if(length)headers.set('Content-Length',length);
    const contentRange = upstream.headers.get('Content-Range');
    if(contentRange)headers.set('Content-Range',contentRange);
    const response = new Response(request.method==='HEAD'?null:upstream.body,{status:upstream.status,headers});
    if (edge && waitUntil && request.method === 'GET' && upstream.status === 200 && length) {
      try {
        const copy = response.clone();
        const cacheHeaders = new Headers(copy.headers);
        cacheHeaders.set('Cache-Control','public, max-age=86400, immutable');
        waitUntil(edge.put(cacheKey,new Response(copy.body,{status:200,headers:cacheHeaders})).catch(() => {}));
      } catch { /* Cache failure must not interrupt the download. */ }
    }
    return response;
  } catch { return new Response('Android download unavailable.',{status:503,headers:{'Cache-Control':'no-store'}}); }
}
