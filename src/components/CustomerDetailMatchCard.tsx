"use client";

import type { ReactNode } from "react";
import unseenStyles from "@/components/CustomerUnseenBadge.module.css";
import { displayRoomType } from "@/lib/constants";
import { formatCardAddress } from "@/lib/seoulRegions";
import { formatPropertyPlaceLine } from "@/lib/propertyRoomNo";
import { resolveMatchAgencyContact } from "@/lib/matchAgencyContact";
import {
  dealBlockColor,
  detailAmountText,
  networkDetailFacts,
  propertyDetailFacts,
} from "@/lib/customerDetailFormat";
import type { ListedProperty } from "@/lib/types";
import type { PublicNetworkProperty } from "@/lib/publicNetworkMatch";

/** 고객 상세 전용 매칭 카드 — 왼쪽 룸타입+거래종류 색 블록, 오른쪽 금액(우측 정렬)·위치·핵심 정보 */

function CardShell({
  dealType,
  typeText,
  isNew,
  lastViewed,
  right,
  children,
}: {
  dealType?: string | null;
  typeText: string;
  isNew?: boolean;
  lastViewed?: boolean;
  right?: ReactNode;
  children: ReactNode;
}) {
  // 방금 본 카드에는 이전 미확인 표시를 겹치지 않는다
  const unseen = Boolean(isNew) && !lastViewed;
  return (
    <article
      className={[
        "flex overflow-hidden rounded-[14px] bg-white shadow-sm",
        unseen ? `ring-1 ring-[#C2410C] ${unseenStyles.unseenCard}` : "ring-1 ring-sky-100",
      ].join(" ")}
    >
      <div
        className="flex w-[68px] shrink-0 flex-col items-center justify-center gap-1 px-1 py-3 text-center text-white"
        style={{ backgroundColor: dealBlockColor(dealType) }}
        data-testid="detail-match-type-block"
      >
        {dealType ? (
          <span data-testid="detail-match-deal" className="max-w-full text-[20px] font-extrabold leading-none [overflow-wrap:anywhere]">
            {dealType}
          </span>
        ) : null}
        <span data-testid="detail-match-room" className="max-w-full text-center text-[12px] font-bold leading-tight [overflow-wrap:anywhere]">
          {typeText}
        </span>
      </div>
      <div className="min-w-0 flex-1 px-3 py-2.5">
        {lastViewed ? (
          <p className="mb-1 leading-none">
            <LastViewedBadge />
          </p>
        ) : unseen ? (
          <p className="mb-1 text-[11px] leading-none">
            <span
              data-testid="detail-match-new"
              className={[
                "inline-block rounded px-1.5 text-[11px] font-extrabold leading-none text-[#C2410C] ring-1 ring-[#EA580C]/40",
                unseenStyles.shine,
              ].join(" ")}
            >
              새 매칭
            </span>
          </p>
        ) : null}
        {children}
        {right ? <div className="relative z-[1] mt-1.5 flex justify-end">{right}</div> : null}
      </div>
    </article>
  );
}

/** 고객 상세에서 가장 최근에 연 매물 카드 표시 — 새 매칭 배지 자리를 쓴다 */
export function LastViewedBadge({ className = "" }: { className?: string }) {
  return (
    <span
      data-testid="match-last-viewed"
      className={`inline-flex h-[22px] shrink-0 items-center rounded-md border border-[#5EEAD4] bg-[#CCFBF1] px-2 text-[11px] font-extrabold leading-none text-[#0F766E] ${className}`}
    >
      방금 본 매물
    </span>
  );
}

function Amount({ text }: { text: string }) {
  if (!text) return null;
  return (
    <p
      data-testid="detail-match-amount"
      title={text}
      className="whitespace-nowrap text-right text-[clamp(15px,5.2vw,20px)] font-extrabold leading-tight tracking-tight text-gray-900"
    >
      {text}
    </p>
  );
}

function Facts({ items }: { items: string[] }) {
  if (items.length === 0) return null;
  return (
    <p className="mt-1 break-words text-[12.5px] font-semibold leading-snug text-gray-600">
      {items.join(" · ")}
    </p>
  );
}

export function DetailPropertyMatchCard({
  property: p,
  partner,
  isNew,
  lastViewed,
  right,
}: {
  property: ListedProperty;
  partner: boolean;
  isNew: boolean;
  lastViewed?: boolean;
  right?: ReactNode;
}) {
  const typeLabel = displayRoomType(p.roomType, p.buildingKind);
  const typeText = typeLabel && typeLabel !== "-" ? typeLabel : "유형";
  const address = formatCardAddress((p.address ?? "").trim()) || "주소 미입력";
  const room = formatPropertyPlaceLine(p) || "";
  const source = partner ? resolveMatchAgencyContact(p).shopName : p.hasPartnerAgency ? p.partnerAgency?.name?.trim() : "";
  return (
    <CardShell dealType={p.dealType} typeText={typeText} isNew={isNew} lastViewed={lastViewed} right={right}>
      <Amount text={detailAmountText(p.dealType, p.deposit, p.monthlyRent)} />
      <p className="mt-1 break-words text-[14px] font-bold leading-snug text-gray-800">
        {address}
        {room ? <span className="ml-1.5 text-[12px] font-semibold text-gray-500">{room}</span> : null}
      </p>
      <Facts items={propertyDetailFacts(p)} />
      {source ? <p className="mt-1 truncate text-[11px] font-semibold text-gray-400">{source}</p> : null}
    </CardShell>
  );
}

export function DetailNetworkMatchCard({
  item,
  isNew,
  right,
}: {
  item: PublicNetworkProperty;
  isNew: boolean;
  right?: ReactNode;
}) {
  const typeLabel = displayRoomType(item.roomType ?? undefined, item.buildingKind ?? undefined);
  const typeText = typeLabel && typeLabel !== "-" ? typeLabel : "유형";
  return (
    <CardShell dealType={item.dealType} typeText={typeText} isNew={isNew} right={right}>
      <Amount text={detailAmountText(item.dealType, item.deposit, item.monthlyRent)} />
      {item.region ? (
        <p className="mt-1 break-words text-[14px] font-bold leading-snug text-gray-800">{item.region}</p>
      ) : null}
      <Facts items={networkDetailFacts(item)} />
      <p className="mt-1 truncate text-[11px] font-semibold text-gray-400">
        {item.agency.name}
        {item.registeredDate ? ` · ${item.registeredDate} 등록` : ""}
      </p>
    </CardShell>
  );
}
