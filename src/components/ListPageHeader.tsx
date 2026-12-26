"use client";

import Link from "next/link";
import type { ReactNode } from "react";

/** 고객·매물리스트(남색)와 일정 목록(기존 하늘색)에서 사용. AppShell에서 이 두 경로의 상단 패딩을 제외한다. */
export function ListPageHeader({
  kind,
  count,
  loading,
  countPrefix = "총",
  children,
}: {
  kind: "customer" | "property" | "schedule";
  count: number;
  loading: boolean;
  /** 건수 앞 문구 — 일정 목록은 "예정" */
  countPrefix?: string;
  /** 제목 줄 아래 고정 영역(검색·연월 막대 등) */
  children?: ReactNode;
}) {
  const customer = kind === "customer";
  const schedule = kind === "schedule";
  const label = customer ? "고객" : schedule ? "일정" : "매물";
  if (!schedule) {
    return (
      <header
        data-alert-anchor
        data-list-header
        className="sticky top-0 z-20 -mx-3 bg-[#142D50] px-4 pb-[5px] max-[370px]:-mx-[9px]"
        style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 6px)" }}
      >
        <div className="flex min-h-11 items-center gap-2">
          <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-1.5">
            <h1 className="truncate text-[22px] font-extrabold leading-tight tracking-[-0.045em] text-white">{`${label}리스트`}</h1>
            <span className="shrink-0 text-[13px] font-semibold text-[#C8D6EC]">
              {loading ? "불러오는 중…" : `${countPrefix} ${count}${customer ? "명" : "건"}`}
            </span>
          </div>
          <Link
            href={customer ? "/customers/new" : "/properties/new"}
            className="inline-flex min-h-11 min-w-[100px] shrink-0 items-center justify-center whitespace-nowrap rounded-[10px] bg-[#2C63DB] px-3 text-[14px] font-bold text-white outline-none focus-visible:ring-2 focus-visible:ring-white active:scale-[0.98]"
          >
            + {label} 등록
          </Link>
        </div>
        {children}
      </header>
    );
  }
  return (
    <header
      data-alert-anchor
      data-list-header
      className={`sticky top-0 z-20 -mx-4 bg-[#E0F2FE]/90 px-4 backdrop-blur supports-[backdrop-filter]:bg-[#E0F2FE]/75 ${schedule ? "mb-0" : "mb-1"}`}
      style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 12px)" }}
    >
      <div className="flex min-h-11 items-center gap-2">
        <div className="flex min-w-0 flex-1 items-baseline gap-1.5">
          <h1 className="truncate text-[20px] font-extrabold leading-tight tracking-tight text-[#0E7490]">
            {schedule ? "일정" : `${label}리스트`}
          </h1>
          <span className="shrink-0 text-[13px] font-semibold text-slate-500">
            {loading ? "불러오는 중…" : `${countPrefix} ${count}${customer ? "명" : "건"}`}
          </span>
        </div>
        <Link
          href={customer ? "/customers/new" : schedule ? "/schedules/new" : "/properties/new"}
          className="inline-flex min-h-11 shrink-0 items-center justify-center whitespace-nowrap rounded-[10px] bg-[#0E7490] px-3 text-[14px] font-bold text-white active:scale-[0.98]"
        >
          + {schedule ? "일정 만들기" : label + " 등록"}
        </Link>
      </div>
      {children}
    </header>
  );
}
