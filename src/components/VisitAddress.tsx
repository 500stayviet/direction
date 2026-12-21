import { useAuthUserId } from "@/hooks/useAuthUserId";
import { usePropertiesList } from "@/hooks/useEntityList";
import type { Property } from "@/lib/types";
import { visitAddressLabel, visitBadge, visitCardFacts, visitCardSummary } from "@/lib/visitScheduleProperties";

function OwnPropertyBadge({ id }: { id: string }) {
  const viewer = useAuthUserId();
  const { items } = usePropertiesList();
  const source = items.find(item => item.id === id);
  if (!source || !viewer || (source.ownerUserId || source.createdBy) !== viewer) return null;
  return <span data-loaded-badge="내매물" className="mr-1 inline-block rounded bg-slate-100 px-1.5 py-0.5 align-middle text-[10px] font-bold leading-tight text-slate-500">내매물</span>;
}

type AddressProps = { property: Property; selectedId?: string };

export function VisitAddress({ property, selectedId }: AddressProps) {
  const sourceId = property.listedFromId || selectedId;
  return <>
    {visitBadge(property) === "공동중개"
      ? <span data-loaded-badge="공동중개" className="mr-1 inline-block rounded bg-emerald-50 px-1.5 py-0.5 align-middle text-[10px] font-bold leading-tight text-[#077361]">공동중개</span>
      : sourceId ? <OwnPropertyBadge id={sourceId} /> : null}
    {visitAddressLabel(property)}
  </>;
}

// 원본은 연결 여부만 판단한다. 주소·금액은 일정에 저장한 사본을 표시한다.
export function AgendaPropertySummary({ property, selectedId, visit = false }: AddressProps & { visit?: boolean }) {
  const facts = visit ? [] : visitCardFacts(property).filter(f => f !== property.roomType);
  const summary = [visitCardSummary(property), ...facts].filter(Boolean).join(" · ");
  return (
    <span data-agenda-property-summary className="block min-w-0 break-keep [overflow-wrap:anywhere]">
      <span className={`block font-bold leading-snug ${visit ? "text-[14px]" : "text-[15px]"}`}>
        <VisitAddress property={property} selectedId={selectedId} />
      </span>
      {summary && <span className="mt-0.5 block text-[12px] leading-snug text-slate-600">{summary}</span>}
    </span>
  );
}
