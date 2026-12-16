import type { ListConditionRows } from "@/lib/listCardPresentation";

/** 초록=필요·가능 · 연파랑=고객 무관 · 연빨강=매물 불가 · 회색=미입력/완료 */
export const conditionToneClass = {
  neutral: "bg-gray-100 text-gray-600",
  yes: "bg-[#E8F8F1] text-[#087443]",
  any: "bg-[#F0F7FF] text-[#2563EB]",
  no: "bg-[#FEF0F0] text-[#B91C1C]",
};

/**
 * tight: 목록형·협업 카드 문맥에서만 배지 위 간격을 2px로 줄인다.
 * 배지 크기·가로 간격·줄바꿈은 문맥과 관계없이 같다.
 */
export function ListConditionBadges({ rows, done = false, tight = false }: { rows: ListConditionRows; done?: boolean; tight?: boolean }) {
  const chips = rows.flat();
  if (!chips.length) return null;
  return (
    <div className={`@container min-w-0 ${tight ? "mt-0.5" : "mt-1"}`} data-testid="list-condition-badges">
      <div className="flex flex-wrap gap-0.5 @min-[234px]:gap-[3px]">
        {chips.map((chip) => (
          <span
            key={chip.label}
            className={[
              "shrink-0 whitespace-nowrap rounded px-[3px] text-[12px] font-bold leading-[18px] @min-[234px]:px-[5px]",
              conditionToneClass[done ? "neutral" : chip.tone],
            ].join(" ")}
          >
            {chip.label}<span className="sr-only"> {chip.value}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
