"use client";

import { PhoneHandsetIcon } from "@/components/PhoneLink";
import { RoundActionIcon } from "@/components/ListPageCard";
import { formatPhone, toTelHref } from "@/lib/format";
import type { PropertyListPhoneContact } from "@/lib/propertyListContacts";

const buttonClass = "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-[#2A93A9]";

/** round: 고객·매물리스트 페이지의 원형 버튼 */
type ActionLook = "square" | "round";

function Icon({ look }: { look: ActionLook }) {
  if (look === "round") return <RoundActionIcon tone="phone"><PhoneHandsetIcon className="h-[21px] w-[21px]" /></RoundActionIcon>;
  return (
    <span className="flex h-9 w-10 items-center justify-center rounded-xl border-[1.5px] border-[#2A93A9] bg-white text-[#2A93A9]">
      <PhoneHandsetIcon className="h-[22px] w-[22px]" />
    </span>
  );
}

/** 대표 묶음 카드처럼 한 번호를 확정할 수 없을 때 선택창을 여는 동일 아이콘. */
export function PropertyListPhoneSelectButton({ label, onSelect, look = "square" }: { label: string; onSelect: () => void; look?: ActionLook }) {
  return (
    <button type="button" data-testid="property-card-phone" aria-label={label} className={buttonClass}
      onClick={(event) => { event.stopPropagation(); onSelect(); }}>
      <Icon look={look} />
    </button>
  );
}

export function PropertyListPhoneButton({
  contacts,
  onSelect,
  onCall,
  look = "square",
}: {
  contacts: readonly PropertyListPhoneContact[];
  onSelect?: () => void;
  onCall?: () => void;
  look?: ActionLook;
}) {
  if (contacts.length > 1 && onSelect) {
    return <PropertyListPhoneSelectButton look={look} label="전화할 대상 선택" onSelect={onSelect} />;
  }
  const contact = contacts.length === 1 ? contacts[0] : undefined;
  if (!contact) return null;
  return (
    <a href={toTelHref(contact.phone)} aria-label={`전화 걸기 ${formatPhone(contact.phone)} (${contact.label})`}
      data-testid="property-card-phone" onClick={(event) => { event.stopPropagation(); onCall?.(); }} className={buttonClass}>
      <Icon look={look} />
    </a>
  );
}

/** 전화와 같은 시각 크기/44px 터치 영역, 실제 주소 경로만 실행. */
export function PropertyListNaviButton({ onNavigate, look = "square" }: { onNavigate: () => void; look?: ActionLook }) {
  const arrow = (className: string) => <svg viewBox="0 0 20 20" fill="currentColor" className={className} aria-hidden="true"><path d="M18 2 11 18l-2.4-6.6L2 9 18 2Z"/></svg>;
  return (
    <button type="button" data-testid="property-card-navi" aria-label="네비게이션" className={buttonClass}
      onClick={(event) => { event.stopPropagation(); onNavigate(); }}>
      {look === "round" ? <RoundActionIcon tone="navi">{arrow("h-[21px] w-[21px]")}</RoundActionIcon> : (
        <span className="flex h-9 w-10 items-center justify-center rounded-xl border-[1.5px] border-[#2A93A9] bg-white text-[#2A93A9]">
          {arrow("h-[22px] w-[22px]")}
        </span>
      )}
    </button>
  );
}
