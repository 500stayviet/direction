"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { RegIcon } from "@/components/RegIcons";

export type DetailHeaderTone =
  | "team"
  | "teamOn"
  | "share"
  | "form"
  | "edit"
  | "cancel"
  | "delete";

const toneClass: Record<DetailHeaderTone, string> = {
  team: "border-gray-400 text-gray-600 hover:bg-gray-50",
  teamOn: "border-violet-500 text-violet-600 hover:bg-violet-50",
  share: "border-sky-400 text-sky-600 hover:bg-sky-50",
  form: "border-gray-200 text-gray-800 hover:bg-gray-50",
  edit: "border-emerald-500 text-emerald-600 hover:bg-emerald-50",
  cancel: "border-gray-300 text-gray-600 hover:bg-gray-50",
  delete: "border-red-500 text-red-600 hover:bg-red-50",
};

const baseClass =
  "inline-flex shrink-0 items-center justify-center min-h-[36px] rounded-xl border-2 bg-white px-2.5 text-[13px] font-bold transition-colors active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60";

/** 고객·매물 상세 전용 톤 — 기본 액션은 흰색·회색, 삭제만 붉은색 */
const customerDetailBase =
  "inline-flex shrink-0 items-center justify-center min-h-[36px] rounded-[12px] border px-2.5 max-[359px]:px-1.5 text-[13px] max-[359px]:text-[12px] font-semibold leading-none transition-colors disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7490] focus-visible:ring-offset-1";
const customerDetailNeutral =
  "border-gray-300 bg-white text-gray-800 hover:bg-gray-50 active:bg-gray-50";
const customerDetailTone: Partial<Record<DetailHeaderTone, string>> = {
  share: customerDetailNeutral,
  edit: customerDetailNeutral,
  cancel: customerDetailNeutral,
  delete: "border-red-300 bg-red-50 text-red-600 hover:bg-red-100 active:bg-red-100",
};

/** 상세 조회 화면 — 누르는 영역 44px, 보이는 테두리 36px, 아이콘과 글자 */
const pageTone: Partial<Record<DetailHeaderTone, { look: string; path: string }>> = {
  share: { look: "border-[#CFDAE6] text-[#30465E]", path: "M10.6 8h7.8A2.6 2.6 0 0 1 21 10.600v7.800a2.600 2.600 0 0 1-2.600 2.600h-7.800A2.600 2.600 0 0 1 8 18.400v-7.800A2.600 2.600 0 0 1 10.600 8M15.800 5v-.5a2 2 0 0 0-2-2H5A2.500 2.500 0 0 0 2.500 5v8.800a2 2 0 0 0 2 2H5" },
  edit: { look: "border-[#BAD2F5] text-[#1954BD]", path: "m4 15 12-12a2 2 0 0 1 3 0l2 2a2 2 0 0 1 0 3L9 20l-6 1zM14 5l5 5" },
  delete: { look: "border-[#F0CDD3] text-[#B72E44]", path: "M3 6h18M9 5V3h6v2m4 1-1.100 13q-.200 2-2.300 2H8.400q-2.100 0-2.300-2L5 6m5 4v7m4-7v7" },
  cancel: { look: "border-[#CFDAE6] text-[#30465E]", path: "m3 3 18 18M7 7q-3 2-5 5c5 7 10 9 15 5M10 5q7-2 12 7l-2.500 3M10 10a3 3 0 0 0 4 4" },
};

/** 상세 헤더 액션 — 동일 아웃라인, 색만 구분 */
export function DetailHeaderButton({
  tone,
  className = "",
  children,
  variant = "default",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  tone: DetailHeaderTone;
  children: ReactNode;
  /** detailPage: 상세 조회 화면 · customerDetail: 수정·등록 화면 스타일(share/edit/delete/cancel). 기본은 기존 스타일 그대로 */
  variant?: "default" | "customerDetail" | "detailPage" | "navy";
}) {
  if (variant === "navy") {
    return (
      <button type="button" className={`group inline-flex h-11 shrink-0 items-center outline-none disabled:opacity-60 ${className}`} {...props}>
        <span className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-[11px] border border-white/40 bg-white/10 px-3 text-[14px] font-bold leading-none tracking-[-0.03em] text-white group-focus-visible:ring-2 group-focus-visible:ring-white group-active:bg-white/20 max-[345px]:px-2 max-[345px]:text-[13px]">
          {tone === "form" ? <RegIcon name="clipboard" className="h-[17px] w-[17px] max-[345px]:hidden" /> : null}
          {children}
        </span>
      </button>
    );
  }
  const page = variant === "detailPage" ? pageTone[tone] : undefined;
  if (page) {
    return (
      <button
        type="button"
        className={`group inline-flex h-11 shrink-0 items-center outline-none disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
        {...props}
      >
        <span className={`inline-flex h-9 items-center gap-[5px] whitespace-nowrap rounded-[10px] border bg-white px-2.5 text-[14px] font-bold leading-none tracking-[-0.03em] group-focus-visible:ring-2 group-focus-visible:ring-[#4A7BF4] group-active:brightness-95 max-[379px]:gap-[3px] max-[379px]:px-[7px] max-[379px]:text-[13px] max-[345px]:px-[5px] ${page.look}`}>
          <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 max-[345px]:h-3.5 max-[345px]:w-3.5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={page.path} /></svg>
          {children}
        </span>
      </button>
    );
  }
  const custom = variant === "customerDetail" ? customerDetailTone[tone] : undefined;
  return (
    <button
      type="button"
      className={[custom ? customerDetailBase : baseClass, custom ?? toneClass[tone], className].join(" ")}
      {...props}
    >
      {children}
    </button>
  );
}
