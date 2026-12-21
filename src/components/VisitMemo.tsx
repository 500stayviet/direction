"use client";

import { Fold } from "./AgendaCardParts";
import { useEffect, useRef, useState } from "react";
import type { Schedule } from "@/lib/types";
import { visitNotes } from "@/lib/visitPlace";

export function MemoText({memo}:{memo:string}) {
  const line=useRef<HTMLSpanElement>(null);
  const [long,setLong]=useState(false);
  const [open,setOpen]=useState(false);
  useEffect(()=>{
    const el=line.current;
    if(!el) return;
    const measure=()=>setLong(/[\r\n]/.test(memo) || el.scrollWidth>el.clientWidth);
    const observer=new ResizeObserver(measure);
    observer.observe(el);
    measure();
    return ()=>observer.disconnect();
  },[memo]);
  const expanded=long && open;
  return (
    <div className="relative min-w-0 text-[16px] leading-6 text-slate-800">
      {/* 버튼이 차지하는 폭과 무관하게 한 줄 전체의 가용 폭을 측정한다. */}
      <span ref={line} aria-hidden data-text={memo} className="invisible absolute inset-x-0 h-0 overflow-hidden whitespace-pre before:content-[attr(data-text)]"/>
      <div className={expanded?"":"flex min-w-0 items-center gap-1"}>
        {long&&!open
          ? <p data-fold-preview className="min-w-0 flex-1 truncate">{memo}</p>
          : <p className="whitespace-pre-wrap break-keep [overflow-wrap:anywhere]">{memo}</p>}
        {long && <Fold label={expanded?"접기":"펼치기"} open={expanded} onToggle={()=>setOpen(v=>!v)}/>}
      </div>
    </div>
  );
}

export function VisitMemoSummary({schedule}:{schedule:Schedule}) {
  const memo = visitNotes(schedule);
  if (!memo.trim()) return null;
  return (
    <section aria-label="일정 메모" className="mt-1 min-w-0">
      <p className="mb-1 text-[12px] font-semibold text-slate-500">일정 메모</p>
      <MemoText memo={memo}/>
    </section>
  );
}

export function VisitMemo({value,onChange,initiallyOpen=false}:{initiallyOpen?:boolean;value:string;onChange:(text:string)=>void}) {
  const [open,setOpen] = useState(initiallyOpen || Boolean(value));
  if (!open && !value) return (
    <button type="button" className="flex min-h-11 items-center gap-2 px-1 text-[14px] font-semibold text-slate-600" onClick={()=>setOpen(true)}>
      <span aria-hidden className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-100">+</span>일정 메모 추가
    </button>
  );
  return (
    <section className="space-y-2 rounded-2xl border border-slate-100 bg-white p-3">
      <label className="block">
        <span className="text-[12px] font-semibold text-slate-500">일정 메모</span>
        <textarea className="mt-1 min-h-[72px] w-full rounded-xl bg-slate-100 px-3 py-2.5 text-[14px] outline-none placeholder:text-slate-400"
          rows={2} placeholder="방문 장소나 메모를 입력하세요" value={value} onChange={e=>onChange(e.target.value)}/>
      </label>
    </section>
  );
}
