import type { ReactNode } from "react";

/** 버튼은 주소 옆 상단에 고정하고, 마지막 정보 행만 입주일 바로 위에 붙인다. */
export function ListCardInfo({ children, actions }: { children: ReactNode; actions: ReactNode }) {
  return (
    <div className="flex min-w-0 items-start gap-1">
      <div className="flex min-h-11 min-w-0 flex-1 flex-col gap-px">{children}</div>
      <div className="flex shrink-0 items-start empty:hidden">{actions}</div>
    </div>
  );
}

export function ListMoveIn({ label, days, done = false, testId }: {
  label: string;
  days?: number | null;
  done?: boolean;
  testId?: string;
}) {
  if (!label) return null;
  return (
    <p className={`mt-px flex min-h-[17px] flex-wrap items-center gap-x-[5px] gap-y-px text-[12px] font-semibold leading-[1.15] ${done ? "text-gray-400" : "text-gray-600"}`}>
      <span data-testid={testId} className="min-w-0 break-keep [overflow-wrap:anywhere]">{label}</span>
      {!done && days != null && (
        <span
          data-testid="card-move-in-countdown"
          aria-label={days === 0 ? "입주 당일" : `입주 ${days}일 전`}
          className={`whitespace-nowrap rounded-[5px] px-[5px] text-[11px] font-extrabold leading-[17px] ${days <= 7 ? "bg-[#FEF0F0] text-[#B91C1C]" : "bg-[#FFEDD5] text-[#B45309]"}`}
        >
          {days === 0 ? "D-Day" : `D-${days}`}
        </span>
      )}
    </p>
  );
}
