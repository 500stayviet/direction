import type { ReviewRow } from "@/lib/registrationFlow";
import { AlertDot, RegIcon, type RegIconName } from "@/components/RegIcons";

/** 입력한 순서대로 찾는 매물 · 조건 · 연락처 세 묶음 */
const GROUPS: readonly (readonly string[])[] = [
  ["dealType", "roomType", "usableArea", "money", "monthlyRent", "maintenance", "location", "address", "moveIn"],
  ["loan", "insurance", "parking", "elevator", "options"],
  ["name", "phone", "buildingInfo", "contact", "notes"],
];

const ROW_ICONS: Record<string, RegIconName> = {
  dealType: "swap",
  roomType: "home",
  usableArea: "area",
  money: "wallet",
  monthlyRent: "wallet",
  maintenance: "receipt",
  location: "pin",
  address: "pin",
  buildingInfo: "company",
  contact: "phone",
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

/** 원하지 않거나 해당 없는 답은 옅은 칩으로 둔다 */
const WEAK = new Set(["무관", "불가", "없음"]);

/** 매물 조건은 유·무로 저장되므로 입력 화면과 같은 말로 바꿔 읽는다 */
function conditionText(row: ReviewRow): string {
  if (row.value !== "유" && row.value !== "무") return row.value;
  const [yes, no] = row.key === "elevator" ? ["있음", "없음"] : ["가능", "불가"];
  return row.value === "유" ? yes : no;
}

/** 표 안에서 줄바꿈과 묶음이 자연스럽도록 다듬은 값 */
function plainText(row: ReviewRow, value: string): string {
  if (row.key === "moveIn") return value.replace(/([년월]) /g, "$1\u00a0");
  if (row.key === "maintenance") return value.replace(/ · 포함 (.+)$/, (_, list: string) => ` · ${list.replace(/, /g, "·")} 포함`);
  if (row.key === "address") return value.replace(/^(\S+ \S+구 \S+ (?:산 ?)?\d+(?:-\d+)?) /, "$1\n");
  return value;
}

/** 매물 연락처: 누구의 번호인지와 협력 부동산 정보를 나눠 보여 준다 */
function ContactValue({ row }: { row: ReviewRow }) {
  const tag = "inline-flex h-[21px] items-center rounded-md bg-[#EAF1FB] px-[7px] text-[12px] font-semibold text-[#4B6488] max-[345px]:px-1";
  const phone = "text-[15px] font-bold tabular-nums text-[#284C91] max-[345px]:text-[13px]";
  if (row.agency) {
    const { name, dong, phone: number } = row.agency;
    return (
      <span className="flex min-w-0 flex-col gap-0.5">
        {name || dong ? (
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
            {name ? <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span> : null}
            {dong ? <span className={tag}>{dong}</span> : null}
          </span>
        ) : null}
        {number ? <span className={phone}>{number}</span> : null}
      </span>
    );
  }
  return (
    <span className="flex min-w-0 flex-col gap-1">
      {(row.contacts ?? []).map((c) => (
        <span key={c.role} className="flex items-center gap-2 whitespace-nowrap max-[345px]:gap-1">
          <span className={tag}>{c.role}</span>
          <span className={phone}>{c.phone}</span>
        </span>
      ))}
    </span>
  );
}

function RowValue({ row, statusText, amber }: { row: ReviewRow; statusText: string; amber: boolean }) {
  if (row.status === "optional") {
    return <span className="inline-block rounded-md bg-[#F1F4F8] px-2.5 text-[13px] leading-6 text-[#55677E]">{statusText}</span>;
  }
  const alert = row.status === "required" || row.status === "reselect" || row.status === "check";
  const inCondition = GROUPS[1].includes(row.key);
  const value = row.status === "required" ? row.partial ?? "" : inCondition ? conditionText(row) : row.value;
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
      {value && inCondition
        ? value.split(", ").map((part) => <Pill key={part} strong={!WEAK.has(part)}>{part}</Pill>)
        : value && (row.contacts || row.agency)
          ? <ContactValue row={row} />
        : value
          ? <span className={`min-w-0 whitespace-pre-wrap break-keep [overflow-wrap:anywhere] ${row.key === "money" || row.key === "monthlyRent" || row.key === "phone" ? "text-[15px] font-bold text-[#284C91]" : ""}`}>{plainText(row, value)}</span>
          : null}
      {alert ? (
        <span className={`flex items-center gap-1.5 font-bold ${amber ? "text-[#A04A06]" : "text-[#B72E36]"} ${value ? "basis-full text-[12px]" : "text-[14px]"}`}>
          <AlertDot className={amber ? "!bg-[#A04A06]" : ""} />
          {statusText}
        </span>
      ) : null}
    </span>
  );
}

/** 고객·매물 등록 입력 내용 확인 표. 행을 누르면 해당 질문을 고친다. */
export function RegReviewTable({ rows, statusText, onEdit }: {
  rows: readonly ReviewRow[];
  statusText: Record<ReviewRow["status"], string>;
  onEdit: (row: ReviewRow) => void;
}) {
  // 희망 옵션에 답하지 않았으면 행을 두지 않는다. 직접 고른 `무관`은 값으로 보인다.
  const property = rows.some((row) => row.key === "address");
  const shown = property ? rows : rows.filter((row) => !(row.key === "options" && row.status === "optional"));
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
              // 매물은 `확인 필요`를 입력 누락(빨강)과 구분해 주황으로 표시한다
              const amber = property && row.status === "check";
              const text = statusText[row.status];
              const label = row.agency ? "협력 부동산" : row.label;
              const spoken = row.status === "required" ? row.partial : row.status === "optional" ? "" : conditionText(row);
              return (
                <button
                  key={row.key}
                  type="button"
                  data-review-row={row.key}
                  data-review-status={row.status}
                  aria-label={[label, spoken, text, "수정"].filter(Boolean).join(", ")}
                  onClick={() => onEdit(row)}
                  className={`relative grid min-h-[38px] w-full grid-cols-[116px_minmax(0,1fr)] items-stretch text-left outline-none transition-colors duration-100 active:bg-[#EDF3FB] focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#284C91] max-[345px]:grid-cols-[104px_minmax(0,1fr)] ${amber ? "shadow-[inset_3px_0_0_#EE9420]" : alert ? "shadow-[inset_3px_0_0_#C9303A]" : ""}`}
                >
                  <span className="flex items-center gap-1.5 border-r border-[#DCE5F1] pl-2.5 pr-1 text-[13px] font-semibold leading-tight tracking-[-0.04em] text-[#202C3B]">
                    <RegIcon name={row.agency ? "store" : ROW_ICONS[row.key] ?? "list"} className="h-4 w-4 text-[#3366AD]" />
                    {label}
                  </span>
                  <span className={`flex min-w-0 items-center gap-2 py-[5px] pl-2.5 pr-2.5 text-[14px] font-semibold leading-[20px] tracking-[-0.025em] text-[#142D49] ${amber ? "bg-[#FFF4E2]" : alert ? "bg-[#FFF1F1]" : ""}`}>
                    <span className="min-w-0 flex-1"><RowValue row={row} statusText={text} amber={amber} /></span>
                    <RegIcon name="pencil" className={`h-[15px] w-[15px] ${amber ? "text-[#A04A06]" : alert ? "text-[#C9303A]" : "text-[#6B84A8]"}`} />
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
