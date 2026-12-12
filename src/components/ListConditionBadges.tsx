import type { ListConditionRows } from "@/lib/listCardPresentation";

export function ListConditionBadges({ rows, done = false }: { rows: ListConditionRows; done?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5" data-testid="list-condition-badges">
      {rows.map((row, index) => row.length ? (
        <div key={index} className="flex min-w-0 flex-wrap gap-x-0.5 gap-y-0.5">
          {row.map((chip) => (
            <span key={chip.label} className={["shrink-0 rounded px-1 py-0.5 text-[10px] font-bold leading-tight whitespace-nowrap",
              done || chip.tone === "neutral" ? "bg-gray-100 text-gray-600" : chip.tone === "yes" ? "bg-[#E8F8F1] text-[#087443]" : "bg-[#FEF0F0] text-[#B91C1C]"].join(" ")}>
              {chip.label} {chip.value}
            </span>
          ))}
        </div>
      ) : null)}
    </div>
  );
}
