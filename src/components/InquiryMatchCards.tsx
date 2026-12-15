"use client";

import { memo, useEffect, useLayoutEffect, useState } from "react";
import { DetailDealBadge, detailLabelBadgeClass } from "@/components/DetailDealBadge";
import { conditionToneClass } from "@/components/ListConditionBadges";
import { Modal } from "@/components/ui/Modal";
import { dealBlockColor } from "@/lib/customerDetailFormat";
import { formatMoney } from "@/lib/format";
import {
  matchAmountText, matchFacts, matchLabel, matchRegionText, matchTags, matchTypeText,
  type InquiryMatchCards, type InquiryMatchSide, type MatchKind, type MatchOwner,
} from "@/lib/inquiryMatchCards";
import type { PublicNetworkCustomer, PublicNetworkProperty } from "@/lib/publicNetworkMatch";

const box = "rounded-xl bg-[#F8FAFC] px-3 py-1";

function Info({ label, value }: { label: string; value: string }) {
  if (!value) return null;
  return (
    <div className={box}>
      <p className="text-[11px] font-bold text-gray-400">{label}</p>
      <p className="text-[13px] font-extrabold leading-snug tracking-tight text-gray-900 [overflow-wrap:anywhere]">{value}</p>
    </div>
  );
}

const chipClass = (owner: MatchOwner) =>
  `shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-bold leading-none ${owner === "mine" ? "bg-[#425873] text-white" : "bg-[#EEF2F6] text-[#47586B]"}`;

/** 축소 카드 한 장 — 선택하면 이 한 장의 공개 상세만 모달로 연다. 연락·이동·제외 동작은 없다. */
function MiniCard({ side, onOpen }: { side: InquiryMatchSide; onOpen: () => void }) {
  const label = matchLabel(side);
  const tags = matchTags(side);
  const facts = matchFacts(side);
  // 고객은 입주 희망 조건, 매물은 옵션 유 요약을 한 줄에 더한다
  if (side.kind === "customer" && side.item.moveInLabel) facts.push(`입주 ${side.item.moveInLabel}`);
  if (side.kind === "property") {
    const n = (side.item as PublicNetworkProperty).options.length;
    if (n > 0) facts.push(`옵션 유 ${n}`);
  }
  const type = matchTypeText(side);
  return (
    <button
      type="button" onClick={onOpen} aria-haspopup="dialog" aria-label={`${label} 상세`} data-testid={`inquiry-match-${side.owner}`}
      className="flex w-full min-w-0 items-stretch overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-[0_1px_2px_rgba(22,33,57,0.04)] outline-none focus-visible:ring-2 focus-visible:ring-[#0E7490]"
    >
      <span style={{ backgroundColor: dealBlockColor(side.item.dealType) }} className="flex w-12 shrink-0 flex-col items-center justify-center px-1 py-1.5 text-center text-white max-[325px]:w-[41px]">
        <span className="text-[15px] font-extrabold leading-none max-[325px]:text-[14px]">{side.item.dealType ?? ""}</span>
        {type && <span className="mt-1 max-w-full break-words text-[11px] font-bold leading-tight">{type}</span>}
      </span>
      <span className="grid min-w-0 flex-1 gap-[3px] px-[9px] py-[7px] max-[325px]:px-1.5">
        <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
          <span className={chipClass(side.owner)}>{label}</span>
          <strong className="min-w-0 break-keep text-[14px] font-bold leading-tight text-gray-900 [overflow-wrap:anywhere] max-[325px]:text-[12px]">{matchRegionText(side) || "지역 미입력"}</strong>
          <b className="ml-auto text-[15px] font-extrabold tracking-[-0.045em] text-gray-900 max-[325px]:text-[13px]">{matchAmountText(side)}</b>
        </span>
        {facts.length > 0 && <span className="break-keep text-[11.5px] font-semibold leading-tight text-[#515E70] max-[325px]:text-[11px]">{facts.join(" · ")}</span>}
        <span className="flex flex-wrap items-center gap-1">
          {tags.slice(0, 3).map((t) => (
            <span key={t.text} className={`rounded-[5px] px-[5px] py-px text-[10.5px] font-bold ${t.tone === "neutral" ? "bg-gray-100 text-gray-600" : t.tone === "no" ? "bg-red-50 text-red-700" : "bg-[#E8F8F1] text-[#087443]"}`}>
              {t.text.replace("엘리베이터", "엘베")}
            </span>
          ))}
          <svg viewBox="0 0 24 24" className="ml-auto h-[15px] w-[15px] text-[#8292A5]" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
        </span>
      </span>
    </button>
  );
}

function EmptyCard({ owner, kind }: { owner: MatchOwner; kind: MatchKind }) {
  return (
    <div role="status" data-testid={`inquiry-match-${owner}-empty`} className="flex items-center gap-2 rounded-xl border border-dashed border-gray-300 bg-white px-3 py-2 text-xs font-semibold text-gray-500">
      <span className={chipClass(owner)}>{matchLabel({ owner, kind })}</span>
      <span>{owner === "mine" ? "내 등록 건을 확인할 수 없어요." : "상대가 공개를 해제했거나 확인할 수 없는 건이에요."}</span>
    </div>
  );
}

/** 선택한 한 장의 공개 상세 — 허용된 공개 항목만 */
function DetailBody({ side }: { side: InquiryMatchSide }) {
  const p = side.kind === "property" ? (side.item as PublicNetworkProperty) : null;
  const c = side.kind === "customer" ? (side.item as PublicNetworkCustomer) : null;
  const it = side.item;
  const type = matchTypeText(side);
  const rooms = [it.roomCount ? `방 ${it.roomCount}개` : "", it.bathroomCount ? `화장실 ${it.bathroomCount}개` : ""].filter(Boolean).join(" · ");
  const maintenance = p && p.maintenanceFee !== null
    ? [p.maintenanceFee ? formatMoney(p.maintenanceFee) : "없음", p.maintenanceIncludes.length ? `(${p.maintenanceIncludes.join(", ")})` : ""].filter(Boolean).join(" ")
    : "";
  const tags = matchTags(side);
  return (
    <div className="space-y-1.5" data-testid="inquiry-match-detail">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <DetailDealBadge dealType={it.dealType ?? ""} details={[type, it.areaBand ? (c ? `희망 ${it.areaBand}` : it.areaBand) : ""]} />
        {side.owner === "other" && <span className="rounded-md bg-[#0E7490] px-2 py-1 text-[11px] font-bold leading-none text-white">협업공유</span>}
      </div>
      <div className="relative rounded-xl border border-gray-200 bg-white px-3 pb-1.5 pt-3 text-center">
        <span className={`${detailLabelBadgeClass} absolute -top-2 left-2`}>등록 업체</span>
        <p className="text-[14px] font-extrabold leading-snug text-gray-900 [overflow-wrap:anywhere]">{it.agency.name}</p>
      </div>
      <div className="rounded-xl bg-[#F1F5F9] px-3 py-2" data-testid="inquiry-match-amount">
        <p className="text-[11px] font-bold text-gray-500">금액</p>
        <p className="text-[20px] font-extrabold leading-tight tracking-[-0.03em] text-gray-900 [overflow-wrap:anywhere]">{matchAmountText(side)}</p>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <Info label={p ? "매물 위치" : "희망 지역"} value={matchRegionText(side)} />
        <Info label="방 · 화장실" value={rooms} />
        <Info label="관리비" value={maintenance} />
        <Info label={c ? "입주희망" : "입주 가능"} value={it.moveInLabel ?? ""} />
      </div>
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {tags.map((t) => (
            <span key={t.text} className={`inline-flex items-center rounded-full px-2 py-1 text-[11px] font-bold leading-none ${conditionToneClass[t.tone]}`}>{t.text}</span>
          ))}
        </div>
      )}
      {it.registeredDate && <p className={`${detailLabelBadgeClass} w-fit`}>등록 {it.registeredDate.slice(5).replace("-", ".")}</p>}
    </div>
  );
}

/**
 * 채팅 상단 협업 카드 — 내 정보 → 상대 공개 정보 순서로 축소 카드 두 장, 한 번에 접기/펼치기.
 * cards 가 없으면(보강 실패·확인 전) 아무것도 그리지 않는다. 상대 항목이 null 이면 빈 상태로 보여 준다.
 * 모달은 현재 cards 에서 파생하므로 권한이 철회되면 즉시 닫힌다. 입력 초안·스크롤은 이 컴포넌트가 건드리지 않는다.
 */
export const InquiryMatchCardsView = memo(function InquiryMatchCardsView({ cards, onModalChange }: {
  cards: InquiryMatchCards | null | undefined;
  onModalChange?: (open: boolean) => void;
}) {
  const [open, setOpen] = useState(true);
  const [selected, setSelected] = useState<MatchOwner | null>(null);
  const detail = cards && selected ? cards[selected] : null;
  const modalOpen = detail !== null;
  // 레이아웃 단계에서 알려, 모달이 그려진 직후 들어온 관찰 콜백이 가려진 메시지를 읽음 처리하지 않게 한다
  useLayoutEffect(() => {
    onModalChange?.(modalOpen);
  }, [modalOpen, onModalChange]);
  useEffect(() => () => onModalChange?.(false), [onModalChange]);
  // 철회로 상세가 닫히면 선택도 지운다 — 나중에 복구되어도 자동으로 다시 열지 않는다
  useEffect(() => {
    if (selected && !cards?.[selected]) setSelected(null);
  }, [cards, selected]);
  if (!cards || (!cards.mine && !cards.other)) return null; // 두 기록 모두 없으면 빈 접기 버튼도 두지 않는다
  // 빈 상태 표시용 종류 — 한쪽이 있으면 반대쪽은 반대 종류(고객↔매물), 둘 다 없으면 생략
  const known = cards.mine ?? cards.other;
  const kindOf = (owner: MatchOwner): MatchKind | null => {
    const s = cards[owner];
    if (s) return s.kind;
    return known ? (known.kind === "customer" ? "property" : "customer") : null;
  };
  const close = () => setSelected(null);
  return (
    <div className="shrink-0" data-testid="inquiry-match-cards">
      {open && (
        <div className="max-h-[43dvh] space-y-[5px] overflow-y-auto pb-1 pt-1">
          {(["mine", "other"] as const).map((owner) => {
            const side = cards[owner];
            const kind = kindOf(owner);
            return side ? <MiniCard key={owner} side={side} onOpen={() => setSelected(owner)} /> : kind ? <EmptyCard key={owner} owner={owner} kind={kind} /> : null;
          })}
        </div>
      )}
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}
        className="flex min-h-[38px] w-full items-center justify-center gap-1 border-b border-gray-200 text-xs font-bold text-[#53657B]">
        {open ? "매칭 정보 접기" : "매칭 정보 보기"}
        <svg viewBox="0 0 24 24" className="h-[15px] w-[15px]" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d={open ? "M5 15l7-7 7 7" : "M5 9l7 7 7-7"} /></svg>
      </button>
      <Modal open={modalOpen} onClose={close} position="center" dense showClose title={detail ? `${matchLabel(detail)} 상세` : undefined}
        className="!w-[84%] !max-w-[326px] !max-h-[80dvh] !overflow-y-auto">
        {detail ? <DetailBody side={detail} /> : null}
      </Modal>
    </div>
  );
});
