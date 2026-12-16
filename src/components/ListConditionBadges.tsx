import type { ReactNode } from "react";
import type { ListConditionRows } from "@/lib/listCardPresentation";

/** 초록=필요·가능 · 연파랑=고객 무관 · 연빨강=매물 불가 · 회색=미입력/완료 */
export const conditionToneClass = {
  neutral: "bg-gray-100 text-gray-600",
  yes: "bg-[#E8F8F1] text-[#087443]",
  any: "bg-[#F0F7FF] text-[#2563EB]",
  no: "bg-[#FEF0F0] text-[#B91C1C]",
};

export function ListConditionBadges({ rows, done = false, trailing }: { rows: ListConditionRows; done?: boolean; trailing?: ReactNode }) {
  const last = rows[1].length ? 1 : rows[0].length ? 0 : -1;
  if (last === -1) return trailing ? <div className="min-w-0">{trailing}</div> : null;
  return (
    <div className="flex min-w-0 flex-col gap-px" data-testid="list-condition-badges">
      {rows.map((row, index) => {
        if (!row.length) return null;
        const chips = row.map((chip) => (
          <span key={chip.label} className={["min-w-max shrink-0 rounded py-px text-center font-bold leading-[1.15] whitespace-nowrap",
            row.length > 2 ? "px-1 text-[10px]" : "px-1.5 text-[11px]",
            conditionToneClass[done ? "neutral" : chip.tone]].join(" ")}>
            {chip.label}<span className="sr-only"> {chip.value}</span>
          </span>
        ));
        // Keep the conditions snug even when the adjoining price is taller.
        return index === last && trailing ? (
          <div key={index} className="flex min-w-0 flex-wrap items-start gap-x-1 gap-y-px">
            <div className="flex w-max max-w-full flex-none flex-wrap justify-start gap-x-0.5 gap-y-px">{chips}</div>
            <div className="ml-auto w-max min-w-0 max-w-full flex-none self-end">{trailing}</div>
          </div>
        ) : <div key={index} className="flex min-w-0 flex-wrap justify-start gap-x-0.5 gap-y-px">{chips}</div>;
      })}
    </div>
  );
}
