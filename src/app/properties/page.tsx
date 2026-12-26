"use client";

import { AppLoading, RoutePendingNotice } from "@/components/AppLoading";

import { ListLoadFailedNotice } from "@/components/ListLoadFailedNotice";
import { Fragment, Suspense, useEffect, useMemo, useRef, useState, useTransition, useSyncExternalStore } from "react";
import { ListPageHeader } from "@/components/ListPageHeader";
import { PullToRefresh } from "@/components/PullToRefresh";
import { useRouter, useSearchParams } from "next/navigation";
import { ListScrollShareTarget } from "@/components/ListScrollShareTarget";
import { PrefetchHref } from "@/components/PrefetchHref";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { SwipeRevealRow } from "@/components/SwipeRevealRow";
import { PropertyListCard } from "@/components/PropertyListCard";
import { NaviAppModal } from "@/components/NaviAppModal";
import { PropertyPhoneChoiceModal } from "@/components/PropertyPhoneChoiceModal";
import { canRecheckSharedPhone, propertyListPhoneContacts } from "@/lib/propertyListContacts";
import { toNaviAddress } from "@/lib/navi";
import { propertyListBaseAddress } from "@/lib/propertyRoomNo";
import { usePropertyMatchCounts } from "@/hooks/usePropertyMatchCounts";
import { ListSearchInput } from "@/components/CustomerSearchInput";
import { consumeListSwipeNudge } from "@/lib/customerSwipeHint";
import {
  clearListedPropertyAllSharing,
  loadListedPropertiesList,
  completeListedPropertyContract,
  deleteListedProperty,
  setListedPropertyNetworkShared,
  upsertListedProperty,
} from "@/lib/storage";
import { getAuthEpoch, peekCurrentUser } from "@/lib/auth";
import {
  confirmForeignTeamDelete,
  isForeignTeamItem,
} from "@/lib/teamActionGuard";
import { PermanentDeleteConfirmModal } from "@/components/PermanentDeleteConfirmModal";
import {
  getTeamAlertsSnapshot,
  hasUnseenMatchForProperty,
  isShareUnseen,
  markShareRowSeen,
  subscribeTeamAlerts,
} from "@/lib/teamAlerts";
import {
  isEntityListEmptyConfirmed,
  usePropertiesList,
} from "@/hooks/useEntityList";
import { ListShareChips } from "@/components/ListShareChips";
import { TeamPropertyGroupCard } from "@/components/TeamPropertyGroupCard";
import { ListShareFilter } from "@/components/ListShareFilter";
import { DealTypeFilter } from "@/components/DealTypeFilter";
import { useDealTypeFilter } from "@/hooks/useDealTypeFilter";
import { useMatchListOrder } from "@/hooks/useMatchListOrder";
import { useListShareView } from "@/hooks/useShareTab";
import { countByDealFilter, filterByDeal, matchesDealFilter } from "@/lib/listDealFilter";
import { selectPropertyList, planPropertyListReveal } from "@/lib/propertyListView";
import { useListShareActions } from "@/hooks/useListShareActions";
import type { PropertyListEntry } from "@/lib/duplicateEntity";
import {
  completeShareWarning,
  countByListShareView,
  listViewForItem,
  listShareRights,
  matchesListShareView,
  revokeActionLabel,
} from "@/lib/networkShare";
import type { ListedProperty } from "@/lib/types";

type PendingAction = {
  id: string;
  type: "complete" | "revoke";
};

export default function PropertyListPage() {
  // useSearchParams(공유 탭) 때문에 Suspense 안에서 렌더한다
  return (
    <Suspense fallback={null}>
      <PropertyListPageInner />
    </Suspense>
  );
}

function PropertyListPageInner() {
  const router = useRouter();
  const [routePending, startRoute] = useTransition();
  const searchParams = useSearchParams();
  const {
    items: properties,
    status,
    loading,
    failed,
    retry,
    setItems: setProperties,
  } = usePropertiesList();
  const [shareView, setShareView] = useListShareView();
  const [dealFilter, setDealFilter] = useDealTypeFilter();
  const [query, setQuery] = useState("");
  const [naviAddress, setNaviAddress] = useState("");
  const [phoneChoice, setPhoneChoice] = useState<{ propertyId: string; viewerId: string; epoch: number; recheck: boolean; state: "ready" | "checking" | "missing" | "error" | "unavailable" } | null>(null);
  const phoneRequest = useRef(0);
  const openAddressNavi = (address: string) => setNaviAddress(toNaviAddress(address));
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [nudgeFirstCard, setNudgeFirstCard] = useState(false);
  useSyncExternalStore(
    subscribeTeamAlerts,
    getTeamAlertsSnapshot,
    getTeamAlertsSnapshot
  );

  const actions = useListShareActions<ListedProperty>(properties, setProperties, {
    setNetwork: setListedPropertyNetworkShared,
    clearAll: clearListedPropertyAllSharing,
    complete: async (item) => {
      return completeListedPropertyContract(item.id);
    },
    setTeam: async (item, next) => {
      const list = await upsertListedProperty({
        ...item,
        workspaceShared: next,
        updatedAt: new Date().toISOString(),
      });
      return list.find((p) => p.id === item.id);
    },
  });
  const view = actions.view;

  useEffect(() => {
    if (properties.length === 0) return;
    if (consumeListSwipeNudge("properties")) setNudgeFirstCard(true);
  }, [properties.length]);

  // 필터별 건수는 검색 전 원본 기준. 서버 요청과 매칭 집계는 추가하지 않는다.
  const dealView = useMemo(() => filterByDeal(view, dealFilter), [view, dealFilter]);
  const counts = useMemo(() => countByListShareView(dealView), [dealView]);
  const dealCounts = useMemo(
    () => countByDealFilter(view.filter((p) => matchesListShareView(p, shareView))),
    [view, shareView]
  );
  const { entries: baseEntries, completed } = useMemo(
    () => selectPropertyList(view, shareView, dealFilter, query),
    [view, shareView, dealFilter, query]
  );
  // 미확인 새 매칭이 있는 활성 항목 우선(묶음은 가장 최근 미확인 구성원 기준) — 보는 중 순서 고정
  const entries = useMatchListOrder(
    "properties",
    baseEntries,
    (e) => (e.kind === "group" ? e.items.map((p) => p.id) : [e.property.id]),
    `${shareView}|${dealFilter}`
  );
  const visibleCount = entries.length + completed.length;
  const scrollShareId = searchParams.get("scrollShare");
  const scrollTarget = scrollShareId ? view.find((p) => p.id === scrollShareId) : undefined;

  // 공유 전환이 필요하면 ListScrollShareTarget에서 거래 해제까지 한 번의 URL 갱신으로 처리한다.
  // 검색은 전환 후 묶음 구성원이 실제 표시될 때 유지하고, 접근 불가 대상은 아무것도 바꾸지 않는다.
  const revealedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!scrollShareId) {
      revealedFor.current = null;
      return;
    }
    if (!scrollTarget || revealedFor.current === scrollShareId) return;
    const plan = planPropertyListReveal(view, scrollShareId, shareView, dealFilter, query);
    if (!plan) return;
    revealedFor.current = scrollShareId;
    if (plan.share === shareView && plan.clearDeal) setDealFilter("all");
    if (plan.clearSearch) setQuery("");
  }, [scrollShareId, scrollTarget, view, shareView, dealFilter, query, setDealFilter]);

  const pendingProperty = pending
    ? view.find((p) => p.id === pending.id)
    : undefined;
  const pendingBusy = pending ? actions.isBusy(pending.id) : false;

  const closePending = () => {
    if (pendingBusy) return;
    setPending(null);
  };

  const propertyHref = (p: ListedProperty) => {
    const scroll = hasUnseenMatchForProperty(p.id) ? "?scrollMatch=1" : "";
    return `/properties/${p.id}${scroll}`;
  };

  const openProperty = (p: ListedProperty) => {
    markShareRowSeen("properties", p, myId);
    if (!routePending) startRoute(() => router.push(propertyHref(p)));
  };

  const myId = peekCurrentUser()?.id;
  const matchCounts = usePropertyMatchCounts(properties, myId);
  const phoneScope = Boolean(phoneChoice && myId === phoneChoice.viewerId && getAuthEpoch() === phoneChoice.epoch);
  const phoneProperty = phoneScope && phoneChoice
    ? view.find((p) => p.id === phoneChoice.propertyId)
    : undefined;
  const phoneContacts = phoneProperty && phoneChoice?.state === "ready" && (!phoneChoice.recheck || canRecheckSharedPhone(phoneProperty, myId))
    ? propertyListPhoneContacts(phoneProperty) : [];
  const closePhoneChoice = () => { phoneRequest.current += 1; setPhoneChoice(null); };
  const openPhoneChoice = (propertyId: string) => {
    if (!myId) return;
    const p = view.find((item) => item.id === propertyId);
    if (!p) return;
    const contacts = propertyListPhoneContacts(p);
    const epoch = getAuthEpoch(), request = ++phoneRequest.current;
    const scope = { propertyId, viewerId: myId, epoch };
    if (contacts.length > 1) {
      setPhoneChoice({ ...scope, recheck: false, state: "ready" });
      return;
    }
    if (contacts.length !== 0 || !canRecheckSharedPhone(p, myId)) return;
    setPhoneChoice({ ...scope, recheck: true, state: "checking" });
    // 기존 인증된 목록 조회만 사용한다. 외부 매칭 풀·비공유 원본을 우회 조회하지 않는다.
    void loadListedPropertiesList().then((result) => {
      if (request !== phoneRequest.current || getAuthEpoch() !== epoch || peekCurrentUser()?.id !== myId) return;
      const latest = result.ok ? result.items.find((item) => item.id === propertyId) : undefined;
      const state = !result.ok ? "error" : !latest || !canRecheckSharedPhone(latest, myId)
        ? "unavailable" : propertyListPhoneContacts(latest).length ? "ready" : "missing";
      setPhoneChoice({ ...scope, recheck: true, state });
    }).catch(() => {
      if (request === phoneRequest.current && getAuthEpoch() === epoch && peekCurrentUser()?.id === myId) {
        setPhoneChoice({ ...scope, recheck: true, state: "error" });
      }
    });
  };
  const phoneMessage = phoneChoice?.state === "checking" ? "공유 연락처를 확인하는 중입니다."
    : phoneChoice?.state === "error" ? "연락처를 확인하지 못했습니다. 다시 시도해 주세요."
    : phoneChoice?.state === "unavailable" || !phoneProperty ? "현재 조회할 수 없는 매물입니다."
    : phoneChoice?.state === "missing" ? "공유된 매물에 등록된 전화번호가 없습니다."
    : phoneContacts.length === 0 ? "공유 연락처가 변경되었거나 등록된 번호가 없습니다." : undefined;

  const confirmPending = async () => {
    if (!pending || !pendingProperty || pendingBusy) return;
    const ok =
      pending.type === "revoke"
        ? await actions.clearAll(pendingProperty)
        : await actions.complete(pendingProperty);
    if (ok) {
      setNudgeFirstCard(false);
      setPending(null);
    }
  };

  const requestDelete = async (p: ListedProperty) => {
    // 타인 팀공유 항목은 영구 삭제가 아니라 내 목록 숨김(기존 안내 유지)
    if (isForeignTeamItem(p.createdBy, myId)) {
      if (!confirmForeignTeamDelete("매물")) return;
      try {
        await deleteListedProperty(p.id);
      } catch (err) {
        alert(err instanceof Error ? err.message : "삭제에 실패했습니다.");
      }
      return;
    }
    setDeleteTargetId(p.id);
  };

  const confirmDelete = async () => {
    if (!deleteTargetId || deleteBusy) return;
    setDeleteBusy(true);
    try {
      await deleteListedProperty(deleteTargetId);
      setProperties((prev) => prev.filter((x) => x.id !== deleteTargetId));
      setDeleteTargetId(null);
    } catch (err) {
      alert(err instanceof Error ? err.message : "삭제에 실패했습니다.");
    } finally {
      setDeleteBusy(false);
    }
  };

  const renderSingle = (p: ListedProperty, index: number) => {
    const done = Boolean(p.contractCompleted);
    const showTeamChip = Boolean(p.workspaceId);
    const foreign = isForeignTeamItem(p.createdBy, myId);
    const rights = listShareRights({
      ownerId: p.createdBy,
      myUserId: myId,
      item: p,
    });
    const busy = actions.isBusy(p.id);

    return (
      <Fragment key={p.id}>
        <PrefetchHref href={propertyHref(p)} />
        <div id={`list-property-${p.id}`}>
          <PropertyListCard
            property={p}
            viewerId={myId}
            variant="page"
            matchCount={matchCounts.get(p.id)}
            onOpen={() => openProperty(p)}
            onNavigate={openAddressNavi}
            onPhoneChoice={openPhoneChoice}
            right={
              showTeamChip || rights.canToggleShare ? (
                <ListShareChips
                  networkShared={p.networkShared === true}
                  teamShared={p.workspaceShared === true}
                  done={done}
                  disabled={busy}
                  foreign={foreign}
                  showTeam={showTeamChip}
                  canToggle={rights.canToggleShare}
                  onToggleNetwork={() => void actions.toggleNetwork(p)}
                  onToggleTeam={() => void actions.toggleTeam(p)}
                  variant="switch"
                  teamNew={isShareUnseen("properties", p.id, p)}
                />
              ) : null
            }
            renderCard={(card) => (
              <SwipeRevealRow
                revealActionsOnDrag
                disabled={busy}
                hintNudge={nudgeFirstCard && index === 0}
                leftActionLabel={done ? "복구/수정" : "계약완료"}
                rightActionLabel={
                  rights.canRevokeAll
                    ? revokeActionLabel(p)
                    : foreign
                      ? "내 목록 숨김"
                      : "삭제"
                }
                rightActionClassName={
                  rights.canRevokeAll || foreign ? "bg-gray-600" : "bg-red-500"
                }
                onTap={() => openProperty(p)}
                onSwipeLeft={
                  rights.canRestore
                    ? () => {
                        markShareRowSeen("properties", p, myId);
                        router.push(`/properties/${p.id}?restore=1`);
                      }
                    : rights.canComplete
                      ? () => setPending({ id: p.id, type: "complete" })
                      : undefined
                }
                onSwipeRight={
                  rights.canRevokeAll
                    ? () => setPending({ id: p.id, type: "revoke" })
                    : foreign || (!p.workspaceShared && !p.networkShared)
                      ? () => void requestDelete(p)
                      : undefined
                }
              >
                {card}
              </SwipeRevealRow>
            )}
          />
        </div>
      </Fragment>
    );
  };

  const renderEntry = (entry: PropertyListEntry, index: number) =>
    entry.kind === "group" ? (
      <div key={entry.key} id={`list-property-${entry.items[0]?.id}`}>
        <TeamPropertyGroupCard
          items={entry.items}
          viewerId={myId}
          onOpen={openProperty}
          onNavigate={openAddressNavi}
          onPhoneChoice={openPhoneChoice}
        />
      </div>
    ) : (
      renderSingle(entry.property, index)
    );

  return (
    <main className="-mx-4 min-h-dvh bg-[#F0F4F8] shadow-[0_160px_0_#F0F4F8] px-3 pb-4 max-[370px]:px-[9px]">
      {routePending ? <RoutePendingNotice/> : null}
      <ListScrollShareTarget
        idPrefix="list-property"
        targetTab={
          scrollTarget ? listViewForItem(scrollTarget, shareView) : null
        }
        currentTab={shareView}
        onSelectTab={(tab) =>
          setShareView(tab, {
            clearDeal: scrollTarget
              ? !matchesDealFilter(scrollTarget, dealFilter)
              : false,
          })
        }
      />
      <ListPageHeader kind="property" count={properties.length} loading={loading} />
      <PullToRefresh load={loadListedPropertiesList} disabled={loading} />

      <div className="-mx-3 space-y-1.5 bg-[linear-gradient(#142D50_75px,transparent_75px)] px-3 pb-2 pt-px max-[370px]:-mx-[9px] max-[370px]:px-[9px]">
        <div className="relative">
        <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-[13px] top-1/2 z-[1] h-[19px] w-[19px] -translate-y-1/2 text-[#627289]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="7.5" /><path d="m16 16 5 5" /></svg>
        <ListSearchInput
          value={query}
          onChange={setQuery}
          placeholder="주소 · 호실 · 유형"
          aria-label="매물 검색"
          className="min-h-[44px] !rounded-[13px] !border-[#D8E0E9] !pl-[41px] !pr-2.5 !text-[16px] placeholder:!text-[#617086]"
        />
        </div>
        <div className="flex w-full items-stretch gap-1.5 rounded-[12px] bg-white p-[3px] shadow-[0_2px_5px_rgba(23,52,84,.07)] max-[370px]:gap-[3px]">
          <DealTypeFilter value={dealFilter} counts={dealCounts} onChange={setDealFilter} />
          <div className="min-w-0 flex-1">
            <ListShareFilter label="매물 공유 필터" value={shareView} counts={counts} onChange={setShareView} />
          </div>
        </div>

        {failed ? <ListLoadFailedNotice onRetry={retry} /> : null}
        {loading ? (
          <AppLoading/>
        ) : visibleCount === 0 && failed ? null : visibleCount === 0 ? (
          <div className="rounded-2xl border border-gray-200 bg-white px-4 py-10 text-center">
            <p className="text-[15px] font-semibold text-gray-500">
              {query.trim()
                ? "검색 결과가 없습니다."
                : isEntityListEmptyConfirmed(status, properties.length)
                  ? "등록된 매물이 없습니다."
                  : dealFilter !== "all"
                    ? "선택한 조건에 해당하는 매물이 없습니다."
                    : "이 목록에 해당하는 매물이 없습니다."}
            </p>
            {!isEntityListEmptyConfirmed(status, properties.length) && dealFilter !== "all" ? (
              <button
                type="button"
                data-testid="deal-filter-reset"
                onClick={() => setDealFilter("all")}
                className="mt-2 text-[13px] font-bold text-sky-700 underline"
              >
                거래종류 초기화
              </button>
            ) : null}
            {isEntityListEmptyConfirmed(status, properties.length) ? (
              <p className="mt-1 text-[13px] text-gray-400">
                오른쪽 위 버튼으로 추가해 주세요.
              </p>
            ) : null}
          </div>
        ) : (
          <div className="space-y-1.5 overflow-visible">
            {entries.map((entry, index) => renderEntry(entry, index))}
            {completed.length > 0 ? (
              <>
                <p className="pt-2 text-[13px] font-bold text-gray-500">
                  계약완료 ({completed.length})
                </p>
                {completed.map((entry, index) =>
                  renderEntry(entry, entries.length + index)
                )}
              </>
            ) : null}
          </div>
        )}
      </div>

      <Modal
        open={Boolean(pending)}
        onClose={closePending}
        title={
          pending?.type === "revoke"
            ? `${pendingProperty ? revokeActionLabel(pendingProperty) : "비공유로 전환"}할까요?`
            : "매물을 계약완료할까요?"
        }
        description={
          pending?.type === "revoke"
            ? "팀·협업업체 공유가 해제되고 비공유 목록에 표시됩니다. 등록된 매물은 삭제되지 않습니다."
            : [
                `${propertyListBaseAddress(pendingProperty?.address) || "이 매물"}을(를) 계약완료 처리합니다. 전체·비공유 목록 하단에 표시됩니다.`,
                pendingProperty ? completeShareWarning(pendingProperty) : null,
              ]
                .filter(Boolean)
                .join(" ")
        }
      >
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="secondary"
            disabled={pendingBusy}
            onClick={closePending}
          >
            아니오
          </Button>
          <Button disabled={pendingBusy} onClick={() => void confirmPending()}>
            {pendingBusy ? "처리 중…" : "예"}
          </Button>
        </div>
      </Modal>
      <NaviAppModal open={Boolean(naviAddress)} address={naviAddress} onClose={() => setNaviAddress("")} />
      <PropertyPhoneChoiceModal open={phoneScope} contacts={phoneContacts} message={phoneMessage} onClose={closePhoneChoice} />
      <PermanentDeleteConfirmModal
        open={Boolean(deleteTargetId)}
        kind="매물"
        busy={deleteBusy}
        onCancel={() => setDeleteTargetId(null)}
        onConfirm={() => void confirmDelete()}
      />
    </main>
  );
}
