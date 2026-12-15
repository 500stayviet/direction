"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { PropertyBrief } from "@/components/PropertyBrief";
import { CustomerBrief } from "@/components/CustomerBrief";
import { PropertyListCard } from "@/components/PropertyListCard";
import { DetailPropertyMatchCard } from "@/components/CustomerDetailMatchCard";
import { CustomerListCard } from "@/components/CustomerListCard";
import { SwipeRevealRow } from "@/components/SwipeRevealRow";
import type { CardCheck } from "@/lib/matchPoolFreshness";
import { getAuthEpoch, peekCurrentUser } from "@/lib/auth";
import { loadListedPropertiesList } from "@/lib/storage";
import { propertyListBaseAddress } from "@/lib/propertyRoomNo";
import { propertyListPhoneContacts, type PropertyListPhoneContact } from "@/lib/propertyListContacts";
import { NaviAppModal } from "@/components/NaviAppModal";
import { PropertyPhoneChoiceModal } from "@/components/PropertyPhoneChoiceModal";
import {
  formatOwnMatchBadgeLabel,
  formatSiteMatchBadgeLabel,
  getTeamAlertsSnapshot,
  isMatchUnseen,
  markMatchSeen,
  subscribeTeamAlerts,
  type ListCardBadge,
} from "@/lib/teamAlerts";
import type { Customer, ListedProperty } from "@/lib/types";

function useAlertsTick() {
  return useSyncExternalStore(
    subscribeTeamAlerts,
    getTeamAlertsSnapshot,
    getTeamAlertsSnapshot
  );
}

/** 매칭에서만 제외(원본 등록 건은 보존) — 누르면 확인 모달을 연다. */
function ExcludeButton({ onClick, compact = false }: { onClick: () => void; compact?: boolean }) {
  return (
    <button
      type="button"
      aria-label="매칭에서 제외"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClick();
      }}
      className={compact ? "relative z-20 whitespace-nowrap text-[11px] font-semibold text-gray-500 hover:text-red-500" : "relative z-20 whitespace-nowrap rounded-full bg-gray-100 px-2.5 py-1 text-[11px] font-semibold text-gray-500 shadow-sm transition-colors hover:bg-red-50 hover:text-red-500"}
    >
      매칭에서 제외
    </button>
  );
}

/** 제외 확인 — 버튼과 좌우 스와이프가 같은 모달을 연다. 확인 버튼을 누를 때만 적용. */
export function ExcludeConfirmModal({
  open,
  target,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  target: "매물" | "고객";
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Modal
      open={open}
      title="이 매칭을 제외할까요?"
      description={`제외하면 금액을 바꿔 다시 조회해도 이 ${target}은 표시되지 않습니다.`}
      onClose={onCancel}
      position="center"
      dense
    >
      <div className="flex gap-2">
        <Button fullWidth variant="secondary" onClick={onCancel}>
          취소
        </Button>
        <Button fullWidth onClick={onConfirm}>
          매칭에서 제외
        </Button>
      </div>
    </Modal>
  );
}

export const CHECK_ERROR_TEXT =
  "조회 상태를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.";

/**
 * 카드 확인 알림(조회 불가·일시 오류) — 잠시 보였다가 사라진다.
 * 일시적인 조회 오류는 접근 철회와 다른 문구로 구별한다.
 */
function useCardNotice() {
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 6000);
    return () => window.clearTimeout(t);
  }, [notice]);
  return [notice, setNotice] as const;
}

function CardNotice({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <p role="status" className="px-1 text-xs font-semibold text-amber-700">
      {text}
    </p>
  );
}

function matchInlineBadge(
  matchKind: "own" | "partner",
  unseen: boolean
): ListCardBadge[] {
  if (!unseen) return [];
  return [
    {
      kind: matchKind === "partner" ? "newMatch" : "match",
      label:
        matchKind === "partner"
          ? formatSiteMatchBadgeLabel(1)
          : formatOwnMatchBadgeLabel(1),
      at: 0,
    },
  ];
}

export function MatchingPropertiesSection({
  title,
  listHint,
  titleRight,
  items,
  emptyText,
  onExclude,
  onOpenMatch,
  onContactMatch,
  partnerIds,
  availableIds,
  onVerify,
  customerId,
  matchKind = "own",
  variant = "default",
  freshIds,
  lastViewedId,
}: {
  title: string;
  listHint?: string;
  titleRight?: React.ReactNode;
  items: ListedProperty[];
  emptyText: ReactNode;
  /** 고객 상세 전용 카드 표시(기본은 기존 목록 카드) */
  variant?: "default" | "customer-detail";
  freshIds?: ReadonlySet<string>;
  /** 가장 최근에 미리보기를 연 매물 ID */
  lastViewedId?: string | null;
  /** 확인 후 이 고객·매물 쌍을 매칭에서 제외 */
  onExclude: (item: ListedProperty) => void;
  /** 카드를 열어 확인함(신규 매칭 → 일반 목록 이동) */
  onOpenMatch?: (id: string) => void;
  onContactMatch?: (id: string) => void;
  /** 한 목록에 own/partner가 섞인 경우(신규 매칭 그룹) partner인 ID */
  partnerIds?: ReadonlySet<string>;
  /** 지금도 조회 가능한 매물 ID — 열린 미리보기가 여기서 빠지면 닫는다(미지정이면 확인 안 함) */
  availableIds?: ReadonlySet<string>;
  /** 카드를 열기 전 최신 접근·활성 상태 확인 */
  onVerify?: (id: string) => Promise<CardCheck>;
  /** 매칭 알람 앵커(고객 id) */
  customerId?: string;
  /** own=내 리스트 매칭(파랑), partner=사이트내 공유 새매칭(노랑) */
  matchKind?: "own" | "partner";
}) {
  useAlertsTick();
  const viewerId = peekCurrentUser()?.id;
  const [preview, setPreview] = useState<ListedProperty | null>(null);
  const [pendingExclude, setPendingExclude] = useState<ListedProperty | null>(null);
  const [notice, setNotice] = useCardNotice();
  const [checking, setChecking] = useState(false);
  const actionRequest = useRef(0);
  const [action, setAction] = useState<{
    id: string; viewerId: string; epoch: number; customerId?: string;
    type: "navi" | "phone"; address?: string; contacts?: PropertyListPhoneContact[];
  } | null>(null);
  const actionOpen = Boolean(action && action.viewerId === viewerId && action.epoch === getAuthEpoch()
    && action.customerId === customerId && items.some((item) => {
      const owner = item.ownerUserId ?? item.createdBy;
      return item.id === action.id && !item.contractCompleted && (!owner || owner === viewerId || item.workspaceShared)
        && !(partnerIds ? partnerIds.has(item.id) : matchKind === "partner");
    }) && (!availableIds || availableIds.has(action.id)));
  const closeAction = () => { actionRequest.current++; setAction(null); };

  // 버튼은 카드 미리보기와 분리한다. 현재 접근이 확인된 내/팀 원본만 일반 목록과 같은 경로로 재확인.
  const openLinkedAction = async (p: ListedProperty, type: "navi" | "phone") => {
    if (!viewerId) return;
    const owner = p.ownerUserId ?? p.createdBy;
    if (owner && owner !== viewerId && !p.workspaceShared) return;
    const request = ++actionRequest.current, epoch = getAuthEpoch();
    const valid = () => request === actionRequest.current && getAuthEpoch() === epoch && peekCurrentUser()?.id === viewerId;
    try {
      if (onVerify) {
        const check = await onVerify(p.id);
        if (!valid()) return;
        if (check !== "ok") {
          setNotice(check === "gone" ? "이 매물은 더 이상 조회할 수 없습니다." : CHECK_ERROR_TEXT);
          return;
        }
      }
      const loaded = await loadListedPropertiesList();
      if (!valid()) return;
      if (!loaded.ok) { setNotice(CHECK_ERROR_TEXT); return; }
      const latest = loaded.items.find((item) => item.id === p.id);
      const latestOwner = latest?.ownerUserId ?? latest?.createdBy;
      if (!latest || latest.contractCompleted || (latestOwner && latestOwner !== viewerId && !latest.workspaceShared)) {
        setNotice("이 매물은 더 이상 조회할 수 없습니다.");
        return;
      }
      if (type === "navi") {
        const address = propertyListBaseAddress(latest.address);
        if (!address) { setNotice("주소가 입력되지 않았습니다."); return; }
        setAction({ id: p.id, viewerId, epoch, customerId, type, address });
      } else {
        setAction({ id: p.id, viewerId, epoch, customerId, type, contacts: propertyListPhoneContacts(latest) });
      }
    } catch { if (valid()) setNotice(CHECK_ERROR_TEXT); }
  };

  // 열려 있는 미리보기의 매물이 더 이상 조회할 수 없으면 닫는다.
  useEffect(() => {
    if (preview && availableIds && !availableIds.has(preview.id)) {
      setPreview(null);
      setNotice("이 매물은 더 이상 조회할 수 없습니다.");
    }
  }, [preview, availableIds, setNotice]);

  const tryOpen = async (p: ListedProperty) => {
    if (checking) return;
    if (onVerify) {
      setChecking(true);
      try {
        const r = await onVerify(p.id);
        if (r === "gone") {
          setNotice("이 매물은 더 이상 조회할 수 없습니다.");
          return;
        }
        if (r === "error") {
          setNotice(CHECK_ERROR_TEXT);
          return;
        }
      } finally {
        setChecking(false);
      }
    }
    openPreview(p);
  };

  const kindOf = (id: string): "own" | "partner" =>
    partnerIds ? (partnerIds.has(id) ? "partner" : "own") : matchKind;

  const confirmMatch = (id: string) => {
    if (customerId) {
      markMatchSeen(customerId, id, "customer", kindOf(id) === "partner");
    }
  };

  const confirmCall = (id: string) => {
    confirmMatch(id);
    onContactMatch?.(id);
  };

  const openPreview = (p: ListedProperty) => {
    confirmMatch(p.id);
    onOpenMatch?.(p.id);
    setPreview(p);
  };

  return (
    <div
      className="space-y-1.5"
      data-testid={
        matchKind === "partner"
          ? "match-section-partner-properties"
          : "match-section-own-properties"
      }
    >
      <div className="flex items-center justify-between gap-2 px-1">
        <p className="min-w-0 text-sm font-bold text-gray-700">
          {title}
          {items.length > 0 ? ` ${items.length}건` : ""}
          {listHint ? ` ${listHint}` : ""}
        </p>
        {titleRight ? <div className="shrink-0">{titleRight}</div> : null}
      </div>
      <CardNotice text={notice} />
      {items.length === 0 ? (
        <Card className="!p-3">
          <div className="text-sm leading-relaxed text-gray-500">{emptyText}</div>
        </Card>
      ) : (
        items.map((p) => {
          const partner = kindOf(p.id) === "partner";
          const compact = variant === "customer-detail" && !partner;
          const owner = p.ownerUserId ?? p.createdBy;
          const team = Boolean(viewerId && owner && owner !== viewerId && p.workspaceShared);
          const lastViewed = lastViewedId === p.id;
          const matchNew =
            !lastViewed &&
            (freshIds ? freshIds.has(p.id) : Boolean(customerId && isMatchUnseen(customerId, p.id, "customer", partner)));
          return (
            <div
              key={p.id}
              id={customerId ? `match-property-${p.id}` : undefined}
              className="relative"
            >
              <PropertyListCard
                property={p}
                viewerId={viewerId}
                className="!mb-1.5"
                showSavedDate={compact}
                variant={compact ? "list" : "default"}
                onOpen={compact ? () => void tryOpen(p) : undefined}
                onNavigate={compact ? () => void openLinkedAction(p, "navi") : undefined}
                onPhoneChoice={compact ? () => void openLinkedAction(p, "phone") : undefined}
                onCall={compact ? () => confirmCall(p.id) : undefined}
                showAgencyBadge={!partner}
                matchPartnerContact={partner}
                showListAlerts={false}
                lastViewed={lastViewed}
                inlineBadges={matchInlineBadge(kindOf(p.id), matchNew)}
                right={compact ? (
                  <span className={`inline-flex h-[22px] items-center rounded-md px-2 text-[11px] font-bold ${team ? "bg-[#2563EB] text-white" : "border border-gray-300 bg-white text-gray-500"}`}>
                    {team ? "팀원공유" : "내 매물"}
                  </span>
                ) : <ExcludeButton onClick={() => setPendingExclude(p)} />}
                matchFooter={compact ? <ExcludeButton compact onClick={() => setPendingExclude(p)} /> : undefined}
                customCard={
                  variant === "customer-detail" && !compact ? (
                    <DetailPropertyMatchCard
                      property={p}
                      partner={partner}
                      isNew={matchNew}
                      lastViewed={lastViewed}
                      right={<ExcludeButton onClick={() => setPendingExclude(p)} />}
                    />
                  ) : undefined
                }
                renderCard={(card) => (
                  <SwipeRevealRow
                    onTap={() => void tryOpen(p)}
                    leftActionLabel="제외"
                    rightActionLabel="제외"
                    leftActionClassName="bg-gray-500"
                    rightActionClassName="bg-gray-500"
                    onSwipeLeft={() => setPendingExclude(p)}
                    onSwipeRight={() => setPendingExclude(p)}
                  >
                    <div
                      role={compact ? undefined : "button"}
                      tabIndex={compact ? undefined : 0}
                      className="w-full cursor-pointer text-left"
                      onKeyDown={(e) => {
                        if (!compact && e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                          e.preventDefault();
                          void tryOpen(p);
                        }
                      }}
                    >
                      {card}
                    </div>
                  </SwipeRevealRow>
                )}
              />
            </div>
          );
        })
      )}

      <Modal
        open={Boolean(preview)}
        title="조건 매칭 · 매물"
        onClose={() => setPreview(null)}
        position="center"
        dense
        showClose
        overlayClassName="z-[70]"
        className="max-h-[85vh] overflow-hidden !px-3 !pb-3 !pt-3"
      >
        {preview ? (
          <div className="max-h-[55vh] overflow-y-auto">
            {/* 내 매칭은 일반 상세 본문 재사용. partner 분기는 개인 정보 행 없는 기존 미리보기 유지 */}
            {kindOf(preview.id) === "partner" ? (
              <PropertyBrief
                index={0}
                property={preview}
                showTitle={false}
                showArriveTime={false}
                matchPreview
                matchPartnerPreview
              />
            ) : (
              <PropertyBrief
                index={0}
                property={preview}
                showTitle={false}
                showArriveTime={false}
                variant="detail"
              />
            )}
          </div>
        ) : null}
      </Modal>

      <NaviAppModal open={actionOpen && action?.type === "navi"} address={action?.address ?? ""} onClose={closeAction} />
      <PropertyPhoneChoiceModal open={actionOpen && action?.type === "phone"} contacts={action?.contacts ?? []}
        onCall={actionOpen && action?.type === "phone" ? () => confirmCall(action.id) : undefined}
        message={action?.type === "phone" && !action.contacts?.length ? "등록된 전화번호가 없습니다." : undefined} onClose={closeAction} />
      <ExcludeConfirmModal
        open={Boolean(pendingExclude)}
        target="매물"
        onCancel={() => setPendingExclude(null)}
        onConfirm={() => {
          if (!pendingExclude) return;
          const target = pendingExclude;
          setPendingExclude(null);
          if (preview?.id === target.id) setPreview(null);
          if (customerId) markMatchSeen(customerId, target.id, "customer", kindOf(target.id) === "partner");
          onExclude(target);
        }}
      />
    </div>
  );
}

export function MatchingCustomersSection({
  title,
  listHint,
  titleRight,
  items,
  emptyText,
  onExclude,
  onOpenMatch,
  onContactMatch,
  partnerIds,
  availableIds,
  onVerify,
  propertyId,
  matchKind = "own",
  variant,
  freshIds,
}: {
  title: string;
  listHint?: string;
  titleRight?: React.ReactNode;
  items: Customer[];
  /** 상세가 정상 조회로 확인한 새 매칭 고객 ID — 카드 좌상단 새 매칭 표시 */
  freshIds?: ReadonlySet<string>;
  emptyText: ReactNode;
  onExclude: (item: Customer) => void;
  onOpenMatch?: (id: string) => void;
  onContactMatch?: (id: string) => void;
  partnerIds?: ReadonlySet<string>;
  /** 지금도 조회 가능한 고객 ID — 열린 미리보기가 여기서 빠지면 닫는다 */
  availableIds?: ReadonlySet<string>;
  /** 카드를 열기 전 최신 접근·활성 상태 확인 */
  onVerify?: (id: string) => Promise<CardCheck>;
  /** 매칭 알람 앵커(매물 id) */
  propertyId?: string;
  matchKind?: "own" | "partner";
  variant?: "property-detail";
}) {
  useAlertsTick();
  const viewerId = peekCurrentUser()?.id;
  const [preview, setPreview] = useState<Customer | null>(null);
  const [pendingExclude, setPendingExclude] = useState<Customer | null>(null);
  const [notice, setNotice] = useCardNotice();
  const [checking, setChecking] = useState(false);

  // 열려 있는 미리보기의 고객이 더 이상 조회할 수 없으면 닫는다.
  useEffect(() => {
    if (preview && availableIds && !availableIds.has(preview.id)) {
      setPreview(null);
      setNotice("이 고객은 더 이상 조회할 수 없습니다.");
    }
  }, [preview, availableIds, setNotice]);

  const tryOpen = async (c: Customer) => {
    if (checking) return;
    if (onVerify) {
      setChecking(true);
      try {
        const r = await onVerify(c.id);
        if (r === "gone") {
          setNotice("이 고객은 더 이상 조회할 수 없습니다.");
          return;
        }
        if (r === "error") {
          setNotice(CHECK_ERROR_TEXT);
          return;
        }
      } finally {
        setChecking(false);
      }
    }
    openPreview(c);
  };

  const kindOf = (id: string): "own" | "partner" =>
    partnerIds ? (partnerIds.has(id) ? "partner" : "own") : matchKind;

  const confirmMatch = (id: string) => {
    if (propertyId) {
      markMatchSeen(id, propertyId, "property", kindOf(id) === "partner");
    }
  };

  const openPreview = (c: Customer) => {
    confirmMatch(c.id);
    onOpenMatch?.(c.id);
    setPreview(c);
  };

  return (
    <div
      className="space-y-1.5"
      data-testid={
        matchKind === "partner"
          ? "match-section-partner-customers"
          : "match-section-own-customers"
      }
    >
      <div className="flex items-center justify-between gap-2 px-1">
        <p className="min-w-0 text-sm font-bold text-gray-700">
          {title}
          {items.length > 0 ? ` ${items.length}건` : ""}
          {listHint ? ` ${listHint}` : ""}
        </p>
        {titleRight ? <div className="shrink-0">{titleRight}</div> : null}
      </div>
      <CardNotice text={notice} />
      {items.length === 0 ? (
        <Card className="!p-3">
          <div className="text-sm leading-relaxed text-gray-500">{emptyText}</div>
        </Card>
      ) : (
        items.map((c) => {
          const partner = kindOf(c.id) === "partner";
          const compact = variant === "property-detail" && !partner;
          const owner = c.ownerUserId ?? c.createdBy;
          const team = Boolean(viewerId && owner && owner !== viewerId && c.workspaceShared);
          const matchNew =
            freshIds ? freshIds.has(c.id) : Boolean(propertyId && isMatchUnseen(c.id, propertyId, "property", partner));
          return (
            <div
              key={c.id}
              id={propertyId ? `match-customer-${c.id}` : undefined}
              className="relative"
            >
              <CustomerListCard
                customer={c}
                viewerId={viewerId}
                className="!mb-1.5"
                showDeadline={false}
                showSavedDate={compact}
                variant={compact ? "list" : "default"}
                onOpen={compact ? () => void tryOpen(c) : undefined}
                onCall={compact ? () => { confirmMatch(c.id); onContactMatch?.(c.id); } : undefined}
                matchPartnerContact={partner}
                showListAlerts={false}
                inlineBadges={matchInlineBadge(kindOf(c.id), matchNew)}
                right={compact ? (
                  <span className={`inline-flex h-[22px] items-center rounded-md px-2 text-[11px] font-bold ${team ? "bg-[#2563EB] text-white" : "border border-gray-300 bg-white text-gray-500"}`}>
                    {team ? "팀원공유" : "내 고객"}
                  </span>
                ) : <ExcludeButton onClick={() => setPendingExclude(c)} />}
                matchFooter={compact ? <ExcludeButton compact onClick={() => setPendingExclude(c)} /> : undefined}
                renderCard={(card) => (
                  <SwipeRevealRow
                    onTap={() => void tryOpen(c)}
                    leftActionLabel="제외"
                    rightActionLabel="제외"
                    leftActionClassName="bg-gray-500"
                    rightActionClassName="bg-gray-500"
                    onSwipeLeft={() => setPendingExclude(c)}
                    onSwipeRight={() => setPendingExclude(c)}
                  >
                    <div
                      role={compact ? undefined : "button"}
                      tabIndex={compact ? undefined : 0}
                      className="w-full cursor-pointer text-left"
                      onKeyDown={(e) => {
                        if (!compact && e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                          e.preventDefault();
                          void tryOpen(c);
                        }
                      }}
                    >
                      {card}
                    </div>
                  </SwipeRevealRow>
                )}
              />
            </div>
          );
        })
      )}

      <Modal
        open={Boolean(preview)}
        title="조건 매칭 · 고객"
        onClose={() => setPreview(null)}
        position="center"
        dense
        showClose
        overlayClassName="z-[70]"
        className="max-h-[85vh] overflow-hidden !px-3 !pb-3 !pt-3"
      >
        {preview ? (
          <div className="max-h-[55vh] overflow-y-auto">
            {kindOf(preview.id) === "partner" ? (
              <CustomerBrief customer={preview} showPhoneHint matchPartnerPreview />
            ) : (
              <CustomerBrief customer={preview} variant="detail" />
            )}
          </div>
        ) : null}
      </Modal>

      <ExcludeConfirmModal
        open={Boolean(pendingExclude)}
        target="고객"
        onCancel={() => setPendingExclude(null)}
        onConfirm={() => {
          if (!pendingExclude) return;
          const target = pendingExclude;
          setPendingExclude(null);
          if (preview?.id === target.id) setPreview(null);
          if (propertyId) markMatchSeen(target.id, propertyId, "property", kindOf(target.id) === "partner");
          onExclude(target);
        }}
      />
    </div>
  );
}

/** 매칭 제외 직후 하단에 잠시 보이는 실행 취소 안내 */
export function MatchExcludeUndoToast({
  open,
  onUndo,
  onDismiss,
}: {
  open: boolean;
  onUndo: () => void;
  onDismiss: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(onDismiss, 8000);
    return () => window.clearTimeout(t);
  }, [open, onDismiss]);
  if (!open) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-0 bottom-24 z-[80] mx-auto flex w-[calc(100%-2rem)] max-w-[398px] items-center justify-between gap-3 rounded-2xl bg-gray-900 px-4 py-3 text-sm text-white shadow-lg"
    >
      <span>매칭에서 제외했어요.</span>
      <button
        type="button"
        onClick={onUndo}
        className="shrink-0 font-bold text-[#8FBDFF]"
      >
        실행 취소
      </button>
    </div>
  );
}
