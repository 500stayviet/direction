import type { ListConditionRows } from "@/lib/listCardPresentation";

export function ListConditionBadges({ rows, done = false }: { rows: ListConditionRows; done?: boolean }) {
  if (!rows.some((row) => row.length)) return null;
  return (
    <div className="flex min-w-0 flex-col gap-px" data-testid="list-condition-badges">
      {rows.map((row, index) => row.length ? (
        <div key={index} className="flex min-w-0 flex-wrap gap-x-0.5 gap-y-px">
          {row.map((chip) => (
            <span key={chip.label} className={["min-w-max rounded py-px text-center font-bold leading-[1.15] whitespace-nowrap",
              row.length > 1 ? "flex-1 basis-0" : "shrink-0",
              row.length > 2 ? "px-1 text-[10px]" : "px-1.5 text-[11px]",
              done || chip.tone === "neutral" ? "bg-gray-100 text-gray-600" : chip.tone === "yes" ? "bg-[#E8F8F1] text-[#087443]" : "bg-[#FEF0F0] text-[#B91C1C]"].join(" ")}>
              {chip.label} {chip.value}
            </span>
          ))}
        </div>
      ) : null)}
    </div>
  );
}
