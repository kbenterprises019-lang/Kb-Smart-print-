import React, {useEffect,useState,useRef} from 'react';
import type {PromotionBanner} from '../shared/types';
import {resolveAssetUrl} from '../utils/api';
export function PromotionCarousel({promotions,onApply}:{promotions:PromotionBanner[];onApply:(code:string)=>void}){
  const active=promotions.filter(p=>p.isActive).sort((a,b)=>a.displayOrder-b.displayOrder);
  const [index,setIndex]=useState(0),[paused,setPaused]=useState(()=>typeof matchMedia!=='undefined'&&matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(()=>{if(paused||active.length<2)return;const timer=setInterval(()=>setIndex(i=>(i+1)%active.length),7000);return()=>clearInterval(timer)},[paused,active.length]);
  const video=useRef<HTMLVideoElement>(null);
  useEffect(()=>{if(paused)video.current?.pause();else video.current?.play().catch(()=>{});},[paused,index,active.length]);
  if(!active.length)return null;
  const current=active[index%active.length];
  return <section aria-label="Shop promotion updates" className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 text-white">
    <div className="grid sm:grid-cols-2">
      {current.mediaUrl&&<div className="aspect-[16/9] bg-slate-950 overflow-hidden">{current.mediaType==='video'?<video ref={video} key={current.id} src={resolveAssetUrl(current.mediaUrl)} muted autoPlay={!paused} playsInline loop controls className="w-full h-full object-contain"/>:<img key={current.id} src={resolveAssetUrl(current.mediaUrl)} alt={current.title} className="w-full h-full object-contain"/>}</div>}
      <div className="p-5 sm:p-7 flex flex-col justify-center gap-2"><h2 className="text-xl font-bold">{current.title}</h2><p className="text-sm text-slate-200">{current.subtitle}</p>{current.discountCode&&<button type="button" onClick={()=>onApply(current.discountCode)} className="self-start rounded-lg bg-white px-4 py-2 text-sm font-semibold text-blue-800">Apply {current.discountCode}</button>}</div>
    </div>
    {active.length>1&&<div className="flex items-center justify-center gap-3 border-t border-white/20 p-2"><button type="button" aria-label="Previous promotion" onClick={()=>setIndex(i=>(i+active.length-1)%active.length)} className="rounded-lg px-3 py-2">‹</button><span className="text-xs">{index%active.length+1} / {active.length}</span><button type="button" aria-label="Next promotion" onClick={()=>setIndex(i=>(i+1)%active.length)} className="rounded-lg px-3 py-2">›</button><button type="button" onClick={()=>setPaused(p=>!p)} className="rounded-lg px-3 py-2 text-xs">{paused?'Play':'Pause'}</button></div>}
  </section>;
}
