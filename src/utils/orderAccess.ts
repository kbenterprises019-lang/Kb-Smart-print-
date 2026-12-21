const prefix='kb_order_cancel_';
const memory=new Map<string,string>();
export function saveCancellationKey(id:string,key:string){
  if(!/^[a-f0-9]{64}$/.test(key))return;
  memory.set(id,key);
  try{localStorage.setItem(prefix+id,JSON.stringify({key,expires:Date.now()+7*86400000}));for(let i=localStorage.length-1;i>=0;i--){const k=localStorage.key(i);if(k?.startsWith(prefix)){try{if(JSON.parse(localStorage.getItem(k)||'{}').expires<Date.now())localStorage.removeItem(k)}catch{localStorage.removeItem(k)}}}}catch{/* private mode: memory remains available */}
}
export function getCancellationKey(id:string):string|null{
  if(memory.has(id))return memory.get(id)!;
  try{const value=JSON.parse(localStorage.getItem(prefix+id)||'null');return value?.expires>Date.now()?value.key:null}catch{return null}
}
