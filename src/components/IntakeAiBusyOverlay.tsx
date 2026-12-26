"use client";

import { IntakeAiGlobe } from "@/components/IntakeAiGlobe";
import { useRegLook } from "@/lib/regLookContext";

export function IntakeAiBusyOverlay({ open }: { open: boolean }) {
  const navy = useRegLook();
  if (!open) return null;
  return (
    <div
      className={navy
        ? "fixed inset-0 z-[80] flex items-center justify-center bg-[rgba(9,25,51,0.71)] px-6 backdrop-blur-[5px]"
        : "fixed inset-0 z-[80] flex items-center justify-center bg-black/35 px-6 backdrop-blur-[1.5px]"}
      role="status"
      aria-live="polite"
      aria-label="AI가 분석 중입니다"
    >
      <div className={navy
        ? "relative flex w-full max-w-[310px] flex-col items-center"
        : "relative flex w-full max-w-[280px] flex-col items-center rounded-[28px] bg-white px-7 py-9 shadow-[0_20px_50px_rgba(15,23,42,0.18)] ring-1 ring-slate-200/80"}>
        <IntakeAiGlobe />
        <p className={navy ? "relative mt-6 text-[22px] font-bold tracking-tight text-white" : "relative mt-6 text-[16px] font-bold tracking-tight text-slate-900"}>
          AI가 분석 중입니다
        </p>
        <p className={navy ? "relative mt-1 text-[16px] text-[#EDF2FA]" : "relative mt-1 text-[12px] font-medium text-slate-500"}>
          글에서 칸을 찾아 넣는 중…
        </p>
      </div>
    </div>
  );
}
