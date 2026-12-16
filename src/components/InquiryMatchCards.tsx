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

import { isListCacheFresh, peekListSnapshot, updateListCacheItems } from "@/lib/inquiryListCache";
import { MATCH_SUMMARY_TTL_MS, forgetMatchSummary, newestMatchSummary, peekMatchSummaryAt } from "@/lib/inquiryThreadCache";

export const MATCH_PENDING_LABEL = "매칭 정보를 불러오는 중입니다.";

function foldStorage() {
  try { return window.localStorage; } catch { return null; }
}

const box = "rounded-xl bg-[#F8FAFC] px-3 py-0.5";

/** 라벨 위, 값 아래 */
function Info({ label, value }: { label: string; value: string }) {
  if (!value) return null;
  return (
    <div className={box}>
      <p className="text-[11px] font-bold leading-[13px] text-gray-400">{label}</p>
      <p className="text-[13px] font-extrabold leading-[18px] tracking-tight text-gray-900 [overflow-wrap:anywhere]">{value}</p>
    </div>
  );
}

const chipClass = (owner: MatchOwner) =>
  `shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-bold leading-none ${owner === "mine" ? "bg-[#425873] text-white" : "bg-[#EEF2F6] text-[#47586B]"}`;

/** 축소 카드 한 장 — 선택하면 이 한 장의 공개 상세만 모달로 연다. 연락·이동·제외 동작은 없다. */
function MiniCard({ side, onOpen }: { side: InquiryMatchSide; onOpen: () => void }) {
  const label = matchLabel(side);
  // 카드에는 항목명만, 옵션은 하나로 합친다. 개수 제한 없이 줄바꿈해 모두 보인다.
  const tags = matchTags(side).filter((t, i, all) => all.findIndex((o) => o.label === t.label) === i);
  const facts = matchFacts(side);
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
          {tags.map((t) => (
            <span key={t.label} className={`min-w-max rounded-[5px] px-[5px] py-px text-[10.5px] font-bold leading-[1.15] ${conditionToneClass[t.tone]}`}>
              {t.label}{!t.detail && <span className="sr-only"> {t.text.replace(`${t.label} `, "")}</span>}
            </span>
          ))}
          <svg viewBox="0 0 24 24" className="ml-auto h-[15px] w-[15px] shrink-0 text-[#8292A5]" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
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
        {rows.map((r) => <Info key={r.label} label={r.label} value={r.value} />)}
      </div>
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {tags.map((t) => (
            <span key={t.text} className={`inline-flex items-center rounded-full px-2.5 py-1 text-[12px] font-bold leading-[14px] ${conditionToneClass[t.tone]}`}>{t.visible}{t.hidden && <span className="sr-only"> {t.hidden}</span>}</span>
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
        )) : [0, 1].map((i) => (
          <div key={i} className={`h-[72px] rounded-xl border border-gray-100 bg-gray-50 ${i === 0 ? "flex items-center justify-center px-3" : "animate-pulse motion-reduce:animate-none"}`} data-testid="inquiry-match-skeleton">
            {i === 0 && <span role="status" data-testid="inquiry-match-pending-label" className="text-xs font-semibold text-[#586677]">{MATCH_PENDING_LABEL}</span>}
          </div>
        ))}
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
    if (!open || !userId || !storageKey || epoch === undefined || phase !== "loading") return null;
    // 같은 계정·인증 세대에서 목록(무효화되지 않은 것)과 방 중 더 최근에 확인된 요약 하나만, 최대 5분 — 비활성 표시 전용.
    // 최신 목록의 철회·보강 누락·실패(lines=null)는 더 오래된 방 요약보다 우선한다.
    const now = Date.now();
    const snap = peekListSnapshot(userId, epoch);
    const row = snap && isListCacheFresh(userId, now, MATCH_SUMMARY_TTL_MS, epoch)
      ? snap.threads.find(t => t.threadId === storageKey)
      : undefined;
    return newestMatchSummary(
      snap && row ? { at: snap.fetchedAt, lines: matchSummary(row.matchCards) } : null,
      peekMatchSummaryAt(userId, epoch, storageKey, now),
    );
  });
  // 최신 조회에서 사라지거나 실패한 쪽은 목록·방 어느 경로로도 다음 입장에 복원하지 않는다.
  useEffect(() => {
    if (!userId || !threadId || epoch === undefined) return;
    const effective = phase === "latest" ? cards : phase === "failed" ? undefined : null;
    if (effective === null || (effective?.mine && effective.other)) return;
    if (!effective?.mine && !effective?.other) forgetMatchSummary(threadId);
    const cache = peekListSnapshot(userId, epoch);
    const row = cache?.threads.find(t => t.threadId === threadId);
    if (!cache || !row?.matchCards) return;
    const mine = effective?.mine ? row.matchCards.mine : null;
    const other = effective?.other ? row.matchCards.other : null;
    if (mine === row.matchCards.mine && other === row.matchCards.other && (mine || !row.ownRecord)) return;
    updateListCacheItems(userId, cache.threads.map(t => t === row
      ? { ...t, matchCards: effective ? { mine, other } : undefined, ownRecord: mine ? t.ownRecord : null }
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
