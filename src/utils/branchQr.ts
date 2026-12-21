import QRCode from 'qrcode';
import {apiUrl,safeReadJson} from './api';
export type BranchQr={dataUrl:string;period:'weekly'|'monthly';expiresAt:string};
export async function getBranchQr(id:string,code:string):Promise<BranchQr>{
  const response=await fetch(apiUrl('/api/public/branch-qr?branch='+encodeURIComponent(id)),{cache:'no-store'});
  const data=await safeReadJson<{token?:string;period?:'weekly'|'monthly';expiresAt?:string;error?:string}>(response);
  if(!response.ok||!data.token||!data.period||!data.expiresAt)throw new Error(data.error||'QR service unavailable');
  const url=new URL('/',window.location.origin);url.searchParams.set('view','print');url.searchParams.set('branch',code);url.searchParams.set('qr',data.token);
  return {dataUrl:await QRCode.toDataURL(url.toString(),{width:320,margin:4,errorCorrectionLevel:'M'}),period:data.period,expiresAt:data.expiresAt};
}
