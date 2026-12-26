"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { formatDepositRent } from "@/lib/format";
import { formatSavedDate } from "@/lib/date";
import { formatCardAddress } from "@/lib/seoulRegions";
import { propertyListBaseAddress, propertyListPlaceLine } from "@/lib/propertyRoomNo";
import { PropertyListAddress, PropertyListPlace } from "@/components/PropertyListAddress";
import { PropertyListNaviButton, PropertyListPhoneButton, PropertyListPhoneSelectButton } from "@/components/PropertyListPhoneButton";
import { canRecheckSharedPhone, propertyListPhoneContacts } from "@/lib/propertyListContacts";
import { teamSharerLabel } from "@/lib/teamActionGuard";
import type { ListedProperty } from "@/lib/types";

/**
 * `팀만 공유중` 탭에서 같은 호실로 묶인 등록 건(2건 이상) 대표 카드.
 * 묶음은 화면에서만 만들며 저장된 기록은 합치지 않는다. 개별 작업(완료·공유 변경)은
 * 등록 건을 골라 상세로 들어간 뒤 수행한다 — 대표 카드에는 스와이프 작업을 두지 않는다.
 */
export function TeamPropertyGroupCard({
  items,
  viewerId,
  onOpen,
  onNavigate,
  onPhoneChoice,
}: {
  /** 같은 호실 키의 최신 조회 결과 (2건 이상) */
  items: ListedProperty[];
  viewerId?: string;
  onOpen: (property: ListedProperty) => void;
  onNavigate: (address: string) => void;
  onPhoneChoice: (propertyId: string) => void;
}) {
  const [mode, setMode] = useState<"detail" | "phone" | null>(null);
  const first = items[0];
  if (!first) return null;
  const address = formatCardAddress(propertyListBaseAddress(first.address)) || "주소 미입력";
  const firstPlace = propertyListPlaceLine(first);
  const place = items.every((p) => propertyListPlaceLine(p) === firstPlace) ? firstPlace : "";
  const callable = items.filter((p) => propertyListPhoneContacts(p).length > 0 || canRecheckSharedPhone(p, viewerId));
  const visibleItems = mode === "phone" ? callable : items;
  const phoneButton = (p: ListedProperty, onSelect: () => void, look: "square" | "round" = "square") => {
    const contacts = propertyListPhoneContacts(p);
    return contacts.length === 0 && canRecheckSharedPhone(p, viewerId)
      ? <PropertyListPhoneSelectButton look={look} label="공유 연락처 확인" onSelect={onSelect} />
      : <PropertyListPhoneButton look={look} contacts={contacts} onSelect={onSelect} />;
  };

  return (
    <>
      {/* 각 원본 ID 의 scrollShare 타겟이 이 묶음 카드로 이어지게 한다 */}
      {items.slice(1).map((p) => (
        <span key={p.id} id={`list-property-${p.id}`} aria-hidden />
      ))}
      <article className="rounded-[15px] border border-[#D8E0E9] bg-white px-3 pb-0.5 pt-2 max-[370px]:px-[9px]">
        <div className="flex items-start gap-1">
          <div className="min-w-0 flex-1">
            <PropertyListAddress look="page" address={first.address} />
            <PropertyListPlace look="page" place={place} />
          </div>
          <div data-testid="property-card-actions" className="flex shrink-0 items-start gap-0.5 empty:hidden">
          {propertyListBaseAddress(first.address) ? <PropertyListNaviButton look="round" onNavigate={() => onNavigate(propertyListBaseAddress(first.address))} /> : null}
          {callable.length === 1 ? (
            phoneButton(callable[0], () => onPhoneChoice(callable[0].id), "round")
          ) : callable.length > 1 ? (
            <PropertyListPhoneSelectButton look="round" label="전화할 등록건 선택" onSelect={() => setMode("phone")} />
          ) : null}
          </div>
        </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setMode("detail")}
              className="inline-flex min-h-11 max-w-full items-center justify-end rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-[#4A7BF4]"
              aria-label={`${address} 등록 ${items.length}건`}
            >
              <span className="shrink-0 rounded-md border border-[#C7D8FC] bg-[#EEF5FF] px-[9px] py-1 text-[12px] font-bold leading-none text-[#2356BB]">
                등록 {items.length}건
              </span>
            </button>
          </div>
      </article>
      <Modal
        open={mode !== null}
        onClose={() => setMode(null)}
        title={mode === "phone" ? "전화할 등록건 선택" : `등록 ${items.length}건`}
        description={address}
      >
        {mode === "phone" ? <p className="mb-2 text-[12px] text-gray-500">전화할 등록건의 전화 아이콘을 누르세요.</p> : null}
        <ul className="max-h-[60vh] space-y-2 overflow-y-auto">
          {visibleItems.map((p) => {
            const money = formatDepositRent(
              p.dealType ?? "",
              p.deposit,
              p.monthlyRent
            ).trim();
            const sharer = teamSharerLabel(p.createdByName, p.createdBy, viewerId);
            return (
              <li key={p.id} className="flex min-w-0 items-center gap-1 rounded-xl border border-gray-200 bg-white pr-1">
                <button
                  type="button"
                  onClick={() => {
                    setMode(null);
                    onOpen(p);
                  }}
                  className="min-w-0 flex-1 rounded-xl px-3 py-2.5 text-left active:scale-[0.99]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-[14px] font-bold text-gray-900">
                      {sharer || "등록자"}
                    </span>
                    <span className="shrink-0 text-[12px] text-gray-400">
                      {formatSavedDate(p.createdAt)}
                    </span>
                  </div>
                  <p className="mt-0.5 break-words text-[13px] font-semibold text-gray-700">
                    {[p.dealType, money && money !== "-" ? money : ""]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </button>
                {phoneButton(p, () => { setMode(null); onPhoneChoice(p.id); })}
              </li>
            );
          })}
        </ul>
        {mode === "phone" ? <Button variant="secondary" fullWidth className="mt-3 !min-h-9 !py-1.5" onClick={() => setMode(null)}>취소</Button> : null}
      </Modal>
    </>
  );
}
