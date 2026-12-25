import { type LoadRow } from "@/lib/scheduleLoadSheet";
import type { ListedProperty } from "@/lib/types";
import { ListedBadges, PropertyBadges } from "./VisitAddress";
import { PriceAuthor } from "./AgendaCardParts";

type Props = { row: LoadRow; property?: ListedProperty; viewer: string|null };

export function ScheduleLoadRow({row,property,viewer}: Props) {
  return <span className="min-w-0 flex-1 break-keep text-[13px] leading-snug [overflow-wrap:anywhere]">
    <span className="flex flex-wrap items-center gap-x-1 text-[14px] font-bold">
      {property ? <ListedBadges property={property} viewer={viewer}/> : row.team ?
        <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] leading-tight text-emerald-700">팀원 고객</span> : null}
      <span className="min-w-0">{row.title}</span>
    </span>
    {row.sub && <span className="mt-0.5 block text-slate-500">{row.sub}</span>}
    {(row.price || row.author) && <span className="mt-0.5 block font-semibold">{row.price}<PriceAuthor name={row.author}/></span>}
    {row.note && <span className="mt-0.5 block text-[12px] font-semibold text-[#3182F6]">{row.note}</span>}
  </span>;
}

export function PublicLoadRow({region,type,price,agency,teamPrivate}:{region?:string|null;type?:string|null;price:string;agency?:string|null;teamPrivate?:boolean}) {
  return <span className="min-w-0 flex-1 break-keep leading-snug [overflow-wrap:anywhere]">
    <span className="flex flex-wrap items-center gap-x-1 text-[14px] font-bold">
      <PropertyBadges source="저장 사본" joint/>
      {teamPrivate?<span className="inline-flex h-[18px] items-center rounded-md bg-[#475569] px-1.5 text-[11px] font-bold leading-none text-white">팀원 비공유</span>:null}
      <span className="min-w-0">{[region,type].filter(Boolean).join(" · ") || "협업매물"}</span>
    </span>
    <span className="mt-0.5 block text-[13px] font-semibold text-slate-600">{price}<PriceAuthor name={agency?.trim()}/></span>
  </span>;
}

export function RecommendedHeading({count}:{count:number}) {
  return <p className="py-1 text-[12px] font-bold text-slate-600">추천 매물 · 이 고객에게 맞는 매물 {count}건</p>;
}

export function noMatchText(property:boolean,selected:boolean) {
  if(!selected) return property ? "고객을 먼저 선택해 주세요." : "매물을 먼저 선택해 주세요.";
  return property ? "이 고객에게 맞는 매물이 없습니다." : "이 매물에 맞는 고객이 없습니다.";
}
