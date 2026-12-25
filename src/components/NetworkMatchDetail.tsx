"use client";

import { Card } from "@/components/ui/Card";
import { DetailDealBadge, detailLabelBadgeClass } from "@/components/DetailDealBadge";
import { detailContactBox, detailContactLabel } from "@/components/DetailPhoneRow";
import { PhoneLink } from "@/components/PhoneLink";
import { conditionToneClass } from "@/components/ListConditionBadges";
import { displayRoomType } from "@/lib/constants";
import { formatMoney, formatPhone } from "@/lib/format";
import { conditionDetailParts, publicCustomerConditions, publicPropertyConditions } from "@/lib/listCardPresentation";
import { unreadBadgeText } from "@/lib/inquiryUnread";
import { compactPublicRegions, networkChatOpen, summarizeNetworkItem, type NetworkBaseKind, type NetworkMatchItem } from "@/lib/networkMatchClient";
import type { PublicNetworkCustomer, PublicNetworkProperty } from "@/lib/publicNetworkMatch";
import { formatCardAddress } from "@/lib/seoulRegions";

const box = "rounded-xl bg-[#F8FAFC] px-3 py-1";
const boxLabel = "text-[11px] font-bold text-gray-400";
const boxValue = "text-[13px] font-extrabold leading-snug tracking-tight text-gray-900 [overflow-wrap:anywhere]";
const staticRow = "relative flex min-h-[44px] w-full items-center justify-center rounded-xl border border-gray-200 bg-white px-3 pb-1 pt-2 text-center";

type Tone = keyof typeof conditionToneClass;

function Info({ label, value, testId }: { label: string; value: string; testId?: string }) {
  if (!value) return null;
  return (
    <div className={box} data-testid={testId}>
      <p className={boxLabel}>{label}</p>
      <p className={boxValue}>{value}</p>
    </div>
  );
}

/**
 * 협업 매칭 미리보기 — 상세 화면과 같은 구조를 공개 DTO 만으로 그린다.
 * 개인 데이터형(Property·Customer)으로 바꾸지 않으며, 주소·길안내는 연결하지 않는다.
 */
export function NetworkMatchDetail({ kind, item, ready, unread = 0, onChat, onCall, onCheckPhone, checkingPhone = false }: {
  kind: NetworkBaseKind;
  item: NetworkMatchItem;
  /** 최신 조회가 확인된 상태 — 아니면 번호를 보이지 않고 문의도 막는다 */
  ready: boolean;
  unread?: number;
  onChat: () => void;
  onCall: () => void;
  /** 확인된 번호가 없을 때 — 카드와 같은 확인·안내를 사용한다 */
  onCheckPhone: () => void;
  checkingPhone?: boolean;
}) {
  const property = kind === "customer" ? (item as PublicNetworkProperty) : null;
  const customer = kind === "property" ? (item as PublicNetworkCustomer) : null;
  const summary = summarizeNetworkItem(kind, item);
  const chatOpen = networkChatOpen(item);
  const phone = ready && summary.phone && /^[0-9]{8,11}$/.test(summary.phone) ? summary.phone : null;
  const amount = item.dealType && summary.title.startsWith(`${item.dealType} `)
    ? summary.title.slice(item.dealType.length + 1)
    : "금액 미입력";
  const roomType = displayRoomType(item.roomType ?? undefined, item.buildingKind ?? undefined);
  const location = property?.region ? formatCardAddress(property.region) : "";
  const rooms = [item.roomCount ? `방 ${item.roomCount}개` : "", item.bathroomCount ? `화장실 ${item.bathroomCount}개` : ""]
    .filter(Boolean)
    .join(" · ");
  const maintenance = property && property.maintenanceFee !== null
    ? [
        property.maintenanceFee ? formatMoney(property.maintenanceFee) : "없음",
        property.maintenanceIncludes.length ? `(${property.maintenanceIncludes.join(", ")})` : "",
      ].filter(Boolean).join(" ")
    : "";

  // 대출·보증보험·주차·엘베는 목록 카드와 같은 기준·색, 상세는 상태 문구까지(무관·불가·엘베 없음)
  const conditionRows = property ? publicPropertyConditions(property) : customer ? publicCustomerConditions(customer) : [[], []];
  const chips: { text: string; hidden: string; tone: Tone }[] = conditionRows.flat()
    .filter((chip) => chip.label !== "옵션")
    .map((chip) => {
      const parts = conditionDetailParts(chip);
      return { text: parts.visible, hidden: parts.hidden, tone: chip.tone };
    });
  if (property) for (const option of property.options) chips.push({ text: option, hidden: "", tone: "yes" });

  return (
    <Card data-testid="network-match-detail" className="space-y-1.5 !px-3 !pb-2.5 !pt-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <DetailDealBadge dealType={item.dealType ?? ""} details={[roomType === "-" ? "" : roomType, item.areaBand ? (customer ? `희망 ${item.areaBand}` : item.areaBand) : ""]} />
        <span className={`rounded-md px-2 py-1 text-[11px] font-bold leading-none text-white ${item.teamPrivate ? "bg-[#475569]" : "bg-[#0E7490]"}`}>{item.teamPrivate ? "팀원 비공유" : "협업공유"}</span>
      </div>

      <div className="space-y-2.5 pt-1.5">
        <div className={staticRow} data-testid="network-detail-agency">
          <span className={detailContactLabel}>등록 업체</span>
          <p className="text-[15px] font-extrabold leading-snug text-gray-900 [overflow-wrap:anywhere]">{summary.agencyName}</p>
        </div>
        {item.teamPrivate && (
          <p className="break-keep rounded-xl bg-[#F1F5F9] px-3 py-2.5 text-[13px] font-semibold leading-snug text-slate-700" data-testid="network-detail-team-private">
            팀원이 공유하지 않은 {property ? "매물" : "고객"}이라 요약만 보여요.
          </p>
        )}
        <div className={`grid gap-2 ${chatOpen ? "grid-cols-2" : "grid-cols-1"}`} data-testid="network-detail-contact">
          {phone ? (
            <PhoneLink phone={phone} showIcon={false} onCall={onCall} className={`${detailContactBox} !flex-col`}>
              <span className={detailContactLabel}>업체 전화</span>
              <span className="text-[16px] font-extrabold">전화 걸기</span>
              <span className="whitespace-nowrap text-[11px] font-bold tabular-nums">{formatPhone(phone)}</span>
            </PhoneLink>
          ) : (
            <button type="button" aria-busy={checkingPhone} onClick={onCheckPhone} className={detailContactBox}>
              <span className={detailContactLabel}>업체 전화</span>
              <span className="text-[16px] font-extrabold">{checkingPhone ? "확인 중..." : "전화 걸기"}</span>
            </button>
          )}
          {chatOpen && <button type="button" disabled={!ready} onClick={onChat} className={`${detailContactBox} disabled:opacity-50`}>
            <span className={detailContactLabel}>업체 문의</span>
            <span className="text-[16px] font-extrabold">
              채팅 문의
              {unread > 0 ? <span className="ml-1.5 rounded-full bg-[#DC2626] px-1.5 text-[11px] text-white">{unreadBadgeText(unread)}</span> : null}
            </span>
          </button>}
        </div>
      </div>

      <Info label="금액" value={amount} testId="network-detail-amount" />
      <Info label="매물 위치" value={location} testId="network-detail-location" />
      <Info label="희망 지역" value={customer ? compactPublicRegions(customer.preferredRegions) : ""} />
      <Info label="방 · 화장실" value={rooms} />
      <Info label="관리비" value={maintenance} />
      <Info label={customer ? "입주희망" : "입주 가능"} value={item.moveInLabel ?? ""} />

      {chips.length ? (
        <div className="flex flex-wrap gap-1">
          {chips.map((chip) => (
            <span key={chip.text} className={`inline-flex items-center rounded-full px-2.5 py-1.5 text-[13px] font-bold leading-none ${conditionToneClass[chip.tone]}`}>
              {chip.text}{chip.hidden && <span className="sr-only"> {chip.hidden}</span>}
            </span>
          ))}
        </div>
      ) : null}

      {item.registeredDate ? (
        <p className={`${detailLabelBadgeClass} w-fit`}>등록 {item.registeredDate.slice(5).replace("-", ".")}</p>
      ) : null}
    </Card>
  );
}
