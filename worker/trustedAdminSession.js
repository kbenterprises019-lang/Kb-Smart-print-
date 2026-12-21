// Production Worker trusted-device session helper, deployed by wrapping the
// existing release's fetch function (keeps its approved installer and live settings).
// Hook: worker.fetch = wrapTrustedAdminFetch(worker.fetch.bind(worker), {
// getEffectiveSessionSecret, computeHmacHex, safeCompareSecret, signSessionToken,
// verifySessionToken, findStaffById, toPublicStaff });
/* Opt-in trusted-device login. The 30-day credential stays in an HttpOnly cookie;
 * short signed access tokens are bound to the revocable database record. */
export function wrapTrustedAdminFetch(originalFetch, deps) {
  const origin = 'https://kb-smart-print.pages.dev';
  const cookieName = '__Host-kb_admin_device';
  const ttl = 30 * 24 * 60 * 60;
  const route = '/api/auth/trusted-session';
  const table = 'kb_trusted_admin_sessions';
  const clearCookie = cookieName + '=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Strict';
  const response = (body, status=200, cookie) => {
    const headers = {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff'};
    if (cookie) headers['Set-Cookie'] = cookie;
    return new Response(JSON.stringify(body), {status, headers});
  };
  const secret = env => deps.getEffectiveSessionSecret(env);
  const mac = (text, env) => deps.computeHmacHex(new TextEncoder().encode(text), secret(env));
  const random = bytes => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), b=>b.toString(16).padStart(2,'0')).join('');
  const readCookie = request => {
    const raw = (request.headers.get('Cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(cookieName+'='))?.slice(cookieName.length+1)||'';
    return /^[a-f0-9]{32}\.[a-f0-9]{64}$/.test(raw) ? raw : null;
  };
  async function profile(env, staffId, username) {
    if (staffId === 'env-owner') {
      if(deps.sessionCurrent && !await deps.sessionCurrent(env,{staffId:'env-owner',username,role:'owner',branchIds:['*']}))return null;
      const pass = (env.ADMIN_PASSCODE||'').trim();
      if (!pass || !['owner','admin'].includes(username)) return null;
      const admin = {id:'env-owner', username, fullName:'KB Smart Print Owner',role:'owner',branchIds:['*'],isActive:true,createdAt:'',lastLoginAt:null};
      return {admin,tag:await mac('env-owner:'+pass,env)};
    }
    const member = await deps.findStaffById(env.DB,staffId);
    if (!member || !member.isActive || member.username !== username || !['owner','manager','operator'].includes(member.role)) return null;
    return {admin:deps.toPublicStaff(member),tag:await mac('member:'+member.passwordHash,env)};
  }
  async function createTable(env) {
    await env.DB.prepare('CREATE TABLE IF NOT EXISTS '+table+' (session_id TEXT PRIMARY KEY, secret_hash TEXT NOT NULL, staff_id TEXT NOT NULL, username TEXT NOT NULL, credential_tag TEXT NOT NULL, expires_at INTEGER NOT NULL)').run();
  }
  async function getRow(env,id) {
    return env.DB.prepare('SELECT session_id,secret_hash,staff_id,username,credential_tag,expires_at FROM '+table+' WHERE session_id = ? AND expires_at > ?').bind(id,Date.now()).first();
  }
  async function verifiedProfile(env,row) {
    if (!row) return null;
    const p = await profile(env,row.staff_id,row.username);
    return p && deps.safeCompareSecret(p.tag,row.credential_tag) ? p : null;
  }
  async function accessToken(env,p,id) {
    const a=p.admin;
    return deps.signSessionToken({staffId:a.id,username:a.username,fullName:a.fullName,role:a.role,branchIds:a.branchIds,kbTrustedSession:id},secret(env));
  }
  async function readSession(env,raw) {
    if (!raw) return null;
    const [id,credential]=raw.split('.');
    const row=await getRow(env,id);
    if (!row || !deps.safeCompareSecret(row.secret_hash,await mac('cookie:'+credential,env))) return null;
    const p=await verifiedProfile(env,row);
    return p ? {id,p} : null;
  }
  return async function trustedFetch(request,env,ctx) {
    const url=new URL(request.url);
    if (url.pathname===route) {
      if (request.headers.get('Origin')!==origin || request.headers.get('X-KB-Admin-Session')!=='1')
        return response({error:'Trusted-device endpoint requires the shop website.'},403);
      if (request.method==='GET') return response({supported:(env.SESSION_SECRET||'').trim().length>=16});
      if (request.method!=='POST') return response({error:'Method not allowed.'},405);
      if ((env.SESSION_SECRET||'').trim().length<16) return response({error:'Trusted-device login is not available.'},503);
      try {
        const body=await request.json();
        const old=readCookie(request);
        if (body.action==='login') {
          // Use the original login, including all its credential and staff checks.
          const loginUrl=new URL('/api/auth/login',url);
          const login=await originalFetch(new Request(loginUrl,{method:'POST',headers:{'Content-Type':'application/json','Origin':origin},body:JSON.stringify({username:body.username,password:body.password})}),env,ctx);
          if (!login.ok) return response({error:'Invalid username or password.'},login.status);
          const result=await login.json();
          const signed=await deps.verifySessionToken(result.token,secret(env));
          if (!signed) return response({error:'Unable to establish session.'},401);
          const p=await profile(env,signed.staffId,signed.username);
          if (!p) return response({error:'Account is no longer active.'},401);
          await createTable(env);
          if(old) {
            const previous=await readSession(env,old);
            if(previous) await env.DB.prepare('DELETE FROM '+table+' WHERE session_id=?').bind(previous.id).run();
          }
          await env.DB.prepare('DELETE FROM '+table+' WHERE expires_at <= ?').bind(Date.now()).run();
          const id=random(16),credential=random(32);
          await env.DB.prepare('INSERT INTO '+table+' (session_id,secret_hash,staff_id,username,credential_tag,expires_at) VALUES (?,?,?,?,?,?)').bind(id,await mac('cookie:'+credential,env),signed.staffId,signed.username,p.tag,Date.now()+ttl*1000).run();
          return response({token:await accessToken(env,p,id),admin:p.admin,remembered:true},200,cookieName+'='+id+'.'+credential+'; Path=/; Max-Age='+ttl+'; Secure; HttpOnly; SameSite=Strict');
        }
        if (body.action==='restore' || body.action==='logout') {
          const found=old ? await readSession(env,old) : null;
          if (body.action==='logout') {
            if(found) await env.DB.prepare('DELETE FROM '+table+' WHERE session_id=?').bind(found.id).run();
            return response({ok:true},200,clearCookie);
          }
          if (!found) return response({error:'Trusted session expired. Please sign in.'},401,clearCookie);
          return response({token:await accessToken(env,found.p,found.id),admin:found.p.admin,remembered:true});
        }
        return response({error:'Invalid action.'},400);
      } catch {
        return response({error:'Could not access the trusted-device session. Try again or sign in without remembering this device.'},503);
      }
    }
    // A remembered access token stops working immediately when its record is
    // revoked, expires, or the staff password/permissions change.
    if (url.pathname.startsWith('/api/admin/') || url.pathname==='/api/auth/status') {
      const header=request.headers.get('Authorization')||'';
      if(header.startsWith('Bearer ')) {
        const claims=await deps.verifySessionToken(header.slice(7).trim(),secret(env));
        if(claims?.kbTrustedSession) {
          try {
            const row=await getRow(env,claims.kbTrustedSession);
            const p=await verifiedProfile(env,row);
            if(!p || p.admin.id!==claims.staffId || p.admin.username!==claims.username ||
               p.admin.role!==claims.role || JSON.stringify(p.admin.branchIds)!==JSON.stringify(claims.branchIds)) {
              const denied=response({error:'Trusted-device session expired or revoked.'},401);
              denied.headers.set('Access-Control-Allow-Origin',origin);
              return denied;
            }
          }catch {
            const failed=response({error:'Trusted session unavailable. Try again.'},503);
            failed.headers.set('Access-Control-Allow-Origin',origin);
            return failed;
          }
        }
      }
    }
    return originalFetch(request,env,ctx);
  };
}
