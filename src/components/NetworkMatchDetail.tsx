"use client";

import { Card } from "@/components/ui/Card";
import { DetailDealBadge, detailLabelBadgeClass } from "@/components/DetailDealBadge";
import { detailContactBox, detailContactLabel } from "@/components/DetailPhoneRow";
import { PhoneLink } from "@/components/PhoneLink";
import { conditionToneClass } from "@/components/ListConditionBadges";
import { displayRoomType } from "@/lib/constants";
import { formatMoney, formatPhone } from "@/lib/format";
import { unreadBadgeText } from "@/lib/inquiryUnread";
import { compactPublicRegions, summarizeNetworkItem, type NetworkBaseKind, type NetworkMatchItem } from "@/lib/networkMatchClient";
import type { PublicNetworkCustomer, PublicNetworkProperty } from "@/lib/publicNetworkMatch";
import { formatCardAddress } from "@/lib/seoulRegions";

const box = "rounded-xl bg-[#F8FAFC] px-3 py-1.5";
const boxLabel = "text-[12px] font-bold text-gray-400";
const boxValue = "text-[14px] font-extrabold leading-snug tracking-tight text-gray-900 [overflow-wrap:anywhere]";
const staticRow = "relative flex min-h-[48px] w-full items-center justify-center rounded-xl border border-gray-200 bg-white px-3 pb-1.5 pt-2.5 text-center";

type Tone = keyof typeof conditionToneClass;

function Info({ label, value }: { label: string; value: string }) {
  if (!value) return null;
  return (
    <div className={box}>
      <p className={boxLabel}>{label}</p>
      <p className={boxValue}>{value}</p>
    </div>
  );
}

/**
 * 협업 매칭 미리보기 — 상세 화면과 같은 구조를 공개 DTO 만으로 그린다.
 * 개인 데이터형(Property·Customer)으로 바꾸지 않으며, 주소·길안내는 연결하지 않는다.
 */
export function NetworkMatchDetail({ kind, item, ready, unread = 0, onChat, onCheckPhone, checkingPhone = false }: {
  kind: NetworkBaseKind;
  item: NetworkMatchItem;
  /** 최신 조회가 확인된 상태 — 아니면 번호를 보이지 않고 문의도 막는다 */
  ready: boolean;
  unread?: number;
  onChat: () => void;
  /** 확인된 번호가 없을 때 — 카드와 같은 확인·안내를 사용한다 */
  onCheckPhone: () => void;
  checkingPhone?: boolean;
}) {
  const property = kind === "customer" ? (item as PublicNetworkProperty) : null;
  const customer = kind === "property" ? (item as PublicNetworkCustomer) : null;
  const summary = summarizeNetworkItem(kind, item);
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

  const chips: { text: string; tone: Tone }[] = [];
  if (property) {
    if (property.dealType !== "매매" && property.parking) {
      chips.push({ text: `주차 ${property.parking === "유" ? "가능" : "불가"}`, tone: property.parking === "유" ? "yes" : "no" });
    }
    if (property.elevator !== null) {
      chips.push({ text: `엘리베이터 ${property.elevator ? "유" : "무"}`, tone: property.elevator ? "yes" : "no" });
    }
    for (const option of property.options) chips.push({ text: option, tone: "yes" });
  }
  if (customer) {
    if (customer.dealType !== "매매" && customer.wantsParking) {
      chips.push({ text: `주차 ${customer.wantsParking === "유" ? "필요" : "무관"}`, tone: customer.wantsParking === "유" ? "yes" : "neutral" });
    }
    if (customer.wantsElevator) {
      chips.push({ text: `엘리베이터 ${customer.wantsElevator === "유" ? "필요" : "무관"}`, tone: customer.wantsElevator === "유" ? "yes" : "neutral" });
    }
  }

  return (
    <Card data-testid="network-match-detail" className="space-y-2 !px-3 !pb-3 !pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <DetailDealBadge dealType={item.dealType ?? ""} details={[roomType === "-" ? "" : roomType, item.areaBand ? (customer ? `희망 ${item.areaBand}` : item.areaBand) : ""]} />
        <span className="rounded-md bg-[#0E7490] px-2 py-1 text-[11px] font-bold leading-none text-white">협업공유</span>
      </div>

      <div className="space-y-3.5 pt-2.5">
        <div className={staticRow} data-testid="network-detail-agency">
          <span className={detailContactLabel}>등록 업체</span>
          <p className="text-[16px] font-extrabold leading-snug text-gray-900 [overflow-wrap:anywhere]">{summary.agencyName}</p>
        </div>
        <div className="grid grid-cols-2 gap-2" data-testid="network-detail-contact">
          {phone ? (
            <PhoneLink phone={phone} showIcon={false} className={`${detailContactBox} !flex-col`}>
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
          <button type="button" disabled={!ready} onClick={onChat} className={`${detailContactBox} disabled:opacity-50`}>
            <span className={detailContactLabel}>업체 문의</span>
            <span className="text-[16px] font-extrabold">
              채팅 문의
              {unread > 0 ? <span className="ml-1.5 rounded-full bg-[#DC2626] px-1.5 text-[11px] text-white">{unreadBadgeText(unread)}</span> : null}
            </span>
          </button>
        </div>
        {location ? (
          <div className={staticRow} data-testid="network-detail-location">
            <span className={detailContactLabel}>매물 위치</span>
            <p className="text-[15px] font-extrabold leading-snug text-gray-900 [overflow-wrap:anywhere]">{location}</p>
          </div>
        ) : null}
      </div>

      <Info label="금액" value={amount} />
      <Info label="희망 지역" value={customer ? compactPublicRegions(customer.preferredRegions) : ""} />
      <Info label="방 · 화장실" value={rooms} />
      <Info label="관리비" value={maintenance} />
      <Info label={customer ? "입주희망" : "입주 가능"} value={item.moveInLabel ?? ""} />

      {chips.length ? (
        <div className="flex flex-wrap gap-1.5">
          {chips.map((chip) => (
            <span key={chip.text} className={`inline-flex items-center rounded-full px-3 py-1.5 text-[14px] font-bold leading-none ${conditionToneClass[chip.tone]}`}>
              {chip.text}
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
