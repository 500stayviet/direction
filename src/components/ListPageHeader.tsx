"use client";

import Link from "next/link";

/** 고객·매물 목록만 사용. AppShell에서 이 두 경로의 상단 패딩을 제외한다. */
export function ListPageHeader({
  kind,
  count,
  loading,
}: {
  kind: "customer" | "property" | "schedule";
  count: number;
  loading: boolean;
}) {
  const customer = kind === "customer";
  const schedule = kind === "schedule";
  const label = customer ? "고객" : schedule ? "일정" : "매물";
  return (
    <header
      data-alert-anchor
      data-list-header
      className="sticky top-0 z-20 -mx-4 mb-1 bg-[#E0F2FE]/90 px-4 backdrop-blur supports-[backdrop-filter]:bg-[#E0F2FE]/75"
      style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 12px)" }}
    >
      <div className="flex min-h-11 items-center gap-2">
        <div className="flex min-w-0 flex-1 items-baseline gap-1.5">
          <h1 className="truncate text-[20px] font-extrabold leading-tight tracking-tight text-[#0E7490]">
            {schedule ? "일정" : `${label}리스트`}
          </h1>
          <span className="shrink-0 text-[13px] font-semibold text-slate-500">
            {loading ? "불러오는 중…" : `총 ${count}${customer ? "명" : "건"}`}
          </span>
        </div>
        <Link
          href={customer ? "/customers/new" : schedule ? "/schedules/new" : "/properties/new"}
          className="inline-flex min-h-11 shrink-0 items-center justify-center whitespace-nowrap rounded-[10px] bg-[#0E7490] px-3 text-[14px] font-bold text-white active:scale-[0.98]"
        >
          + {schedule ? "일정 만들기" : label + " 등록"}
        </Link>
      </div>
    </header>
  );
}
