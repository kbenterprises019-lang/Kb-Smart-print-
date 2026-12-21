import React,{useState} from 'react';
import {apiUrl,safeReadJson} from '../utils/api';
const field='w-full rounded-lg border border-slate-300 p-2.5 text-sm';
export function SecuritySettings({token,onSignInAgain}:{token?:string;onSignInAgain:()=>void}){
  const [mode,setMode]=useState<'change'|'key'|'reset'>(token?'change':'reset'),[username,setUsername]=useState(''),[current,setCurrent]=useState(''),[next,setNext]=useState(''),[repeat,setRepeat]=useState(''),[key,setKey]=useState(''),[newKey,setNewKey]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
  const submit=async(e:React.FormEvent)=>{e.preventDefault();if(busy)return;if(mode!=='key'&&next!==repeat){setMessage('Passwords do not match.');return}setBusy(true);setMessage('');
    try{
      const endpoint=mode==='reset'?'/api/auth/reset-password':mode==='key'?'/api/admin/security/recovery-key':'/api/admin/security/change-password';
      const res=await fetch(apiUrl(endpoint),{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify({username,currentPassword:current,newPassword:next,recoveryKey:key})});
      const data=await safeReadJson<{error?:string;recoveryKey?:string}>(res);if(!res.ok||!data.recoveryKey)throw new Error(data.error||'Security update failed.');
      setNewKey(data.recoveryKey);setCurrent('');setNext('');setRepeat('');setKey('');setMessage('');
    }catch(err){setMessage(err instanceof Error?err.message:'Security update failed.')}finally{setBusy(false)}
  };
  return <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
    <h2 className="text-lg font-bold">{token?'Security / Account Settings':'Forgot Password'}</h2>
    {newKey?<div className="space-y-3"><p className="text-sm font-medium text-emerald-800">Your {mode==='key'?'recovery key':'password'} has been updated. Save this new recovery key privately; it replaces the old key.</p><output className="block break-all rounded-lg bg-slate-100 p-3 font-mono text-sm">{newKey}</output><button type="button" onClick={()=>navigator.clipboard.writeText(newKey).then(()=>setMessage('Recovery key copied.')).catch(()=>setMessage('Select and copy the key manually.'))} className="rounded-lg border px-3 py-2 text-sm">Copy recovery key</button>{mode!=='key'&&<button type="button" onClick={onSignInAgain} className="rounded-lg bg-slate-900 text-white px-3 py-2 text-sm">Saved key — sign in again</button>}</div>:
    <form onSubmit={submit} className="space-y-3">
      {token?<><div className="flex flex-wrap gap-2"><button type="button" onClick={()=>setMode('change')} className="rounded-lg border px-3 py-2 text-sm">Change password</button><button type="button" onClick={()=>setMode('key')} className="rounded-lg border px-3 py-2 text-sm">Generate recovery key</button></div><label className="block text-sm">Current password<input className={field} type="password" autoComplete="current-password" required value={current} onChange={e=>setCurrent(e.target.value)}/></label></>:<><p className="text-sm text-slate-600">Enter the private recovery key saved in Account Settings. If you have not generated a recovery key yet, contact the account owner.</p><label className="block text-sm">Username<input className={field} autoComplete="username" required value={username} onChange={e=>setUsername(e.target.value)}/></label><label className="block text-sm">Recovery key<input className={field} type="password" autoComplete="off" required value={key} onChange={e=>setKey(e.target.value)}/></label></>}
      {mode!=='key'&&<><label className="block text-sm">New password (12+ characters)<input className={field} type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={next} onChange={e=>setNext(e.target.value)}/></label><label className="block text-sm">Confirm new password<input className={field} type="password" autoComplete="new-password" required value={repeat} onChange={e=>setRepeat(e.target.value)}/></label></>}
      <button disabled={busy} type="submit" className="rounded-lg bg-blue-600 px-4 py-3 text-white text-sm font-semibold disabled:opacity-50">{busy?'Saving…':mode==='key'?'Generate new private recovery key':mode==='reset'?'Reset password':'Change password'}</button>
    </form>}
    {message&&<p role="status" className="text-sm text-slate-700">{message}</p>}
  </section>;
}
