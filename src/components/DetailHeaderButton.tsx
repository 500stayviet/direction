"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";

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
  /** customerDetail: 고객·매물 상세 전용 스타일(share/edit/delete/cancel). 기본은 기존 스타일 그대로 */
  variant?: "default" | "customerDetail";
}) {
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
