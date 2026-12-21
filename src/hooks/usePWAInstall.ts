import { useEffect, useSyncExternalStore, useState } from 'react';
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{outcome:'accepted'|'dismissed';platform:string}>;
}
let promptEvent:BeforeInstallPromptEvent|null=null;
let installed=typeof window!=='undefined'&&(window.matchMedia('(display-mode: standalone)').matches||(navigator as Navigator & {standalone?:boolean}).standalone===true);
let snapshot={isInstallable:false,isInstalled:installed};
const listeners=new Set<()=>void>();
function publish(){snapshot={isInstallable:!!promptEvent,isInstalled:installed};listeners.forEach(fn=>fn())}
function subscribe(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn)}}
if(typeof window!=='undefined'){
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();promptEvent=e as BeforeInstallPromptEvent;publish()});
  window.addEventListener('appinstalled',()=>{installed=true;promptEvent=null;publish()});
  window.matchMedia('(display-mode: standalone)').addEventListener('change',e=>{if(e.matches){installed=true;publish()}});
}
async function install(){
  if(!promptEvent)return false;
  const event=promptEvent;promptEvent=null;publish();
  try{await event.prompt();const {outcome}=await event.userChoice;if(outcome==='accepted'){installed=true;publish();return true}}catch{/* browser no longer permits the prompt */}
  return false;
}
export function usePWAInstall(){
  const state=useSyncExternalStore(subscribe,()=>snapshot,()=>snapshot);
  const isIOS=typeof navigator!=='undefined'&&(/iphone|ipad|ipod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1));
  return {...state,isIOS,install};
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return isOnline;
}
