"use client";

import { useState } from "react";
import { Card } from "@/components/ui/Card";
import { Modal } from "@/components/ui/Modal";
import { formatDepositRent } from "@/lib/format";
import { formatSavedDate } from "@/lib/date";
import { formatCardAddress } from "@/lib/seoulRegions";
import { propertyListBaseAddress } from "@/lib/propertyRoomNo";
import { PropertyListAddress } from "@/components/PropertyListAddress";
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
}: {
  /** 같은 호실 키의 최신 조회 결과 (2건 이상) */
  items: ListedProperty[];
  viewerId?: string;
  onOpen: (property: ListedProperty) => void;
  onNavigate: (address: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const first = items[0];
  if (!first) return null;
  const address = formatCardAddress(propertyListBaseAddress(first.address)) || "주소 미입력";

  return (
    <>
      {/* 각 원본 ID 의 scrollShare 타겟이 이 묶음 카드로 이어지게 한다 */}
      {items.slice(1).map((p) => (
        <span key={p.id} id={`list-property-${p.id}`} aria-hidden />
      ))}
      <Card className="space-y-1">
        <PropertyListAddress address={first.address} onNavigate={onNavigate} />
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex min-h-11 w-full items-center justify-end text-left"
          aria-label={`${address} 등록 ${items.length}건`}
        >
          <span className="shrink-0 rounded-full bg-[#EAF2FE] px-2.5 py-0.5 text-[12px] font-bold text-[#3182F6]">
            등록 {items.length}건
          </span>
        </button>
      </Card>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`등록 ${items.length}건`}
        description={address}
      >
        <ul className="max-h-[60vh] space-y-2 overflow-y-auto">
          {items.map((p) => {
            const money = formatDepositRent(
              p.dealType ?? "",
              p.deposit,
              p.monthlyRent
            ).trim();
            const sharer = teamSharerLabel(p.createdByName, p.createdBy, viewerId);
            return (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpen(p);
                  }}
                  className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-left active:scale-[0.99]"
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
              </li>
            );
          })}
        </ul>
      </Modal>
    </>
  );
}
