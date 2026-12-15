"use client";

import { ListConditionBadges } from "@/components/ListConditionBadges";
import { PhoneHandsetIcon } from "@/components/PhoneLink";
import { dealBlockColor } from "@/lib/customerDetailFormat";
import { displayRoomType } from "@/lib/constants";
import { compactPublicRegions, summarizeNetworkItem, type NetworkBaseKind, type NetworkMatchItem } from "@/lib/networkMatchClient";
import { unreadBadgeText } from "@/lib/inquiryUnread";
import { listCardBudgetText, type ListConditionRows } from "@/lib/listCardPresentation";
import { formatCardAddress } from "@/lib/seoulRegions";
import type { PublicNetworkCustomer, PublicNetworkProperty } from "@/lib/publicNetworkMatch";
import { formatMoney } from "@/lib/format";
import unseenStyles from "@/components/CustomerUnseenBadge.module.css";
import { LastViewedBadge } from "@/components/CustomerDetailMatchCard";

const action = "relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-[#2A93A9]";
const icon = "flex h-9 w-10 items-center justify-center rounded-xl border-[1.5px] border-[#2A93A9] bg-white text-[#2A93A9]";

export const NETWORK_MATCH_CARD_BADGE_SPACE = 11;

export function NetworkMatchCompactCard({ kind, item, fresh = false, lastViewed = false, ready, unread = 0, onChat, onCall, onExclude, onCheckPhone, checkingPhone = false }: {
  kind: NetworkBaseKind; item: NetworkMatchItem; fresh?: boolean; lastViewed?: boolean; ready: boolean; unread?: number;
  onChat: () => void; onCall: () => void; onExclude?: () => void;
  /** 확인된 번호가 없을 때 — 최신 조회로 확인한 뒤 결과를 안내한다 */
  onCheckPhone: () => void;
  checkingPhone?: boolean;
}) {
  const property = kind === "customer" ? item as PublicNetworkProperty : null;
  const customer = kind === "property" ? item as PublicNetworkCustomer : null;
  const summary = summarizeNetworkItem(kind, item);
  const amount = listCardBudgetText({
    dealType: item.dealType ?? "",
    deposit: property?.deposit ?? customer?.deposit.from ?? undefined,
    depositTo: customer?.deposit.to ?? undefined,
    monthlyRent: property?.monthlyRent ?? customer?.monthlyRent.from ?? undefined,
    monthlyRentTo: customer?.monthlyRent.to ?? undefined,
  }) || "금액 미입력";
  const region = property?.region ? formatCardAddress(property.region) : customer ? compactPublicRegions(customer.preferredRegions) : "";
  const facts = [item.areaBand ? (customer ? `희망 ${item.areaBand}` : item.areaBand) : "", item.roomCount ? `방 ${item.roomCount}` : "", item.bathroomCount ? `화 ${item.bathroomCount}` : "",
    property?.maintenanceFee != null ? `관리비 ${formatMoney(property.maintenanceFee)}` : ""].filter(Boolean);
  const rows: ListConditionRows = [[], []];
  const add = (label: string, value: string | null, tone: "yes" | "no" | "neutral") => { if (value) rows[1].push({ label, value, tone }); };
  if (property) {
    if (property.dealType !== "매매" && property.parking) add("주차", property.parking === "유" ? "가능" : "불가", property.parking === "유" ? "yes" : "no");
    if (property.elevator !== null) add("엘베", property.elevator ? "유" : "무", property.elevator ? "yes" : "no");
    if (property.options.length) add("옵션", "유", "yes");
  }
  if (customer) {
    if (customer.dealType !== "매매" && customer.wantsParking) add("주차", customer.wantsParking === "유" ? "필요" : "무관", customer.wantsParking === "유" ? "yes" : "neutral");
    if (customer.wantsElevator) add("엘베", customer.wantsElevator === "유" ? "필요" : "무관", customer.wantsElevator === "유" ? "yes" : "neutral");
  }
  const phone = ready && summary.phone && /^[0-9]{8,11}$/.test(summary.phone) ? summary.phone : null;
  // 방금 본 카드에는 이전 미확인 표시를 겹치지 않는다
  const unseen = fresh && !lastViewed;
  return (
    <div className="relative" style={{ paddingTop: NETWORK_MATCH_CARD_BADGE_SPACE }}>
      <div className="pointer-events-none absolute inset-x-3 top-0 z-[2] flex justify-between gap-1">
        {lastViewed ? <LastViewedBadge /> : unseen ? <span className={`inline-flex h-[22px] items-center rounded-md bg-[#C2410C] px-2 text-[11px] font-extrabold text-white ${unseenStyles.shine}`}>새 매칭</span> : <span />}
        <span className="inline-flex h-[22px] items-center rounded-md border border-[#0E7490] bg-[#0E7490] px-2 text-[11px] font-bold text-white">협업공유</span>
      </div>
      <article data-testid="network-compact-card" className={`flex min-h-[96px] overflow-hidden rounded-xl border bg-white ${unseen ? unseenStyles.unseenCard : "border-gray-200"}`}>
        <div style={{ backgroundColor: dealBlockColor(item.dealType) }} className="flex w-[68px] shrink-0 flex-col items-center justify-center gap-1 px-1 py-2 text-center text-white">
          <span className="text-[20px] font-extrabold leading-none">{item.dealType}</span>
          <span className="max-w-full break-keep text-[12px] font-bold leading-tight [overflow-wrap:anywhere]">{displayRoomType(item.roomType ?? undefined, item.buildingKind ?? undefined)}</span>
        </div>
        <div className="flex min-w-0 flex-1 flex-col px-2.5 pb-1 pt-3">
          <div className="flex min-w-0 items-start gap-1">
            <div className="min-w-0 flex-1 space-y-px">
              {region && <p className="break-keep text-[17px] font-extrabold leading-[1.15] text-gray-900 [overflow-wrap:anywhere]">{region}</p>}
              {facts.length > 0 && <p className="break-keep text-[12.5px] font-semibold leading-[1.15] text-gray-600">{facts.join(" · ")}</p>}
              {item.moveInLabel && <p className="text-[12px] font-semibold leading-[1.15] text-gray-600">{item.moveInLabel === "공실" || item.moveInLabel === "협의 가능" ? `입주 ${item.moveInLabel}` : item.moveInLabel}</p>}
            </div>
            <div className="flex shrink-0 items-start">
              <button type="button" data-testid="network-card-chat" aria-label={unread ? `채팅 문의, 미읽음 ${unread}건` : "채팅 문의"} disabled={!ready} className={`${action} disabled:opacity-50`} onClick={(e) => { e.stopPropagation(); onChat(); }}>
                <span className={icon}><svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M5 4h14a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-7l-6 3v-3H5a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3Z"/><circle cx="8" cy="11" r=".8"/><circle cx="12" cy="11" r=".8"/><circle cx="16" cy="11" r=".8"/></svg></span>
                {unread > 0 && <span data-testid="network-card-unread" className="absolute right-0 top-0 min-w-[17px] rounded-full border border-white bg-[#DC2626] px-1 text-center text-[10px] font-extrabold leading-[15px] text-white">{unreadBadgeText(unread)}</span>}
              </button>
              {phone ? (
                <a href={`tel:${phone}`} aria-label="협업업체 전화" className={action} onClick={(e) => { e.stopPropagation(); onCall(); }}>
                  <span className={icon}><PhoneHandsetIcon className="h-[22px] w-[22px]" /></span>
                </a>
              ) : (
                <button type="button" aria-label="협업업체 전화 확인" aria-busy={checkingPhone} className={`${action} ${checkingPhone ? "animate-pulse" : ""}`} onClick={(e) => {
                  e.stopPropagation();
                  onCheckPhone();
                }}>
                  <span className={icon}><PhoneHandsetIcon className="h-[22px] w-[22px]" /></span>
                </button>
              )}
            </div>
          </div>
          <ListConditionBadges rows={rows} />
          <p className="mt-auto break-keep pt-px text-right text-[20px] font-extrabold leading-[1.1] tracking-tight text-gray-900 [overflow-wrap:anywhere] max-[340px]:text-[17px]">{amount}</p>
          <div className="mt-px flex min-w-0 items-center justify-end gap-1">
            {onExclude && <button type="button" aria-label="매칭에서 제외" className="mr-auto shrink-0 text-[11px] font-semibold text-gray-500" onClick={(e) => { e.stopPropagation(); onExclude(); }}>매칭에서 제외</button>}
            <p className="min-w-0 truncate text-right text-[9px] leading-none text-[#6B7280]">{item.registeredDate ? `${item.registeredDate.slice(5).replace("-", ".")} · ` : ""}{item.agency.name}</p>
          </div>
        </div>
      </article>
    </div>
  );
}
