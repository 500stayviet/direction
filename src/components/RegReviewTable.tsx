import type { ReviewRow } from "@/lib/registrationFlow";
import { AlertDot, RegIcon, type RegIconName } from "@/components/RegIcons";

/** 입력한 순서대로 찾는 매물 · 조건 · 연락처 세 묶음 */
const GROUPS: readonly (readonly string[])[] = [
  ["dealType", "roomType", "usableArea", "money", "location", "moveIn"],
  ["loan", "insurance", "parking", "elevator", "options"],
  ["name", "phone", "notes"],
];

const ROW_ICONS: Record<string, RegIconName> = {
  dealType: "swap",
  roomType: "home",
  usableArea: "area",
  money: "wallet",
  location: "pin",
  moveIn: "calendar",
  loan: "loan",
  insurance: "insurance",
  parking: "parking",
  elevator: "elevator",
  options: "sliders",
  name: "person",
  phone: "phone",
  notes: "memo",
};

function Pill({ children, strong }: { children: string; strong: boolean }) {
  return (
    <span className={`inline-flex min-h-6 items-center gap-1 rounded-full border px-2.5 text-[13px] font-bold ${strong ? "border-[#284C91] bg-[#284C91] text-white" : "border-[#BCD0EC] bg-[#F4F8FF] text-[#284C91]"}`}>
      <RegIcon name="check" className="h-3 w-3" strokeWidth={2.8} />
      {children}
    </span>
  );
}

function RowValue({ row, statusText }: { row: ReviewRow; statusText: string }) {
  if (row.status === "optional") {
    return <span className="inline-block rounded-md bg-[#F1F4F8] px-2.5 text-[13px] leading-6 text-[#55677E]">{statusText}</span>;
  }
  const alert = row.status === "required" || row.status === "reselect" || row.status === "check";
  const value = row.status === "required" ? row.partial ?? "" : row.value;
  const inCondition = GROUPS[1].includes(row.key);
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
      {value && inCondition
        ? value.split(", ").map((part) => <Pill key={part} strong={part !== "무관"}>{part}</Pill>)
        : value
          ? <span className={`min-w-0 whitespace-pre-wrap break-keep [overflow-wrap:anywhere] ${row.key === "money" || row.key === "phone" ? "text-[15px] font-bold text-[#284C91]" : ""}`}>{row.key === "moveIn" ? value.replace(/([년월]) /g, "$1\u00a0") : value}</span>
          : null}
      {alert ? (
        <span className={`flex items-center gap-1.5 font-bold text-[#B72E36] ${value ? "basis-full text-[12px]" : "text-[14px]"}`}>
          <AlertDot />
          {statusText}
        </span>
      ) : null}
    </span>
  );
}

/** 고객 등록 입력 내용 확인 표. 행을 누르면 해당 질문을 고친다. */
export function RegReviewTable({ rows, statusText, onEdit }: {
  rows: readonly ReviewRow[];
  statusText: Record<ReviewRow["status"], string>;
  onEdit: (row: ReviewRow) => void;
}) {
  // 희망 옵션에 답하지 않았으면 행을 두지 않는다. 직접 고른 `무관`은 값으로 보인다.
  const shown = rows.filter((row) => !(row.key === "options" && row.status === "optional"));
  const known = new Set(GROUPS.flat());
  return (
    <div className="space-y-2">
      {GROUPS.map((keys, index) => {
        const group = shown.filter((row) => keys.includes(row.key) || (index === GROUPS.length - 1 && !known.has(row.key)));
        if (group.length === 0) return null;
        return (
          <div key={index} className="divide-y divide-[#DCE5F1] overflow-hidden rounded-[14px] border border-[#CCDBEE] bg-white">
            {group.map((row) => {
              const alert = row.status === "required" || row.status === "reselect" || row.status === "check";
              const text = statusText[row.status];
              const spoken = row.status === "required" ? row.partial : row.status === "optional" ? "" : row.value;
              return (
                <button
                  key={row.key}
                  type="button"
                  data-review-row={row.key}
                  data-review-status={row.status}
                  aria-label={[row.label, spoken, text, "수정"].filter(Boolean).join(", ")}
                  onClick={() => onEdit(row)}
                  className={`relative grid min-h-[38px] w-full grid-cols-[116px_minmax(0,1fr)] items-stretch text-left outline-none transition-colors duration-100 active:bg-[#EDF3FB] focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#284C91] max-[345px]:grid-cols-[104px_minmax(0,1fr)] ${alert ? "shadow-[inset_3px_0_0_#C9303A]" : ""}`}
                >
                  <span className="flex items-center gap-1.5 border-r border-[#DCE5F1] pl-2.5 pr-1 text-[13px] font-semibold leading-tight tracking-[-0.04em] text-[#202C3B]">
                    <RegIcon name={ROW_ICONS[row.key] ?? "list"} className="h-4 w-4 text-[#3366AD]" />
                    {row.label}
                  </span>
                  <span className={`flex min-w-0 items-center gap-2 py-[5px] pl-2.5 pr-2.5 text-[14px] font-semibold leading-[20px] tracking-[-0.025em] text-[#142D49] ${alert ? "bg-[#FFF1F1]" : ""}`}>
                    <span className="min-w-0 flex-1"><RowValue row={row} statusText={text} /></span>
                    <RegIcon name="pencil" className={`h-[15px] w-[15px] ${alert ? "text-[#C9303A]" : "text-[#6B84A8]"}`} />
                  </span>
                </button>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
