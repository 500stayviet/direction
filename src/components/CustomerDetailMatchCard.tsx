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
import { ListConditionBadges } from "@/components/ListConditionBadges";
import { propertyListConditions, publicPropertyConditions, type ListConditionRows } from "@/lib/listCardPresentation";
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

/** 매칭 제외 — 글자 대신 작은 빼기 원형 아이콘. 접근성 이름·툴팁·32px 클릭 영역을 갖고 카드 이벤트로 번지지 않는다. */
export function ExcludeIconButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label="매칭에서 제외"
      title="매칭에서 제외"
      data-testid="match-exclude-button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClick();
      }}
      className="group relative z-20 -my-1.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#2A93A9]"
    >
      <span aria-hidden="true" className="flex h-[22px] w-[22px] items-center justify-center rounded-full border border-gray-300 bg-white text-gray-500 transition-colors group-hover:border-red-300 group-hover:text-red-500">
        <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><path d="M6 12h12" /></svg>
      </span>
    </button>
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

/** 대출·주차·엘리베이터는 아래 조건 배지가 대신 보여 주므로 사실 줄에서 중복을 뺀다(상가 대출 포함) */
const withoutConditionFacts = (items: string[]) => items.filter((f) => !/^(대출|주차|엘리베이터) /.test(f));

function Conditions({ rows }: { rows: ListConditionRows }) {
  if (!rows[0].length && !rows[1].length) return null;
  // 배지 자체의 위 간격(4px)만 사용한다 — 감싸는 여백과 중복되지 않게
  return <ListConditionBadges rows={rows} />;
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
      <Facts items={withoutConditionFacts(propertyDetailFacts(p))} />
      <Conditions rows={propertyListConditions(p)} />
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
      <Facts items={withoutConditionFacts(networkDetailFacts(item))} />
      <Conditions rows={publicPropertyConditions(item)} />
      <p className="mt-1 truncate text-[11px] font-semibold text-gray-400">
        {item.agency.name}
        {item.registeredDate ? ` · ${item.registeredDate} 등록` : ""}
      </p>
    </CardShell>
  );
}
