import type { WorkerEnv, SessionPayload } from './types.ts';
import type { PrintOrder, PromotionBanner } from '../src/shared/types.ts';
import { computeHmacHex, getEffectiveSessionSecret, hashPassword, randomHex, safeCompareSecret, verifyPassword } from './crypto.ts';
import { findBranchByIdOrCode, findOrderById, findStaffById, findStaffByUsername, listPromotions, saveOrder, upsertPromotion } from './d1Store.ts';
import { deleteFileFromDrive, downloadFileFromDrive, uploadSmallFileToDrive } from './driveStorage.ts';

const bytes = (s: string) => new TextEncoder().encode(s);
export const digest = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes(s))), b => b.toString(16).padStart(2,'0')).join('');
const json = (body: unknown, status=200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff' } });
export const canCancel = (o: PrintOrder) => ['AWAITING_PAYMENT','QUEUED','QUEUED_AGENT_OFFLINE','FAILED'].includes(o.printStatus) && !o.activeClaimToken && o.printAttempts===0;
const inBranch = (a: SessionPayload, id: string) => a.role==='owner' || a.branchIds.includes('*') || a.branchIds.includes(id);
type Auth = (request: Request, env: WorkerEnv, roles?: ('owner'|'manager'|'operator')[]) => Promise<{admin?:SessionPayload;error?:Response}>;
const DDL = [
  'CREATE TABLE IF NOT EXISTS kb_branch_qr (branch_id TEXT PRIMARY KEY, period TEXT NOT NULL, generation TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS kb_recovery (staff_id TEXT PRIMARY KEY, key_hash TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS kb_security_epoch (staff_id TEXT PRIMARY KEY, changed_at INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS kb_promo_media (id TEXT PRIMARY KEY, drive_id TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS kb_reset_attempts (rate_key TEXT PRIMARY KEY, attempts INTEGER NOT NULL, window INTEGER NOT NULL)'
];
let schemaReady = new WeakSet<object>();
export async function ensureProductionSchema(env: WorkerEnv) {
  if(schemaReady.has(env.DB)) return;
  await env.DB.batch(DDL.map(sql=>env.DB.prepare(sql)));
  schemaReady.add(env.DB);
}
export async function sessionCurrent(env: WorkerEnv, session: SessionPayload): Promise<boolean> {
  await ensureProductionSchema(env);
  const changed=await env.DB.prepare('SELECT changed_at FROM kb_security_epoch WHERE staff_id=?').bind(session.staffId).first<{changed_at:number}>();
  if(changed && (!session.iat || session.iat<=changed.changed_at)) return false;
  if(session.staffId==='env-owner') return !await env.DB.prepare("SELECT changed_at FROM kb_security_epoch WHERE staff_id='env-owner'").first();
  const staff=await findStaffById(env.DB,session.staffId);
  return Boolean(staff?.isActive && staff.username===session.username && staff.role===session.role && JSON.stringify(staff.branchIds)===JSON.stringify(session.branchIds));
}
function periodBounds(period:string, now=Date.now()) {
  const d=new Date(now);
  if(period==='monthly') return {start:Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),1),end:Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1)};
  const day=Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate());
  const start=day-((d.getUTCDay()+6)%7)*86400000;
  return {start,end:start+7*86400000};
}
async function branchQr(env:WorkerEnv, id:string) {
  await ensureProductionSchema(env);
  const row=await env.DB.prepare('SELECT period,generation FROM kb_branch_qr WHERE branch_id=?').bind(id).first<{period:string;generation:string}>();
  const period=row?.period || 'weekly', generation=row?.generation||'initial';
  const {start,end}=periodBounds(period);
  const signature=await computeHmacHex(bytes('counter-qr:'+id+':'+period+':'+generation+':'+start),getEffectiveSessionSecret(env));
  return {period,token:start+'.'+signature,expiresAt:new Date(end).toISOString()};
}
export async function validateBranchQr(env:WorkerEnv,id:string,token:string) {
  if(!env.SESSION_SECRET || env.SESSION_SECRET.trim().length<16) return false;
  const qr=await branchQr(env,id);
  return safeCompareSecret(qr.token,token);
}
function isMedia(bytes:Uint8Array,mime:string) {
  const head = (s:string, at=0) => [...s].every((v,i)=>bytes[at+i]===v.charCodeAt(0));
  if(mime==='image/jpeg') return bytes[0]===255 && bytes[1]===216 && bytes[2]===255;
  if(mime==='image/png') return bytes[0]===137 && head('PNG',1);
  if(mime==='image/gif') return head('GIF87a')||head('GIF89a');
  if(mime==='image/webp') return head('RIFF')&&head('WEBP',8);
  if(mime==='video/mp4') return head('ftyp',4);
  if(mime==='video/webm') return bytes[0]===0x1a&&bytes[1]===0x45&&bytes[2]===0xdf&&bytes[3]===0xa3;
  return false;
}
export async function cleanupTerminalOrders(env:WorkerEnv) {
  await ensureProductionSchema(env);
  const cutoff=new Date(Date.now()-48*3600000).toISOString();
  const {results}=await env.DB.prepare("SELECT id,order_json FROM orders WHERE print_status IN ('COMPLETED','CANCELLED','REFUNDED') AND COALESCE(CASE WHEN print_status='COMPLETED' THEN completed_at END,updated_at) <= ? AND active_claim_token IS NULL LIMIT 100").bind(cutoff).all<{id:string;order_json:string}>();
  let deletedFiles=0,deletedOrders=0;
  for(const row of results) {
    const order=JSON.parse(row.order_json) as PrintOrder;
    let ok=true;
    for(const doc of order.documents) if(doc.storedFileName) {
      if(await deleteFileFromDrive(env,doc.storedFileName)) deletedFiles++; else ok=false;
    }
    if(!ok) continue; // retain metadata so next scheduled run can retry safely
    const result=await env.DB.prepare('DELETE FROM orders WHERE id=? AND order_json=?').bind(row.id,row.order_json).run();
    if(result.meta?.changes) deletedOrders++;
  }
  // Old configuration snapshots may contain copies of customer records in any lifecycle state.
  const {results: backups}=await env.DB.prepare('SELECT id,snapshot_json FROM backups').all<{id:string;snapshot_json:string}>();
  for(const row of backups) {
    const snap=JSON.parse(row.snapshot_json);
    if(!Array.isArray(snap.orders)||!snap.orders.length) continue;
    snap.orders=[];
    const serialized=JSON.stringify(snap);
    await env.DB.prepare('UPDATE backups SET snapshot_json=?,size_bytes=? WHERE id=? AND snapshot_json=?').bind(serialized,bytes(serialized).length,row.id,row.snapshot_json).run();
  }
  await env.DB.prepare('DELETE FROM kb_reset_attempts WHERE window < ?').bind(Math.floor(Date.now()/900000)-1).run();
  return {deletedFiles,deletedOrders};
}

export async function handleProductionFeature(request:Request,env:WorkerEnv,requireAdmin:Auth):Promise<Response|null> {
  const url=new URL(request.url),path=url.pathname,method=request.method;
  if(!/^\/api\/(?:public\/branch-qr|public\/promotion-media\/|admin\/promotion-upload|admin\/branches\/[^/]+\/qr|(?:admin\/)?orders\/[^/]+\/(?:cancel|approve-print)|admin\/security\/|auth\/reset-password)/.test(path)) return null;
  await ensureProductionSchema(env);
  const parse=async()=>{try{return await request.json() as Record<string,unknown>}catch{return {}}};
  let m:RegExpMatchArray|null;
  if(path==='/api/public/branch-qr'&&method==='GET') {
    if(!env.SESSION_SECRET||env.SESSION_SECRET.trim().length<16) return json({error:'QR rotation is not configured.'},503);
    const branch=await findBranchByIdOrCode(env.DB,url.searchParams.get('branch')||'');
    if(!branch?.isActive)return json({error:'Branch unavailable.'},404);
    const supplied=url.searchParams.get('token');
    if(supplied!==null)return json({valid:await validateBranchQr(env,branch.id,supplied),branchId:branch.id});
    return json({branchId:branch.id,code:branch.code,...await branchQr(env,branch.id)});
  }
  if((m=path.match(/^\/api\/admin\/branches\/([^/]+)\/qr$/))&&method==='PUT') {
    const {admin,error}=await requireAdmin(request,env,['owner']);if(!admin)return error!;
    const branch=await findBranchByIdOrCode(env.DB,decodeURIComponent(m[1]));if(!branch)return json({error:'Branch not found.'},404);
    const body=await parse(),period=body.period;
    if(period!=='weekly'&&period!=='monthly')return json({error:'Choose weekly or monthly.'},400);
    await env.DB.prepare('INSERT INTO kb_branch_qr(branch_id,period,generation) VALUES(?,?,?) ON CONFLICT(branch_id) DO UPDATE SET period=excluded.period,generation=excluded.generation').bind(branch.id,period,randomHex(16)).run();
    return json(await branchQr(env,branch.id));
  }
  if((m=path.match(/^\/api\/public\/promotion-media\/([a-f0-9]{32})$/))&&['GET','HEAD'].includes(method)) {
    const id=m[1];
    const row=await env.DB.prepare("SELECT m.drive_id,m.mime,m.size FROM kb_promo_media m JOIN promotions p ON p.id=m.id WHERE m.id=? AND p.is_active=1").bind(id).first<{drive_id:string;mime:string;size:number}>();
    if(!row)return json({error:'Promotion not found.'},404);
    const range=request.headers.get('Range');
    if(range&&!/^bytes=\d*-\d*$/.test(range))return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+row.size}});
    const upstream=await downloadFileFromDrive(env,row.drive_id,range||undefined);
    const headers=new Headers({'Content-Type':row.mime,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Disposition':'inline','Accept-Ranges':'bytes'});
    for(const key of ['Content-Length','Content-Range']) {const v=upstream.headers.get(key);if(v)headers.set(key,v)}
    return new Response(method==='HEAD'?null:upstream.body,{status:upstream.status,headers});
  }
  if(path==='/api/admin/promotion-upload'&&method==='POST') {
    const {admin,error}=await requireAdmin(request,env,['owner','manager']);if(!admin)return error!;
    if(Number(request.headers.get('Content-Length')||0)>26*1024*1024)return json({error:'Promotion media must be 25 MB or smaller.'},413);
    const form=await request.formData(), file=form.get('media'), title=String(form.get('title')||'').trim().slice(0,120);
    if(!title)return json({error:'Promotion title is required.'},400);
    if(file!==null && (!(file instanceof File)||file.size===0||file.size>25*1024*1024||!isMedia(new Uint8Array(await file.slice(0,32).arrayBuffer()),file.type)))return json({error:'Choose a valid JPG, PNG, WEBP, GIF, MP4 or WEBM file (maximum 25 MB).'},400);
    const id=randomHex(16),mediaType=file instanceof File?(file.type.startsWith('video/')?'video':'image'):'announcement';
    const code=String(form.get('discountCode')||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,20);
    const discount=Number(form.get('discountPercent')||0);
    const existing=await listPromotions(env.DB,false);
    const promo:PromotionBanner={id,title,subtitle:String(form.get('subtitle')||'').trim().slice(0,260),mediaType,mediaUrl:file instanceof File?'/api/public/promotion-media/'+id:'',discountCode:code,discountPercent:code&&Number.isFinite(discount)?Math.max(0,Math.min(50,discount)):0,ctaLabel:'Start Printing',isActive:true,displayOrder:existing.length+1,createdAt:new Date().toISOString()};
    let driveId:string|undefined;
    try {
      if(file instanceof File) {
        driveId=(await uploadSmallFileToDrive(env,{fileName:'kb-promotion-'+id,mimeType:file.type,bytes:new Uint8Array(await file.arrayBuffer())})).driveFileId;
        await env.DB.prepare('INSERT INTO kb_promo_media(id,drive_id,mime,size) VALUES(?,?,?,?)').bind(id,driveId,file.type,file.size).run();
      }
      await upsertPromotion(env.DB,promo);return json({promotion:promo},201);
    }catch(e){if(driveId)await deleteFileFromDrive(env,driveId);await env.DB.prepare('DELETE FROM kb_promo_media WHERE id=?').bind(id).run();throw e;}
  }
  if((m=path.match(/^\/api\/(admin\/)?orders\/([^/]+)\/(cancel|approve-print)$/))&&method==='POST') {
    const isAdmin=Boolean(m[1]),id=decodeURIComponent(m[2]),action=m[3],body=await parse();
    let admin:SessionPayload|undefined;
    if(isAdmin){const auth=await requireAdmin(request,env,['owner','manager']);if(!auth.admin)return auth.error!;admin=auth.admin}
    const order=await findOrderById(env.DB,id);
    if(!order)return json({error:'Order not found.'},404);
    if(admin&&!inBranch(admin,order.branchId))return json({error:'Not authorized for this branch.'},403);
    if(!admin && (action!=='cancel'||!order.customerCancelHash||!safeCompareSecret(await digest(String(body.cancelKey||'')),order.customerCancelHash)))return json({error:'Cancellation is permitted from the original ordering device.'},403);
    const now=new Date().toISOString(),actor=admin?admin.fullName:'Customer';
    if(action==='cancel') {
      if(order.printStatus==='CANCELLED')return json({ok:true});
      if(!canCancel(order))return json({error:'Printing has started or this order is no longer cancellable.'},409);
      order.printStatus='CANCELLED';order.updatedAt=now;
      order.auditLog.push({timestamp:now,actor,action:'ORDER_CANCELLED',note:order.paymentStatus==='VERIFIED'?'Paid cancellation: refund must be reconciled by the shop.':'Cancelled before printing.'});
    } else {
      if(!admin)return json({error:'Staff approval required.'},403);
      if(['QUEUED','QUEUED_AGENT_OFFLINE','PRINTING','COMPLETED'].includes(order.printStatus)&&order.paymentStatus==='VERIFIED')return json({ok:true,printStatus:order.printStatus});
      if(!canCancel(order)||!order.documents.every(d=>d.storedFileName&&!d.fileDeletedAt))return json({error:'Order cannot be released.'},409);
      if(order.paymentStatus!=='VERIFIED') {
        if(body.paymentConfirmed!==true||!['AWAITING_PAYMENT','SUBMITTED_PENDING_VERIFICATION'].includes(order.paymentStatus))return json({error:'Confirm the actual payment received before approval.'},400);
        order.paymentStatus='VERIFIED';order.payment.verifiedAt=now;order.payment.verifiedBy=actor;order.payment.verificationMethod='admin_bank_reconciliation';
        order.payment.verifiedBankUtr=null;
      }
      const branch=await findBranchByIdOrCode(env.DB,order.branchId);
      order.printStatus=branch?.agentStatus==='online'?'QUEUED':'QUEUED_AGENT_OFFLINE';order.updatedAt=now;
      order.auditLog.push({timestamp:now,actor,action:'APPROVE_AND_PRINT',note:'Authorized staff confirmed payment received and released the order to its branch printer queue.'});
    }
    try{await saveOrder(env.DB,order)}catch{return json({error:'Order changed while processing. Refresh before retrying.'},409)}
    return json({ok:true,printStatus:order.printStatus});
  }
  if(path==='/api/admin/security/recovery-key'&&method==='POST') {
    const {admin,error}=await requireAdmin(request,env);if(!admin)return error!;
    const body=await parse();
    if(admin.staffId==='env-owner')return json({error:'Change the owner password first to create a recoverable account.'},409);
    const staff=await findStaffById(env.DB,admin.staffId);
    if(!staff||!await verifyPassword(String(body.currentPassword||''),staff.passwordHash))return json({error:'Current password is incorrect.'},401);
    const key=randomHex(32);
    await env.DB.prepare('INSERT INTO kb_recovery(staff_id,key_hash) VALUES(?,?) ON CONFLICT(staff_id) DO UPDATE SET key_hash=excluded.key_hash').bind(staff.id,await digest(key)).run();
    return json({recoveryKey:key});
  }
  if(path==='/api/admin/security/change-password'&&method==='POST') {
    const {admin,error}=await requireAdmin(request,env);if(!admin)return error!;
    const body=await parse(),old=String(body.currentPassword||''),next=String(body.newPassword||'');
    if(next.length<12||next.length>128||next===old)return json({error:'Choose a different password of 12–128 characters.'},400);
    let staff=await findStaffById(env.DB,admin.staffId);
    const key=randomHex(32),timestamp=Date.now(),newHash=await hashPassword(next),keyHash=await digest(key);
    if(admin.staffId==='env-owner') {
      if(!safeCompareSecret(old,(env.ADMIN_PASSCODE||'').trim()))return json({error:'Current password is incorrect.'},401);
      if(await findStaffByUsername(env.DB,admin.username))return json({error:'An account with this username already exists. Use that account.'},409);
      const id=crypto.randomUUID();
      await env.DB.batch([
        env.DB.prepare('INSERT INTO staff(id,username,full_name,role,branch_ids_json,is_active,password_hash,created_at) VALUES(?,?,?,?,?,1,?,?)').bind(id,admin.username,admin.fullName,'owner','["*"]',newHash,new Date().toISOString()),
        env.DB.prepare('INSERT INTO kb_security_epoch(staff_id,changed_at) VALUES(?,?)').bind(admin.staffId,timestamp),
        env.DB.prepare('INSERT INTO kb_recovery(staff_id,key_hash) VALUES(?,?)').bind(id,keyHash)
      ]);
    } else {
      if(!staff||!await verifyPassword(old,staff.passwordHash))return json({error:'Current password is incorrect.'},401);
      const results=await env.DB.batch<{meta?:{changes?:number}}>([
        env.DB.prepare('UPDATE staff SET password_hash=? WHERE id=? AND password_hash=?').bind(newHash,staff.id,staff.passwordHash),
        env.DB.prepare('INSERT INTO kb_security_epoch(staff_id,changed_at) SELECT ?,? WHERE EXISTS(SELECT 1 FROM staff WHERE id=? AND password_hash=?) ON CONFLICT(staff_id) DO UPDATE SET changed_at=excluded.changed_at').bind(staff.id,timestamp,staff.id,newHash),
        env.DB.prepare('INSERT INTO kb_recovery(staff_id,key_hash) SELECT ?,? WHERE EXISTS(SELECT 1 FROM staff WHERE id=? AND password_hash=?) ON CONFLICT(staff_id) DO UPDATE SET key_hash=excluded.key_hash').bind(staff.id,keyHash,staff.id,newHash)
      ]);
      if(!results[0]?.meta?.changes)return json({error:'Password changed concurrently. Sign in again.'},409);
    }
    return json({ok:true,recoveryKey:key});
  }
  if(path==='/api/auth/reset-password'&&method==='POST') {
    const body=await parse(),username=String(body.username||'').trim().toLowerCase(),key=String(body.recoveryKey||'').trim().toLowerCase(),next=String(body.newPassword||'');
    if(!/^[a-f0-9]{64}$/.test(key)||next.length<12||next.length>128)return json({error:'Enter your recovery key and a new password of 12–128 characters.'},400);
    const bucket=Math.floor(Date.now()/900000),rateKey=await digest((request.headers.get('CF-Connecting-IP')||'unknown')+':'+username);
    await env.DB.prepare('INSERT INTO kb_reset_attempts(rate_key,attempts,window) VALUES(?,1,?) ON CONFLICT(rate_key) DO UPDATE SET attempts=CASE WHEN window=excluded.window THEN attempts+1 ELSE 1 END,window=excluded.window').bind(rateKey,bucket).run();
    const rate=await env.DB.prepare('SELECT attempts FROM kb_reset_attempts WHERE rate_key=?').bind(rateKey).first<{attempts:number}>();
    if((rate?.attempts||0)>5)return json({error:'Too many attempts. Try again in 15 minutes.'},429);
    const staff=await findStaffByUsername(env.DB,username),hash=await digest(key);
    if(!staff?.isActive)return json({error:'Invalid recovery credentials.'},401);
    const found=await env.DB.prepare('SELECT key_hash FROM kb_recovery WHERE staff_id=?').bind(staff.id).first<{key_hash:string}>();
    if(!found||!safeCompareSecret(found.key_hash,hash))return json({error:'Invalid recovery credentials.'},401);
    const newHash=await hashPassword(next), replacement=randomHex(32);
    const results=await env.DB.batch<{meta?:{changes?:number}}>([
      env.DB.prepare('UPDATE staff SET password_hash=? WHERE id=? AND EXISTS(SELECT 1 FROM kb_recovery WHERE staff_id=? AND key_hash=?)').bind(newHash,staff.id,staff.id,hash),
      env.DB.prepare('INSERT INTO kb_security_epoch(staff_id,changed_at) SELECT ?,? WHERE EXISTS(SELECT 1 FROM kb_recovery WHERE staff_id=? AND key_hash=?) ON CONFLICT(staff_id) DO UPDATE SET changed_at=excluded.changed_at').bind(staff.id,Date.now(),staff.id,hash),
      env.DB.prepare('UPDATE kb_recovery SET key_hash=? WHERE staff_id=? AND key_hash=?').bind(await digest(replacement),staff.id,hash)
    ]);
    if(!results[0]?.meta?.changes)return json({error:'Recovery key has already been used.'},409);
    return json({ok:true,recoveryKey:replacement});
  }
  return null;
}
