import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import worker from '../worker/index.ts';
import { ensureSeeded, findOrderById, saveOrder, atomicClaimOrder } from '../worker/d1Store.ts';
import { cleanupTerminalOrders, digest } from '../worker/productionFeatures.ts';
import { generateOrderId } from '../worker/crypto.ts';
import { nativeClaimAllowed, nativeReleaseEnabled } from '../worker/nativeRelease.ts';
const sql=new DatabaseSync(':memory:');
sql.exec(readFileSync(new URL('../migrations/0001_init.sql',import.meta.url),'utf8'));
class Statement{
  constructor(query,args=[]){this.query=query;this.args=args;}
  bind(...args){return new Statement(this.query,args)}
  async first(col){const r=sql.prepare(this.query).get(...this.args);return col?r?.[col]??null:r??null}
  async all(){return {results:sql.prepare(this.query).all(...this.args)}}
  async run(){return {success:true,meta:{changes:Number(sql.prepare(this.query).run(...this.args).changes)}}}
}
const db={prepare:q=>new Statement(q),exec:q=>sql.exec(q),batch:async stmts=>{sql.exec('BEGIN');try{const result=[];for(const s of stmts)result.push(await s.run());sql.exec('COMMIT');return result}catch(e){sql.exec('ROLLBACK');throw e}}};
const original='Local-Test-Password-'+randomBytes(16).toString('hex');
const env={DB:db,SESSION_SECRET:randomBytes(32).toString('hex'),ADMIN_PASSCODE:original,APP_URL:'https://kb-smart-print.pages.dev'};
await ensureSeeded(db,env);
const call=async(path,body,token,method=body===undefined?'GET':'POST')=>{
  const r=await worker.fetch(new Request('https://unit.test'+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})}),env,{waitUntil(){}});
  return {status:r.status,body:await r.json()};
};
const login=await call('/api/auth/login',{username:'owner',password:original});
assert.equal(login.status,200,JSON.stringify(login.body));let token=login.body.token;
const getQr=()=>call('/api/public/branch-qr?branch=KB-MAIN');
const qr=await getQr();assert.equal(qr.status,200,JSON.stringify(qr.body));assert.equal(qr.body.period,'weekly');
let updated=await call('/api/admin/branches/'+qr.body.branchId+'/qr',{period:'monthly'},token,'PUT');
assert.equal(updated.status,200,JSON.stringify(updated.body));
assert.equal((await call('/api/public/branch-qr?branch=KB-MAIN&token='+encodeURIComponent(qr.body.token))).body.valid,false);
assert.equal((await call('/api/public/branch-qr?branch=KB-MAIN&token='+encodeURIComponent(updated.body.token))).body.valid,true);
const cancelKey=randomBytes(32).toString('hex');
const ids=new Set(Array.from({length:1000},generateOrderId));assert.equal(ids.size,1000);
const orderFixture=async(status='AWAITING_PAYMENT',age=0)=>{const now=new Date(Date.now()-age).toISOString();const order={id:generateOrderId(),branchId:qr.body.branchId,branchName:'Test Branch',customerName:'Local Fixture',customerPhone:'',customerEmail:'',paymentStatus:status==='COMPLETED'?'VERIFIED':'AWAITING_PAYMENT',printStatus:status,totalAmount:8,activeClaimToken:null,claimedAt:null,printAttempts:0,maxPrintAttempts:3,createdAt:now,updatedAt:now,completedAt:status==='COMPLETED'?now:null,documents:[],payment:{},auditLog:[],customerCancelHash:await digest(cancelKey)};await saveOrder(db,order);return order};
const first=await orderFixture();
assert.equal((await call('/api/orders/'+first.id+'/cancel',{cancelKey:'invalid'})).status,403);
assert.equal((await call('/api/orders/'+first.id+'/cancel',{cancelKey})).status,200);
assert.equal((await call('/api/admin/orders/'+first.id+'/approve-print',{paymentConfirmed:true},token)).status,409);
const second=await orderFixture();
const staged=await findOrderById(db,second.id);staged.documents=[{storedFileName:'synthetic-drive-id'}];await saveOrder(db,staged);
assert.equal((await call('/api/admin/orders/'+second.id+'/approve-print',{},token)).status,400);
assert.equal((await call('/api/admin/orders/'+second.id+'/approve-print',{paymentConfirmed:true},token)).status,200);
const approved=await findOrderById(db,second.id);assert.equal(approved.paymentStatus,'VERIFIED');
approved.printStatus='QUEUED';await saveOrder(db,approved);
const claim=await findOrderById(db,second.id),stale=await findOrderById(db,second.id);
claim.printStatus='PRINTING';claim.printAttempts=1;claim.activeClaimToken='claim';claim.claimedAt=new Date().toISOString();
assert.equal(await atomicClaimOrder(db,claim,'claim'),true);
stale.printStatus='CANCELLED';await assert.rejects(saveOrder(db,stale));
assert.equal((await call('/api/orders/'+second.id+'/cancel',{cancelKey})).status,409);
const agentKey=sql.prepare("SELECT agent_key FROM branches WHERE id=?").get(qr.body.branchId).agent_key;
const renew=async(claimToken,key=agentKey)=>{const r=await worker.fetch(new Request('https://unit.test/api/agent/jobs/'+second.id+'/renew',{method:'POST',headers:{'Content-Type':'application/json','X-Agent-Key':key,'X-Branch-Id':qr.body.branchId},body:JSON.stringify({claimToken})}),env,{waitUntil(){}});return {status:r.status,body:await r.json()}};
assert.equal((await renew('claim','wrong-key')).status,403);
assert.equal((await renew('wrong-claim')).status,403);
const renewed=await renew('claim');assert.equal(renewed.status,200,JSON.stringify(renewed.body));assert.equal(renewed.body.ok,true);
const current=await findOrderById(db,second.id);assert.equal(current.printAttempts,1);assert.equal(current.activeClaimToken,'claim');
current.claimedAt=new Date(Date.now()-6*60000).toISOString();await saveOrder(db,current);
assert.equal((await renew('claim')).status,409);
const manual=await orderFixture();const manualOrder=await findOrderById(db,manual.id);manualOrder.paymentStatus='VERIFIED';manualOrder.printStatus='QUEUED';await saveOrder(db,manualOrder);
const counter=body=>call('/api/admin/orders/'+manual.id+'/mark-counter-completed',body,token);
assert.equal((await counter({physicalOutputConfirmed:true})).status,409);
manualOrder.printStatus='FAILED';await saveOrder(db,manualOrder);
assert.equal((await counter({})).status,409);
assert.equal((await counter({physicalOutputConfirmed:true})).status,200);

const old=await orderFixture('COMPLETED',49*3600000),recent=await orderFixture('CANCELLED',47*3600000);
const staleOld=await findOrderById(db,old.id);
assert.equal((await cleanupTerminalOrders(env)).deletedOrders,1);
assert.equal(await findOrderById(db,old.id),null);assert.ok(await findOrderById(db,recent.id));
await assert.rejects(saveOrder(db,staleOld));
const newPassword='New-Local-Password-'+randomBytes(12).toString('hex');
const change=await call('/api/admin/security/change-password',{currentPassword:original,newPassword},token);
assert.equal(change.status,200,JSON.stringify(change.body));
assert.equal((await call('/api/auth/login',{username:'owner',password:original})).status,401);
assert.equal((await call('/api/admin/overview',undefined,token)).status,401);
const newLogin=await call('/api/auth/login',{username:'owner',password:newPassword});assert.equal(newLogin.status,200);
const next='Reset-Local-Password-'+randomBytes(12).toString('hex');
const reset=await call('/api/auth/reset-password',{username:'owner',recoveryKey:change.body.recoveryKey,newPassword:next});
assert.equal(reset.status,200,JSON.stringify(reset.body));
assert.equal((await call('/api/auth/reset-password',{username:'owner',recoveryKey:change.body.recoveryKey,newPassword:newPassword})).status,401);
assert.equal((await call('/api/auth/login',{username:'owner',password:next})).status,200);
assert.equal(nativeReleaseEnabled('true','["branch-main"]','branch-main'),true);
assert.equal(nativeReleaseEnabled('true','["*"]','branch-main'),false);
assert.equal(nativeClaimAllowed(3,false),false);
console.log('Passed: order IDs, QR rotation, authorization, approval, cancellation, atomic claim, 48-hour retention, password change/reset, native release gates.');
