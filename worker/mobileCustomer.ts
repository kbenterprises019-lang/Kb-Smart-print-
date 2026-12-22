import { PDFDocument } from 'pdf-lib';
import type { WorkerEnv } from './types.ts';
import { hashPassword, verifyPassword, randomHex } from './crypto.ts';
import { uploadSmallFileToDrive, downloadFileFromDrive, deleteFileFromDrive } from './driveStorage.ts';

const DAY=86400000, MAX_FILE=10*1024*1024, MAX_CLOUD=100*1024*1024;
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
async function hash(s:string){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))).map(b=>b.toString(16).padStart(2,'0')).join('')}
async function schema(env:WorkerEnv){
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS kb_mobile_users (id TEXT PRIMARY KEY, login TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, created INTEGER NOT NULL)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS kb_mobile_sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires INTEGER NOT NULL)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS kb_mobile_rate (key TEXT PRIMARY KEY, bucket INTEGER NOT NULL, count INTEGER NOT NULL)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS kb_mobile_orders (user_id TEXT NOT NULL, request_id TEXT NOT NULL, order_id TEXT, created INTEGER NOT NULL, PRIMARY KEY(user_id, request_id))'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS kb_mobile_cloud (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL, mime TEXT NOT NULL, bytes INTEGER NOT NULL, drive_id TEXT, created INTEGER NOT NULL)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS kb_mobile_cloud_user ON kb_mobile_cloud(user_id)'),
  ]);
}
type User={id:string;login:string;password_hash:string};
function loginValue(v:unknown):string {
  const s=String(v??'').trim().toLowerCase();
  return /^\+?[0-9]{10,15}$/.test(s)||/^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(s)?s:'';
}
async function rate(env:WorkerEnv,key:string,limit:number){
  const bucket=Math.floor(Date.now()/(15*60000));
  const row=await env.DB.prepare('INSERT INTO kb_mobile_rate(key,bucket,count) VALUES(?,?,1) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN bucket=excluded.bucket THEN count+1 ELSE 1 END,bucket=excluded.bucket RETURNING count').bind(key,bucket).first<{count:number}>();
  return (row?.count??limit+1)<=limit;
}
async function auth(env:WorkerEnv,req:Request){
  const token=req.headers.get('Authorization')?.match(/^Bearer (kb_cust_[a-f0-9]{64})$/)?.[1];
  if(!token)return null;
  const digest=await hash(token);
  const user=await env.DB.prepare('SELECT u.id,u.login FROM kb_mobile_sessions s JOIN kb_mobile_users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires>?').bind(digest,Date.now()).first<{id:string;login:string}>();
  return user?{...user,digest}:null;
}
function validUpload(file:File){
  return file.size>0&&file.size<=MAX_FILE&&/\.(pdf|jpe?g|png|webp)$/i.test(file.name)&&/^(application\/pdf|image\/(jpeg|png|webp))$/.test(file.type);
}
async function actualFileType(file:File){
  const b=new Uint8Array(await file.slice(0,12).arrayBuffer());
  const text=new TextDecoder().decode(b);
  return file.type==='application/pdf'?text.startsWith('%PDF-'):file.type==='image/jpeg'?b[0]===255&&b[1]===216:file.type==='image/png'?b[0]===137&&b[1]===80&&b[2]===78&&b[3]===71:file.type==='image/webp'?text.startsWith('RIFF')&&text.slice(8,12)==='WEBP':false;
}
export async function handleMobileCustomer(req:Request, env:WorkerEnv, existing:(request:Request,env:WorkerEnv)=>Promise<Response>):Promise<Response|null>{
  const url=new URL(req.url), path=url.pathname, method=req.method;
  if(!path.startsWith('/api/mobile/'))return null;
  try{
    await schema(env);
    if(method==='POST'&&(path==='/api/mobile/register'||path==='/api/mobile/login')){
      const body=await req.json() as {login?:unknown;password?:unknown};
      const login=loginValue(body.login),pw=typeof body.password==='string'?body.password:'';
      if(!login||pw.length<10||pw.length>128)return json({error:'Use a valid email or phone and a password of 10–128 characters.'},400);
      const ip=req.headers.get('CF-Connecting-IP')||'unknown';
      if(!await rate(env,'ip:'+await hash(ip),30)||!await rate(env,'login:'+await hash(login),10))return json({error:'Too many attempts. Try again in 15 minutes.'},429);
      let user=await env.DB.prepare('SELECT * FROM kb_mobile_users WHERE login=?').bind(login).first<User>();
      if(path.endsWith('/register')){
        if(user)return json({error:'Account unavailable. Sign in if you already registered.'},409);
        const id=crypto.randomUUID(), password_hash=await hashPassword(pw);
        const insert=await env.DB.prepare('INSERT OR IGNORE INTO kb_mobile_users(id,login,password_hash,created) VALUES(?,?,?,?)').bind(id,login,password_hash,Date.now()).run();
        if(insert.meta?.changes!==1)return json({error:'Account unavailable.'},409);
        user={id,login,password_hash};
      }else if(!user||!await verifyPassword(pw,user.password_hash))return json({error:'Invalid account or password.'},401);
      const token='kb_cust_'+randomHex(32);
      await env.DB.batch([env.DB.prepare('DELETE FROM kb_mobile_sessions WHERE expires<=?').bind(Date.now()),env.DB.prepare('INSERT INTO kb_mobile_sessions(token_hash,user_id,expires) VALUES(?,?,?)').bind(await hash(token),user!.id,Date.now()+30*DAY)]);
      return json({token,user:{id:user!.id,login:user!.login}},201);
    }
    const user=await auth(env,req);
    if(!user)return json({error:'Sign in again.'},401);
    if(method==='GET'&&path==='/api/mobile/session')return json({user:{id:user.id,login:user.login}});
    if(method==='POST'&&path==='/api/mobile/logout'){await env.DB.prepare('DELETE FROM kb_mobile_sessions WHERE token_hash=?').bind(user.digest).run();return json({ok:true})}
    if(method==='GET'&&path==='/api/mobile/bootstrap'){url.pathname='/api/public/bootstrap';return existing(new Request(url,{method:'GET'}),env)}
    if(method==='POST'&&path==='/api/mobile/orders'){
      // Bound authenticated uploads to the existing small-file order API.
      if(!await rate(env,'order:'+user.id,20))return json({error:'Order limit reached; try again in 15 minutes.'},429);
      const requestId=req.headers.get('X-Request-ID')||'';
      if(!/^[a-zA-Z0-9_-]{16,80}$/.test(requestId))return json({error:'Request ID required.'},400);
      const len=Number(req.headers.get('Content-Length')||0);
      if(!Number.isFinite(len)||len<=0||len>MAX_FILE+65536)return json({error:'File exceeds the 10 MB mobile limit.'},413);
      const form=await req.formData(); const file=form.get('files');
      if(!(file instanceof File)||form.getAll('files').length!==1||!validUpload(file)||!await actualFileType(file))return json({error:'Select one supported PDF or image up to 10 MB.'},400);
      const metadata=JSON.parse(String(form.get('metadata')||'{}')) as Record<string,unknown>;
      const items=metadata.items as Array<Record<string,unknown>>|undefined;
      if(!Array.isArray(items)||items.length!==1||items[0].stagedUploadId||!items[0].settings)return json({error:'Invalid document settings.'},400);
      // Do not let a modified mobile client understate the number of PDF pages.
      try {
        const pages=file.type==='application/pdf'?(await PDFDocument.load(await file.arrayBuffer())).getPageCount():1;
        if(pages<1||pages>2000)return json({error:'PDF exceeds 2,000 pages.'},400);
        items[0].totalPages=pages;
      } catch { return json({error:'PDF cannot be read. Encrypted or malformed PDFs are not accepted for printing.'},400); }
      const existingOrder=await env.DB.prepare('SELECT order_id FROM kb_mobile_orders WHERE user_id=? AND request_id=?').bind(user.id,requestId).first<{order_id:string|null}>();
      if(existingOrder?.order_id){url.pathname='/api/orders/track';url.searchParams.set('orderId',existingOrder.order_id);return existing(new Request(url),env)}
      if(existingOrder)return json({error:'An earlier submission is unresolved. Do not pay or resubmit until reviewed.'},409);
      const reservation=await env.DB.prepare('INSERT OR IGNORE INTO kb_mobile_orders(user_id,request_id,created) VALUES(?,?,?)').bind(user.id,requestId,Date.now()).run();
      if(reservation.meta?.changes!==1)return json({error:'Order submission already in progress.'},409);
      form.set('metadata',JSON.stringify({...metadata,customerName:'Mobile customer',customerEmail:'',customerPhone:'',items}));
      url.pathname='/api/orders';const result=await existing(new Request(url,{method:'POST',body:form}),env);
      if(result.ok){
        const data=await result.clone().json() as {order?:{id?:string}};
        if(!data.order?.id)return json({error:'Order outcome uncertain. Contact shop before resubmitting.'},502);
        await env.DB.prepare('UPDATE kb_mobile_orders SET order_id=? WHERE user_id=? AND request_id=?').bind(data.order.id,user.id,requestId).run();
      }else if(result.status<500){await env.DB.prepare('DELETE FROM kb_mobile_orders WHERE user_id=? AND request_id=? AND order_id IS NULL').bind(user.id,requestId).run()}
      return result;
    }
    const submission=path.match(/^\/api\/mobile\/submissions\/([a-zA-Z0-9_-]{16,80})$/);
    if(method==='GET'&&submission){
      const row=await env.DB.prepare('SELECT order_id FROM kb_mobile_orders WHERE user_id=? AND request_id=?').bind(user.id,submission[1]).first<{order_id:string|null}>();
      if(!row?.order_id)return json({error:'Submission not confirmed. Do not pay or resubmit.'},409);
      url.pathname='/api/orders/track';url.searchParams.set('orderId',row.order_id);return existing(new Request(url),env);
    }
    const orderMatch=path.match(/^\/api\/mobile\/orders\/([A-Za-z0-9-]+)$/);
    if(method==='GET'&&orderMatch){
      const orderId=orderMatch[1];
      if(!await env.DB.prepare('SELECT order_id FROM kb_mobile_orders WHERE user_id=? AND order_id=?').bind(user.id,orderId).first())return json({error:'Order not found.'},404);
      url.pathname='/api/orders/track';url.searchParams.set('orderId',orderId);return existing(new Request(url),env);
    }
    if(path==='/api/mobile/cloud'&&method==='GET'){
      const rows=await env.DB.prepare('SELECT id,name,mime,bytes,created FROM kb_mobile_cloud WHERE user_id=? AND drive_id IS NOT NULL ORDER BY created DESC').bind(user.id).all();
      return json({documents:rows.results});
    }
    if(path==='/api/mobile/cloud'&&method==='POST'){
      if(!await rate(env,'cloud:'+user.id,20))return json({error:'Upload limit reached.'},429);
      if(!(Number(req.headers.get('Content-Length'))>0)||Number(req.headers.get('Content-Length'))>MAX_FILE+65536)return json({error:'File too large.'},413);
      const file=(await req.formData()).get('file');
      if(!(file instanceof File)||!validUpload(file)||!await actualFileType(file))return json({error:'Select a PDF or supported image up to 10 MB.'},400);
      const id=crypto.randomUUID();
      const name=file.name.replace(/[\x00-\x1f]/g,'').slice(0,160);
      // Atomic reservation counts in-flight files towards quota.
      const reserved=await env.DB.prepare('INSERT INTO kb_mobile_cloud(id,user_id,name,mime,bytes,created) SELECT ?,?,?,?,?,? WHERE (SELECT COALESCE(SUM(bytes),0) FROM kb_mobile_cloud WHERE user_id=?)+?<=?').bind(id,user.id,name,file.type,file.size,Date.now(),user.id,file.size,MAX_CLOUD).run();
      if(reserved.meta?.changes!==1)return json({error:'Cloud quota reached.'},409);
      let driveId:string|undefined;
      try{
        driveId=(await uploadSmallFileToDrive(env,{fileName:'mobile-'+id+'-'+name,mimeType:file.type,bytes:new Uint8Array(await file.arrayBuffer())})).driveFileId;
        await env.DB.prepare('UPDATE kb_mobile_cloud SET drive_id=? WHERE id=? AND user_id=?').bind(driveId,id,user.id).run();
      }catch(e){if(!driveId||await deleteFileFromDrive(env,driveId))await env.DB.prepare('DELETE FROM kb_mobile_cloud WHERE id=? AND user_id=?').bind(id,user.id).run();throw e}
      return json({id,name,mime:file.type,bytes:file.size},201);
    }
    const cloudMatch=path.match(/^\/api\/mobile\/cloud\/([a-f0-9-]{36})$/);
    if(cloudMatch){
      const id=cloudMatch[1], item=await env.DB.prepare('SELECT drive_id,name,mime FROM kb_mobile_cloud WHERE id=? AND user_id=? AND drive_id IS NOT NULL').bind(id,user.id).first<{drive_id:string;name:string;mime:string}>();
      if(!item)return json({error:'Document not found.'},404);
      if(method==='GET'){const data=await downloadFileFromDrive(env,item.drive_id);return new Response(data.body,{headers:{'Content-Type':item.mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})}
      if(method==='DELETE'){
        if(!await deleteFileFromDrive(env,item.drive_id))return json({error:'Storage deletion failed. Try again.'},503);
        await env.DB.prepare('DELETE FROM kb_mobile_cloud WHERE id=? AND user_id=?').bind(id,user.id).run();
        return json({ok:true});
      }
    }
    return json({error:'Mobile endpoint not found.'},404);
  }catch{ return json({error:'Mobile service unavailable. Do not repeat an uncertain order or payment.'},503); }
}
