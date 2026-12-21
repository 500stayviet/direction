import { useEffect, useState } from "react";
import { useAuthUserId } from "@/hooks/useAuthUserId";
import { usePropertiesList } from "@/hooks/useEntityList";
import type { ListedProperty, Property } from "@/lib/types";
import { isDirectVisitProperty, visitListingId } from "@/lib/visitPropertyRegistration";
import { visitAddressLabel, visitBadge, visitArea, scheduleSourceLabel, visitCardFacts, schedulePropertyPrice } from "@/lib/visitScheduleProperties";

type AddressProps = { property: Property; selectedId?: string; scheduleId?: string; scheduleOwner?: string };

type Source = ReturnType<typeof scheduleSourceLabel>;

export function PropertyBadges({ source, joint }: { source: Source; joint: boolean }) {
  const size = "inline-block whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-bold leading-tight";
  return <span className="mb-0.5 flex min-w-0 flex-wrap gap-1">
    <span data-loaded-badge={source} className={`${size} bg-slate-100 text-slate-600`}>{source}</span>
    {joint && <span data-loaded-badge="공동중개" className={`${size} bg-emerald-50 text-[#077361]`}>공동중개</span>}
  </span>;
}

export function ListedBadges({ property, viewer }: { property: ListedProperty; viewer?: string | null }) {
  return <PropertyBadges source={scheduleSourceLabel(property.ownerUserId || property.createdBy, viewer)} joint={visitBadge(property)==="공동중개"}/>;
}

function PropertySource({ property, selectedId, scheduleId, scheduleOwner }: AddressProps) {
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
  return <PropertyBadges source={scheduleSourceLabel(owner, viewer, direct)} joint={visitBadge(property)==="공동중개"}/>;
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
export function AgendaPropertySummary({ visit = false, ...props }: AddressProps & { visit?: boolean }) {
  const p = props.property;
  const facts = visitCardFacts(p);
  const price = schedulePropertyPrice(p);
  const area = visitArea(p);
  return (
    <span data-agenda-property-summary className="block min-w-0 break-keep [overflow-wrap:anywhere]">
      <span className={`block font-bold leading-snug ${visit ? "text-[14px]" : "text-[15px]"}`}>
        <VisitAddress {...props}/>
      </span>
      {facts.length || price ? <span data-agenda-facts className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-[13px] leading-snug text-slate-600">
        {facts.length ? <span className="min-w-0">{facts.map((text, i) =>
          <span key={text} className="inline-block">{i ? " · " : ""}{text}</span>)}</span> : null}
        {price ? <span className="min-w-0 font-semibold text-[#243B56]">{price}</span> : null}
      </span> : null}
      {area && !visit ? <span className="mt-0.5 block text-[12px] text-slate-600">평형 {area}</span> : null}
      {p.roomType === "토지" && (p.landCategory || p.landUse) ? <span className="block text-[12px] text-slate-600">
        {[p.landCategory && "지목 " + p.landCategory, p.landUse && "용도 " + p.landUse].filter(Boolean).join(" · ")}
      </span> : null}
    </span>
  );
}
