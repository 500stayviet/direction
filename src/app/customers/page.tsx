"use client";

import { ListLoadFailedNotice } from "@/components/ListLoadFailedNotice";
import { Fragment, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ListScrollShareTarget } from "@/components/ListScrollShareTarget";
import { PrefetchHref } from "@/components/PrefetchHref";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { ListSearchInput } from "@/components/CustomerSearchInput";
import { CustomerListCard } from "@/components/CustomerListCard";
import { SwipeRevealRow } from "@/components/SwipeRevealRow";
import {
  matchesBudgetSearch,
  matchesPhoneSearch,
} from "@/lib/format";
import { consumeListSwipeNudge } from "@/lib/customerSwipeHint";
import {
  clearCustomerAllSharing,
  completeCustomerContract,
  deleteCustomer,
  getSchedulesByCustomer,
  LINKED_SCHEDULES_CHANGED,
  setCustomerNetworkShared,
  upsertCustomer,
} from "@/lib/storage";
import { peekCurrentUser } from "@/lib/auth";
import {
  confirmForeignTeamDelete,
  isForeignTeamItem,
} from "@/lib/teamActionGuard";
import { PermanentDeleteConfirmModal } from "@/components/PermanentDeleteConfirmModal";
import {
  getTeamAlertsSnapshot,
  hasUnseenMatchForCustomer,
  isShareUnseen,
  markShareSeen,
  subscribeTeamAlerts,
} from "@/lib/teamAlerts";
import {
  isEntityListEmptyConfirmed,
  useCustomersList,
} from "@/hooks/useEntityList";
import { ListShareChips } from "@/components/ListShareChips";
import { CustomerShareFilter } from "./CustomerShareFilter";
import { DealTypeFilter } from "@/components/DealTypeFilter";
import { useDealTypeFilter } from "@/hooks/useDealTypeFilter";
import { countByDealFilter, filterByDeal, matchesDealFilter } from "@/lib/listDealFilter";
import { useCustomerShareView } from "@/hooks/useShareTab";
import { useCustomerMatchCounts } from "@/hooks/useCustomerMatchCounts";
import { useListShareActions } from "@/hooks/useListShareActions";
import {
  completeShareWarning,
  countByCustomerShareView,
  customerViewForItem,
  listShareRights,
  matchesCustomerShareView,
  planScrollReveal,
  revokeActionLabel,
  splitByCustomerShareView,
} from "@/lib/networkShare";
import type { Customer } from "@/lib/types";

type PendingAction = {
  id: string;
  type: "complete" | "revoke";
};

function matchesQuery(c: Customer, q: string): boolean {
  if (!q) return true;
  return (
    c.name.toLowerCase().includes(q) ||
    matchesPhoneSearch(c.phone, q) ||
    matchesBudgetSearch(c, q) ||
    (c.moveInFrom ?? "").includes(q) ||
    (c.moveInTo ?? "").includes(q) ||
    (c.moveInDate ?? "").toLowerCase().includes(q)
  );
}

export default function CustomerListPage() {
  // useSearchParams(공유 탭) 때문에 Suspense 안에서 렌더한다
  return (
    <Suspense fallback={null}>
      <CustomerListPageInner />
    </Suspense>
  );
}

function CustomerListPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [query, setQuery] = useState("");
  const {
    items: customers,
    status,
    loading,
    failed,
    retry,
    setItems: setCustomers,
  } = useCustomersList();
  const [shareView, setShareView] = useCustomerShareView();
  const [dealFilter, setDealFilter] = useDealTypeFilter();
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [nudgeFirstCard, setNudgeFirstCard] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{
    id: string;
    linked: string[];
  } | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  useSyncExternalStore(
    subscribeTeamAlerts,
    getTeamAlertsSnapshot,
    getTeamAlertsSnapshot
  );

  const actions = useListShareActions<Customer>(customers, setCustomers, {
    setNetwork: setCustomerNetworkShared,
    clearAll: clearCustomerAllSharing,
    complete: async (item) => {
      return completeCustomerContract(item.id);
    },
    setTeam: async (item, next) => {
      const list = await upsertCustomer({
        ...item,
        workspaceShared: next,
        updatedAt: new Date().toISOString(),
      });
      return list.find((c) => c.id === item.id);
    },
  });
  const view = actions.view;

  useEffect(() => {
    if (customers.length === 0) return;
    if (consumeListSwipeNudge("customers")) setNudgeFirstCard(true);
  }, [customers.length]);

  // 검색 전 건수 — 필터마다 항목을 한 번씩만 센다(이미 로드된 목록에서 계산, 서버 요청 없음)
  // 공유 건수는 선택한 거래종류 기준, 거래 건수는 선택한 공유 상태 기준 (모두 검색 전 원본)
  const dealView = useMemo(() => filterByDeal(view, dealFilter), [view, dealFilter]);
  const counts = useMemo(() => countByCustomerShareView(dealView), [dealView]);
  const dealCounts = useMemo(
    () => countByDealFilter(view.filter((c) => matchesCustomerShareView(c, shareView))),
    [view, shareView]
  );

  const { active, completed } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const split = splitByCustomerShareView(dealView, shareView);
    return {
      active: split.active.filter((c) => matchesQuery(c, q)),
      completed: split.completed.filter((c) => matchesQuery(c, q)),
    };
  }, [dealView, shareView, query]);

  const visibleCount = active.length + completed.length;
  const scrollShareId = searchParams.get("scrollShare");
  const scrollTarget = scrollShareId
    ? view.find((c) => c.id === scrollShareId)
    : undefined;

  // 알림 대상이 검색에 가려져 있으면(대상당 한 번) 검색만 해제한다 — 필터 전환은 ListScrollShareTarget 이 맡는다
  const revealedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!scrollShareId || !scrollTarget || revealedFor.current === scrollShareId) return;
    revealedFor.current = scrollShareId;
    // 공유 탭 전환이 필요하면 ListScrollShareTarget 의 전환(onSelectTab)과 한 번에 해제하고,
    // 전환이 필요 없을 때만 여기서 직접 해제한다
    if (
      !matchesDealFilter(scrollTarget, dealFilter) &&
      customerViewForItem(scrollTarget, shareView) === shareView
    ) {
      setDealFilter("all");
    }
    const q = query.trim().toLowerCase();
    const plan = planScrollReveal({
      hasTarget: true,
      shownNow: [...active, ...completed].some((c) => c.id === scrollTarget.id),
      viewMatches: matchesCustomerShareView(scrollTarget, shareView),
      shownInHomeWithQuery: matchesQuery(scrollTarget, q),
    });
    if (plan.clearSearch) setQuery("");
  }, [scrollShareId, scrollTarget, active, completed, shareView, query, dealFilter, setDealFilter]);

  const pendingCustomer = pending
    ? view.find((c) => c.id === pending.id)
    : undefined;
  const pendingBusy = pending ? actions.isBusy(pending.id) : false;

  const closePending = () => {
    if (pendingBusy) return;
    setPending(null);
  };

  const customerHref = (c: Customer) => {
    const scroll = hasUnseenMatchForCustomer(c.id) ? "?scrollMatch=1" : "";
    return `/customers/${c.id}${scroll}`;
  };

  const openCustomer = (c: Customer) => {
    if (isShareUnseen("customers", c.id)) {
      markShareSeen("customers", c.id);
    }
    router.push(customerHref(c));
  };

  const myId = peekCurrentUser()?.id;
  // 목록 상위에서 한 번만 집계 — 삭제·제외를 뺀 유효 매칭 총수(조회 중·실패면 undefined)
  const matchCounts = useCustomerMatchCounts(view, myId);

  const confirmPending = async () => {
    if (!pending || !pendingCustomer || pendingBusy) return;
    const ok =
      pending.type === "revoke"
        ? await actions.clearAll(pendingCustomer)
        : await actions.complete(pendingCustomer);
    if (ok) {
      setNudgeFirstCard(false);
      setPending(null);
    }
  };

  const requestDelete = async (c: Customer) => {
    // 타인 팀공유 항목은 영구 삭제가 아니라 내 목록 숨김(기존 안내 유지)
    if (isForeignTeamItem(c.createdBy, myId)) {
      if (!confirmForeignTeamDelete("고객")) return;
      try {
        await deleteCustomer(c.id);
      } catch (err) {
        alert(err instanceof Error ? err.message : "삭제에 실패했습니다.");
      }
      return;
    }
    const related = await getSchedulesByCustomer(c.id);
    setDeleteTarget({
      id: c.id,
      linked: related
        .filter((s) => !s.createdBy || s.createdBy === myId)
        .map((s) => s.id),
    });
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleteBusy) return;
    setDeleteBusy(true);
    try {
      await deleteCustomer(deleteTarget.id, deleteTarget.linked);
      setCustomers((prev) => prev.filter((x) => x.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "삭제에 실패했습니다.";
      alert(msg);
      if (msg === LINKED_SCHEDULES_CHANGED) {
        // 대상이 바뀌었으므로 새 개수로 다시 확인받는다
        const related = await getSchedulesByCustomer(deleteTarget.id);
        setDeleteTarget({
          id: deleteTarget.id,
          linked: related
            .filter((s) => !s.createdBy || s.createdBy === myId)
            .map((s) => s.id),
        });
      }
    } finally {
      setDeleteBusy(false);
    }
  };

  const renderCustomer = (c: Customer, index: number) => {
    const done = Boolean(c.contractCompleted);
    const showTeamChip = Boolean(c.workspaceId);
    const foreign = isForeignTeamItem(c.createdBy, myId);
    const rights = listShareRights({
      ownerId: c.createdBy,
      myUserId: myId,
      item: c,
    });
    const busy = actions.isBusy(c.id);

    return (
      <Fragment key={c.id}>
        <PrefetchHref href={customerHref(c)} />
        <div id={`list-customer-${c.id}`}>
          <CustomerListCard
            customer={c}
            viewerId={myId}
            variant="list"
            showDeadline={false}
            matchCount={matchCounts.get(c.id)}
            onOpen={() => openCustomer(c)}
            right={
              showTeamChip || rights.canToggleShare ? (
                <ListShareChips
                  networkShared={c.networkShared === true}
                  teamShared={c.workspaceShared === true}
                  done={done}
                  disabled={busy}
                  foreign={foreign}
                  showTeam={showTeamChip}
                  canToggle={rights.canToggleShare}
                  onToggleNetwork={() => void actions.toggleNetwork(c)}
                  onToggleTeam={() => void actions.toggleTeam(c)}
                  variant="label"
                  teamNew={isShareUnseen("customers", c.id)}
                  foreignHintText="팀원으로부터 공유받은 고객입니다. 공유 해제는 등록한 팀원만 할 수 있습니다."
                />
              ) : null
            }
            renderCard={(card) => (
              <SwipeRevealRow
                disabled={busy}
                hintNudge={nudgeFirstCard && index === 0}
                leftActionLabel={done ? "복구/수정" : "계약완료"}
                rightActionLabel={
                  rights.canRevokeAll
                    ? revokeActionLabel(c)
                    : foreign
                      ? "내 목록 숨김"
                      : "삭제"
                }
                rightActionClassName={
                  rights.canRevokeAll || foreign ? "bg-gray-600" : "bg-red-500"
                }
                onTap={() => openCustomer(c)}
                onSwipeLeft={
                  rights.canRestore
                    ? () => {
                        markShareSeen("customers", c.id);
                        router.push(`/customers/${c.id}?restore=1`);
                      }
                    : rights.canComplete
                      ? () => setPending({ id: c.id, type: "complete" })
                      : undefined
                }
                onSwipeRight={
                  rights.canRevokeAll
                    ? () => setPending({ id: c.id, type: "revoke" })
                    : foreign || (!c.workspaceShared && !c.networkShared)
                      ? () => void requestDelete(c)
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

  return (
    <main className="-mx-4 min-h-dvh bg-gradient-to-b from-[#E0F2FE] from-0% to-[#F8FAFC] to-[360px] px-4 pb-4">
      <ListScrollShareTarget
        idPrefix="list-customer"
        targetTab={
          scrollTarget ? customerViewForItem(scrollTarget, shareView) : null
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
      {/* 승인 시안 헤더: 왼쪽 제목 + 작은 총 인원, 오른쪽 등록 버튼 — 하늘색 배경에 녹아들게 투명 처리 */}
      <header
        data-alert-anchor
        className="sticky top-0 z-20 -mx-4 mb-3 bg-[#E0F2FE]/90 px-4 backdrop-blur supports-[backdrop-filter]:bg-[#E0F2FE]/75"
      >
        <div
          className="flex items-center gap-2 py-2"
          style={{ paddingTop: "env(safe-area-inset-top)" }}
        >
          <Link
            href="/"
            aria-label="뒤로"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-lg text-gray-700 shadow-sm transition-all duration-150 active:scale-95"
          >
            ←
          </Link>
          <div className="flex min-w-0 flex-1 items-baseline gap-1.5">
            <h1 className="truncate text-[20px] font-extrabold leading-tight tracking-tight text-[#0E7490]">
              고객리스트
            </h1>
            <span className="shrink-0 text-[13px] font-semibold text-slate-500">
              {loading ? "불러오는 중…" : `총 ${customers.length}명`}
            </span>
          </div>
          <Link
            href="/customers/new"
            className="inline-flex min-h-11 shrink-0 items-center justify-center whitespace-nowrap rounded-[10px] bg-[#0E7490] px-3 text-[14px] font-bold text-white active:scale-[0.98]"
          >
            + 고객 등록
          </Link>
        </div>
      </header>

      <div className="space-y-3 pb-2">
        <ListSearchInput
          value={query}
          onChange={setQuery}
          placeholder="이름 · 전화 · 보증금"
          aria-label="고객 검색"
          className="min-h-[44px] rounded-[10px] border-sky-300 bg-white px-4 shadow-none"
        />
        <div className="@container flex w-full items-stretch gap-[3px]">
          <DealTypeFilter value={dealFilter} counts={dealCounts} onChange={setDealFilter} />
          <div className="min-w-0 flex-1">
            <CustomerShareFilter value={shareView} counts={counts} onChange={setShareView} />
          </div>
        </div>

        {failed ? <ListLoadFailedNotice onRetry={retry} /> : null}
        {loading ? (
          <div className="rounded-2xl border border-gray-200 bg-white px-4 py-10 text-center">
            <p className="text-[15px] font-semibold text-gray-400">불러오는 중…</p>
          </div>
        ) : visibleCount === 0 && failed ? null : visibleCount === 0 ? (
          <div className="rounded-2xl border border-gray-200 bg-white px-4 py-10 text-center">
            <p className="text-[15px] font-semibold text-gray-500">
              {query.trim()
                ? "검색 결과가 없습니다."
                : isEntityListEmptyConfirmed(status, customers.length)
                  ? "등록된 고객이 없습니다."
                  : dealFilter !== "all"
                    ? "선택한 조건에 해당하는 고객이 없습니다."
                    : "이 목록에 해당하는 고객이 없습니다."}
            </p>
            {!isEntityListEmptyConfirmed(status, customers.length) && dealFilter !== "all" ? (
              <button
                type="button"
                data-testid="deal-filter-reset"
                onClick={() => setDealFilter("all")}
                className="mt-2 text-[13px] font-bold text-sky-700 underline"
              >
                거래종류 초기화
              </button>
            ) : null}
            {isEntityListEmptyConfirmed(status, customers.length) ? (
              <p className="mt-1 text-[13px] text-gray-400">
                오른쪽 위 버튼으로 추가해 주세요.
              </p>
            ) : null}
          </div>
        ) : (
          <div className="space-y-px">
            {active.map((c, index) => renderCustomer(c, index))}
            {completed.length > 0 ? (
              <>
                <p className="pt-2 text-[13px] font-bold text-gray-500">
                  계약완료 ({completed.length})
                </p>
                {completed.map((c, index) =>
                  renderCustomer(c, active.length + index)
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
            ? `${pendingCustomer ? revokeActionLabel(pendingCustomer) : "비공유로 전환"}할까요?`
            : "고객을 계약완료할까요?"
        }
        description={
          pending?.type === "revoke"
            ? "팀·협업업체 공유가 해제되고 비공유 목록으로 이동합니다. 등록된 고객은 삭제되지 않습니다."
            : [
                `${pendingCustomer?.name || "이 고객"} 고객을 계약완료 처리합니다. 비공유 목록 하단으로 이동합니다.`,
                pendingCustomer ? completeShareWarning(pendingCustomer) : null,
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
      <PermanentDeleteConfirmModal
        open={Boolean(deleteTarget)}
        kind="고객"
        linkedScheduleCount={deleteTarget?.linked.length ?? 0}
        busy={deleteBusy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
      />
    </main>
  );
}
