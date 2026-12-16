"use client";

import { memo, useEffect, useLayoutEffect, useState } from "react";
import { DetailDealBadge, detailLabelBadgeClass } from "@/components/DetailDealBadge";
import { conditionToneClass } from "@/components/ListConditionBadges";
import { Modal } from "@/components/ui/Modal";
import { dealBlockColor } from "@/lib/customerDetailFormat";
import {
  matchAmountText, matchDetailRows, matchFacts, matchLabel, matchRegionText, matchTags, matchTypeText,
  matchSummary, readMatchFold, usableOwnRecord, writeMatchFold,
  type InquiryMatchCards, type InquiryMatchSide, type MatchKind, type MatchOwner, type MatchSummaryLine,
} from "@/lib/inquiryMatchCards";
import type { OwnInquiryCard } from "@/lib/inquiryOwnCard";
import type { PublicNetworkProperty } from "@/lib/publicNetworkMatch";

import { isListCacheFresh, peekListSnapshot, updateListCacheItems } from "@/lib/inquiryListCache";

function foldStorage() {
  try { return window.localStorage; } catch { return null; }
}

const box = "rounded-xl bg-[#F8FAFC] px-3 py-0.5";

/** 라벨 위, 값 아래 — 고객 금액만 한 단계 크게 */
function Info({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  if (!value) return null;
  return (
    <div className={box}>
      <p className="text-[11px] font-bold leading-[13px] text-gray-400">{label}</p>
      <p className={`${strong ? "text-[16px]" : "text-[13px]"} font-extrabold leading-[18px] tracking-tight text-gray-900 [overflow-wrap:anywhere]`}>{value}</p>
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
        {side.item.moveInLabel && (
          <span className="flex items-baseline gap-1.5 text-xs leading-tight">
            <span className="shrink-0 font-semibold text-[#515E70]">{side.kind === "customer" ? "입주 희망" : "입주 가능"}</span>
            <strong className="break-keep text-gray-900">{side.item.moveInLabel}</strong>
          </span>
        )}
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

/** 이름표가 붙은 테두리 블록 — 내 매물 주소, 상대 매물 공개 위치 */
function LabeledBlock({ label, value, sub, testId }: { label: string; value: string; sub?: string; testId: string }) {
  return (
    <div className="relative mt-2.5 rounded-xl border border-gray-200 bg-white px-3 pb-0.5 pt-2 text-center" data-testid={testId}>
      <span className={`${detailLabelBadgeClass} absolute -top-2 left-2`}>{label}</span>
      <p className="text-[14px] font-extrabold leading-snug text-gray-900 [overflow-wrap:anywhere]">{value}</p>
      {sub ? <p className="text-[12px] font-medium leading-snug text-[#586677] [overflow-wrap:anywhere]">{sub}</p> : null}
    </div>
  );
}

/** 선택한 한 장의 상세 — 내 정보는 소유 확인된 값, 상대는 허용된 공개 항목만 */
function DetailBody({ side, own }: { side: InquiryMatchSide; own: OwnInquiryCard | null }) {
  const it = side.item;
  const mine = side.owner === "mine";
  const type = matchTypeText(side);
  const tags = matchTags(side);
  const rows = matchDetailRows(side);
  const ownUsable = mine ? own : null;
  return (
    <div className="space-y-[3px]" data-testid="inquiry-match-detail">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <DetailDealBadge dealType={it.dealType ?? ""} details={[type, it.areaBand ? (side.kind === "customer" ? `희망 ${it.areaBand}` : it.areaBand) : ""]} />
        {!mine && <span className="min-w-0 text-[13px] font-bold text-gray-800 [overflow-wrap:anywhere]" data-testid="inquiry-match-agency">{it.agency.name}</span>}
      </div>
      {side.kind === "customer" && ownUsable && (
        <p className="flex items-center gap-1.5 [overflow-wrap:anywhere] text-[15px] font-extrabold leading-5 text-gray-900" data-testid="inquiry-match-name">
          <span className={detailLabelBadgeClass + " shrink-0"}>고객명</span>
          <span className="min-w-0 [overflow-wrap:anywhere]">{ownUsable.primary}</span>
        </p>
      )}
      {side.kind === "property" && ownUsable && <LabeledBlock testId="inquiry-match-address" label="주소" value={ownUsable.primary} sub={ownUsable.secondary} />}
      {side.kind === "property" && !mine && matchRegionText(side) && <LabeledBlock testId="inquiry-match-address" label="매물 위치" value={matchRegionText(side)} />}
      <div className="space-y-[3px]" data-testid="inquiry-match-amount">
        {rows.map((r) => <Info key={r.label} label={r.label} value={r.value} strong={side.kind === "customer" && r.strong} />)}
      </div>
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {tags.map((t) => (
            <span key={t.text} className={`inline-flex items-center rounded-full px-2.5 py-1 text-[12px] font-bold leading-[14px] ${conditionToneClass[t.tone]}`}>{t.text}</span>
          ))}
        </div>
      )}
      {it.registeredDate && <p className={`${detailLabelBadgeClass} w-fit`}>등록 {it.registeredDate.slice(5).replace("-", ".")}</p>}
    </div>
  );
}

/** 최신 응답 전 재진입 — 같은 사용자·세대·방의 짧은 RAM 요약만 비활성으로 보여 준다. 없으면 로딩 자리. */
function PendingCards({ lines }: { lines: MatchSummaryLine[] | null }) {
  return (
    <div className="shrink-0" data-testid="inquiry-match-cards-pending" aria-busy="true">
      <div className="max-h-[min(43dvh,max(36px,calc(var(--chat-height,100dvh)-21rem)))] space-y-[5px] overflow-hidden pb-1 pt-1">
        {lines ? lines.map((l) => (
          <div key={l.owner} aria-disabled="true" className="flex min-h-[72px] flex-wrap items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-1.5 opacity-60" data-testid={`inquiry-match-${l.owner}-pending`}>
            <span className={chipClass(l.owner)}>{l.label}</span>
            <span className="text-xs font-bold" style={{ color: dealBlockColor(l.dealType) }}>{l.dealType}</span>
            <strong className="min-w-0 truncate text-[13px] font-bold text-gray-900">{l.region || "지역 미입력"}</strong>
            <b className="ml-auto shrink-0 text-[14px] font-extrabold text-gray-900">{l.amount}</b>
          </div>
        )) : [0, 1].map((i) => <div key={i} className="h-[72px] animate-pulse rounded-xl border border-gray-100 bg-gray-50" data-testid="inquiry-match-skeleton" />)}
      </div>
      <div className="h-[38px] border-b border-gray-200" />
    </div>
  );
}

/**
 * 채팅 상단 협업 카드 — 내 정보 → 상대 공개 정보 순서로 축소 카드 두 장, 한 번에 접기/펼치기.
 * cards 가 없으면(보강 실패·확인 전) 아무것도 그리지 않는다. 상대 항목이 null 이면 빈 상태로 보여 준다.
 * 모달은 현재 cards 에서 파생하므로 권한이 철회되면 즉시 닫힌다. 입력 초안·스크롤은 이 컴포넌트가 건드리지 않는다.
 */
export const InquiryMatchCardsView = memo(function InquiryMatchCardsView({ cards, onModalChange, ownRecord, userId, epoch, threadId, phase = "latest" }: {
  cards: InquiryMatchCards | null | undefined;
  onModalChange?: (open: boolean) => void;
  /** 내 기록 상세 — 최신 카드의 mine 과 같은 종류일 때만 쓴다 */
  ownRecord?: OwnInquiryCard | null;
  userId?: string | null;
  epoch?: number;
  /** 방 식별자 — 접힘 저장과 재진입 요약의 키. 없으면(새 문의 전) 저장하지 않는다 */
  threadId?: string;
  /** latest=최신 응답 확인됨 · loading=첫 응답 전(요약/자리만) · failed=최신 실패(이전 정보 미표시) */
  phase?: "latest" | "loading" | "failed";
}) {
  const storageKey = threadId ?? "";
  // 접힘 여부만 사용자·방별로 복원한다. 저장된 설정이 없으면 펼친다.
  const [open, setOpen] = useState(() => !readMatchFold(foldStorage(), userId ?? null, storageKey));
  const [selected, setSelected] = useState<MatchOwner | null>(null);
  const [preview] = useState(() => {
    if (!open || !userId || !storageKey || epoch === undefined || phase !== "loading" ||
        !isListCacheFresh(userId, Date.now(), undefined, epoch)) return null;
    return matchSummary(peekListSnapshot(userId, epoch)?.threads.find(t => t.threadId === storageKey)?.matchCards);
  });
  // 최신 조회에서 사라진 쪽은 목록으로 돌아가거나 즉시 재입장해도 복원하지 않는다.
  useEffect(() => {
    if (!userId || !threadId || epoch === undefined || phase !== "latest" || (cards?.mine && cards.other)) return;
    const cache = peekListSnapshot(userId, epoch);
    const row = cache?.threads.find(t => t.threadId === threadId);
    if (!cache || !row?.matchCards) return;
    const mine = cards?.mine ? row.matchCards.mine : null;
    const other = cards?.other ? row.matchCards.other : null;
    if (mine === row.matchCards.mine && other === row.matchCards.other && (mine || !row.ownRecord)) return;
    updateListCacheItems(userId, cache.threads.map(t => t === row
      ? { ...t, matchCards: cards ? { mine, other } : undefined, ownRecord: mine ? t.ownRecord : null }
      : t), cache.nextCursor, epoch);
  }, [userId, threadId, epoch, phase, cards]);
  const toggle = () => {
    const next = !open;
    setOpen(next);
    writeMatchFold(foldStorage(), userId ?? null, storageKey, !next);
  };
  const detail = phase === "latest" && cards && selected ? cards[selected] : null;
  const modalOpen = detail !== null;
  // 레이아웃 단계에서 알려, 모달이 그려진 직후 들어온 관찰 콜백이 가려진 메시지를 읽음 처리하지 않게 한다
  useLayoutEffect(() => {
    onModalChange?.(modalOpen);
  }, [modalOpen, onModalChange]);
  useEffect(() => () => onModalChange?.(false), [onModalChange]);
  // 철회로 상세가 닫히면 선택도 지운다 — 나중에 복구되어도 자동으로 다시 열지 않는다
  useEffect(() => {
    if (selected && (phase !== "latest" || !cards?.[selected])) setSelected(null);
  }, [phase, cards, selected]);
  if (phase === "failed") return null; // 최신 확인 실패·철회 중에는 이전 정보를 보여 주지 않는다
  if (phase === "loading") {
    return open ? <PendingCards lines={preview} /> : (
      <button disabled aria-expanded={false} className="h-[38px] w-full shrink-0 border-b border-gray-200 text-xs font-bold text-[#53657B]">매칭 정보 보기</button>
    );
  }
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
        <div className="max-h-[min(43dvh,max(36px,calc(var(--chat-height,100dvh)-21rem)))] space-y-[5px] overflow-y-auto pb-1 pt-1">
          {(["mine", "other"] as const).map((owner) => {
            const side = cards[owner];
            const kind = kindOf(owner);
            return side ? <MiniCard key={owner} side={side} onOpen={() => setSelected(owner)} /> : kind ? <EmptyCard key={owner} owner={owner} kind={kind} /> : null;
          })}
        </div>
      )}
      <button type="button" aria-expanded={open} onClick={toggle}
        className="flex min-h-[38px] w-full items-center justify-center gap-1 border-b border-gray-200 text-xs font-bold text-[#53657B]">
        {open ? "매칭 정보 접기" : "매칭 정보 보기"}
        <svg viewBox="0 0 24 24" className="h-[15px] w-[15px]" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d={open ? "M5 15l7-7 7 7" : "M5 9l7 7 7-7"} /></svg>
      </button>
      <Modal open={modalOpen} onClose={close} position="center" dense showClose title={detail ? `${matchLabel(detail)} 상세` : undefined}
        className="!w-[84%] !max-w-[326px] !max-h-[80dvh] !overflow-y-auto">
        {detail ? <DetailBody side={detail} own={usableOwnRecord(cards, ownRecord)} /> : null}
      </Modal>
    </div>
  );
});
