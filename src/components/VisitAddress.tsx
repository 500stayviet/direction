import { AgendaConditions, PriceAuthor, stripDealLabel } from "./AgendaCardParts";
import { agendaAddressParts, agendaCustomerLines, agendaDealLine } from "@/lib/scheduleAgenda";
import { useEffect, useState } from "react";
import { useAuthUserId } from "@/hooks/useAuthUserId";
import { usePropertiesList } from "@/hooks/useEntityList";
import type { ListedProperty, Property } from "@/lib/types";
import { isDirectVisitProperty, visitListingId } from "@/lib/visitPropertyRegistration";
import { visitAddressLabel, visitBadge, visitArea, visitCardFacts, scheduleSourceLabel, scheduleBadgeLabel, type ScheduleBadgeLabel } from "@/lib/visitScheduleProperties";

type AddressProps = { property: Property; selectedId?: string; scheduleId?: string; scheduleOwner?: string };

type Source = ReturnType<typeof scheduleSourceLabel>;

const BADGE_TONE: Record<ScheduleBadgeLabel, string> = {
  "내 매물": "bg-blue-50 text-blue-700",
  "팀원 매물": "bg-violet-50 text-violet-700",
  "공동매물": "bg-emerald-50 text-[#077361]",
  "미등록": "bg-amber-50 text-amber-800",
  "저장 사본": "bg-slate-100 text-slate-600",
};

export function PropertyBadges({ source, joint }: { source: Source; joint: boolean }) {
  const label = scheduleBadgeLabel(source, joint);
  const size = "inline-block whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-bold leading-tight";
  return <span className="mb-0.5 flex min-w-0 flex-wrap gap-1">
    <span data-loaded-badge={label} className={`${size} ${BADGE_TONE[label]}`}>{label}</span>
  </span>;
}

export function ListedBadges({ property, viewer }: { property: ListedProperty; viewer?: string | null }) {
  return <PropertyBadges source={scheduleSourceLabel(property.ownerUserId || property.createdBy, viewer)} joint={visitBadge(property)==="공동중개"}/>;
}

function usePropertySource({ property, selectedId, scheduleId, scheduleOwner }: AddressProps): { source: Source; author?: string } {
  const viewer = useAuthUserId();
  const { items } = usePropertiesList();
  const sourceId = property.listedFromId || selectedId;
  const direct = !sourceId && isDirectVisitProperty(property);
  // 등록해도 일정 사본은 바뀌지 않는다. 등록 화면의 고유 ID로만 연결을 확인한다.
  const [registration, setRegistration] = useState<{ key: string; id: string }>();
  const registrant = scheduleOwner || viewer;
  const key = JSON.stringify([registrant, scheduleId, property.id]);
  useEffect(() => {
    if (!direct || !registrant || !scheduleId) return;
    let active = true;
    void visitListingId(registrant, scheduleId, property.id).then(id => {
      if (active) setRegistration({ key, id });
    }).catch(() => { /* 등록 ID를 계산할 수 없으면 소유권을 추정하지 않는다. */ });
    return () => { active = false; };
  }, [direct, registrant, scheduleId, property.id, key]);
  const id = sourceId || (registration?.key === key ? registration.id : undefined);
  const source = id ? items.find(item => item.id === id) : undefined;
  const owner = source?.ownerUserId || source?.createdBy;
  const label: Source = property.visitExternalId ? "저장 사본" : scheduleSourceLabel(owner, viewer, direct);
  return { source: label, author: label === "팀원 매물" ? source?.createdByName?.trim() : undefined };
}

function PropertySource(props: AddressProps) {
  const { source } = usePropertySource(props);
  return <PropertyBadges source={source} joint={visitBadge(props.property)==="공동중개"}/>;
}

export function SchedulePropertyBadges(props: AddressProps & { newSlot?: boolean }) {
  const { newSlot, ...address } = props;
  if (props.property.visitExternalId) return <PropertyBadges source="저장 사본" joint/>;
  if (newSlot && !props.property.listedFromId) return <PropertyBadges source="직접 입력" joint={visitBadge(props.property)==="공동중개"}/>;
  return <PropertySource {...address}/>;
}

export function VisitAddress(props: AddressProps) {
  return <>
    <SchedulePropertyBadges {...props}/>
    {visitAddressLabel(props.property)}
  </>;
}

// 주소와 금액은 원본이 나중에 바뀌더라도 일정에 저장한 값을 사용한다.
/** 네비·전화 버튼 줄 아래에 카드 오른쪽 끝으로 붙는 거래 종류·금액 줄. 방문 카드는 매물 값에서 직접 만든다. */
export function AgendaPropertyAmount({ visit = false, amount = "", ...props }: AddressProps & { visit?: boolean; amount?: string }) {
  const p = props.property;
  const { author } = usePropertySource(props);
  const text = visit ? (p.dealType ? agendaDealLine({ dealType: p.dealType, terms: agendaCustomerLines(p).terms }) : "") : amount;
  if (!text) return null;
  return <span data-agenda-amount className="-mt-0.5 block text-right text-[16px] font-extrabold leading-snug text-[#175AAA]">{stripDealLabel(text)}{visit ? <PriceAuthor name={author}/> : null}</span>;
}

export function AgendaPropertySummary({ visit = false, dealType = "", amount = "", hideConditions = false, amountBelow = false, large = false, ...props }: AddressProps & { visit?: boolean; dealType?: string; amount?: string; hideConditions?: boolean; amountBelow?: boolean; large?: boolean }) {
  const p = props.property;
  const {source,author} = usePropertySource(props);
  const area = visitArea(p);
  const parts = agendaAddressParts(p);
  const base = parts.base || p.visitPublicRegion?.trim() || "주소 미입력";
  const visitAmount = visit && p.dealType ? agendaDealLine({ dealType: p.dealType, terms: agendaCustomerLines(p).terms }) : "";
  const shownAmount = amountBelow ? "" : visit ? visitAmount : amount;
  return (
    <span data-agenda-property-summary className="block min-w-0 break-keep [overflow-wrap:anywhere]">
      <PropertyBadges source={source} joint={visitBadge(p)==="공동중개"}/>
      <span data-agenda-base className={`block font-bold leading-tight ${amountBelow ? "text-[16px] text-[#243B56]" : `text-[#111827] ${visit ? "text-[16px]" : "text-[17px]"}`}`}>{base}</span>
      {parts.detail ? <span data-agenda-building className={`block ${amountBelow || large ? "text-[15px]" : "text-[13px]"} font-semibold leading-tight text-[#243B56]`}>{parts.detail}</span> : null}
      {amountBelow && [area, ...visitCardFacts(p)].some(Boolean) ? <span data-agenda-facts className="block text-[15px] font-semibold leading-tight text-[#243B56]">{[area, ...visitCardFacts(p)].filter(Boolean).join(" · ")}</span> : null}
      {shownAmount ? <span data-agenda-amount className={`mt-0.5 block text-right ${large ? "text-[16px]" : "text-[14px]"} font-extrabold leading-snug text-[#175AAA]`}>{shownAmount}{visit ? <PriceAuthor name={author}/> : null}</span> : null}
      {visit || hideConditions ? null : <AgendaConditions item={p} author={author} large={large}/>}
      {area && !visit && !amountBelow ? <span className="mt-0.5 block text-[12px] text-slate-600">평형 {area}</span> : null}
      {p.roomType === "토지" && (p.landCategory || p.landUse) ? <span className="block text-[12px] text-slate-600">
        {[p.landCategory && "지목 " + p.landCategory, p.landUse && "용도 " + p.landUse].filter(Boolean).join(" · ")}
      </span> : null}
    </span>
  );
}
