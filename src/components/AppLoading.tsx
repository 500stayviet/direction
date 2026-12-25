"use client";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/ui/PageHeader";

export function AppLoading({compact=false, label="불러오는 중…"}:{compact?:boolean;label?:string}) {
  return <div role="status" aria-live="polite" className={`flex flex-col items-center justify-center gap-2 rounded-2xl border border-gray-100 bg-white ${compact?"min-h-16 py-3":"min-h-[220px] py-10"}`}>
    <span aria-hidden className={`rounded-full border-[3px] border-sky-100 border-t-[#0E7490] motion-safe:animate-spin ${compact?"h-5 w-5":"h-8 w-8"}`}/>
    <span className="text-[13px] font-medium text-slate-500">{label}</span>
  </div>;
}

export function DetailLoading({title,backHref,onBack,onRetry}:{title:string;backHref:string;onBack?:()=>void;onRetry?:()=>void}) {
  return <main className="space-y-2">
    <PageHeader title={title} backHref={onBack?undefined:backHref} onBack={onBack} titlePlacement="below"/>
    {onRetry?<div role="alert" className="rounded-2xl border border-gray-100 bg-white px-4 py-8 text-center">
      <p className="text-[13px] text-slate-600">정보를 불러오지 못했습니다. 다시 시도해 주세요.</p>
      <button type="button" onClick={onRetry} className="mt-3 min-h-11 rounded-lg bg-[#0E7490] px-4 text-[13px] font-semibold text-white">다시 시도</button>
    </div>:<AppLoading/>}
  </main>;
}

/** 카드 탭 직후 라우트가 아직 바뀌지 않은 느린 경우에만 표시. 탭바와 기존 화면은 유지. */
export function RoutePendingNotice() {
  const [visible,setVisible] = useState(false);
  useEffect(() => { const timer = setTimeout(() => setVisible(true), 150); return () => clearTimeout(timer); }, []);
  if (!visible) return null;
  return <div role="status" aria-live="polite" className="pointer-events-none fixed left-1/2 top-[max(4.5rem,env(safe-area-inset-top))] z-40 flex -translate-x-1/2 items-center gap-2 rounded-full border border-sky-100 bg-white px-4 py-2 text-[13px] font-medium text-slate-500 shadow-sm">
    <span aria-hidden className="h-4 w-4 rounded-full border-2 border-sky-100 border-t-[#0E7490] motion-safe:animate-spin"/>불러오는 중…
  </div>;
}
