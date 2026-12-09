"use client";

import { ListLoadFailedNotice } from "@/components/ListLoadFailedNotice";
import { Fragment, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ListScrollShareTarget } from "@/components/ListScrollShareTarget";
import { PrefetchHref } from "@/components/PrefetchHref";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { ListSearchInput } from "@/components/CustomerSearchInput";
import { CustomerListCard } from "@/components/CustomerListCard";
import { StickyActionBar } from "@/components/StickyActionBar";
import { SwipeRevealRow } from "@/components/SwipeRevealRow";
import {
  matchesBudgetSearch,
  matchesPhoneSearch,
} from "@/lib/format";
import { consumeListSwipeNudge } from "@/lib/customerSwipeHint";
import {
  clearCustomerAllSharing,
  completeCustomerContract,
  setCustomerNetworkShared,
  upsertCustomer,
} from "@/lib/storage";
import { peekCurrentUser } from "@/lib/auth";
import { isForeignTeamItem } from "@/lib/teamActionGuard";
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
import { isDemoEntityId } from "@/lib/demoSeedPayload";
import { ListShareChips } from "@/components/ListShareChips";
import { ShareCategoryTabs } from "@/components/ShareCategoryTabs";
import { ShareFilterControl } from "@/components/ShareFilterControl";
import { useShareView } from "@/hooks/useShareTab";
import { useListShareActions } from "@/hooks/useListShareActions";
import {
  completeShareWarning,
  countByShareView,
  homeShareView,
  listShareRights,
  matchesShareView,
  planScrollReveal,
  revokeActionLabel,
  shareViewTab,
  splitByShareView,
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
  const [shareView, setShareView] = useShareView();
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [nudgeFirstCard, setNudgeFirstCard] = useState(false);
  useSyncExternalStore(
    subscribeTeamAlerts,
    getTeamAlertsSnapshot,
    getTeamAlertsSnapshot
  );

  const actions = useListShareActions<Customer>(customers, setCustomers, {
    setNetwork: setCustomerNetworkShared,
    clearAll: clearCustomerAllSharing,
    complete: async (item) => {
      if (isDemoEntityId(item.id)) {
        const list = await upsertCustomer({
          ...item,
          contractCompleted: true,
          updatedAt: new Date().toISOString(),
        });
        const found = list.find((c) => c.id === item.id);
        if (!found) throw new Error("계약완료 처리에 실패했습니다.");
        return found;
      }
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
  const counts = useMemo(() => countByShareView(view), [view]);

  const { active, completed } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const split = splitByShareView(view, shareView);
    return {
      active: split.active.filter((c) => matchesQuery(c, q)),
      completed: split.completed.filter((c) => matchesQuery(c, q)),
    };
  }, [view, shareView, query]);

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
    const q = query.trim().toLowerCase();
    const plan = planScrollReveal({
      hasTarget: true,
      shownNow: [...active, ...completed].some((c) => c.id === scrollTarget.id),
      viewMatches: matchesShareView(scrollTarget, shareView),
      shownInHomeWithQuery: matchesQuery(scrollTarget, q),
    });
    if (plan.clearSearch) setQuery("");
  }, [scrollShareId, scrollTarget, active, completed, shareView, query]);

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

  const renderCustomer = (c: Customer, index: number) => {
    const done = Boolean(c.contractCompleted);
    const showTeamChip = Boolean(c.workspaceId) && !isDemoEntityId(c.id);
    const foreign = isForeignTeamItem(c.createdBy, myId);
    const rights = listShareRights({
      ownerId: isDemoEntityId(c.id) ? myId : c.createdBy,
      myUserId: myId,
      isDemo: isDemoEntityId(c.id),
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
                />
              ) : null
            }
            renderCard={(card) => (
              <SwipeRevealRow
                disabled={busy}
                hintNudge={nudgeFirstCard && index === 0}
                leftActionLabel={done ? "복구/수정" : "계약완료"}
                rightActionLabel={revokeActionLabel(c)}
                rightActionClassName="bg-gray-600"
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
    <main className="-mx-4 min-h-dvh bg-[#F9FAFB] px-4 pb-4">
      <ListScrollShareTarget
        idPrefix="list-customer"
        targetTab={
          scrollTarget
            ? matchesShareView(scrollTarget, shareView)
              ? shareView
              : homeShareView(scrollTarget)
            : null
        }
        currentTab={shareView}
        onSelectTab={setShareView}
      />
      <PageHeader
        title="고객리스트"
        backHref="/"
        titleTone="customer"
        subtitle={loading ? "불러오는 중…" : `등록 ${customers.length}명`}
      />

      <div className="space-y-3 pb-4">
        <ShareCategoryTabs
          value={shareView}
          counts={{ shared: counts.shared, private: counts.private }}
          onChange={setShareView}
        />
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <ListSearchInput
              value={query}
              onChange={setQuery}
              placeholder="이름 · 전화 · 보증금"
              aria-label="고객 검색"
              className="min-h-[44px] rounded-full border-gray-300 bg-white px-4 shadow-none"
            />
          </div>
          {shareViewTab(shareView) === "shared" && shareView !== "private" ? (
            <ShareFilterControl value={shareView} counts={counts} onChange={setShareView} />
          ) : null}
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
                  : "이 목록에 해당하는 고객이 없습니다."}
            </p>
            {isEntityListEmptyConfirmed(status, customers.length) ? (
              <p className="mt-1 text-[13px] text-gray-400">
                아래 버튼으로 추가해 주세요.
              </p>
            ) : null}
          </div>
        ) : (
          <div className="space-y-2">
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

      <StickyActionBar>
        <Link href="/customers/new">
          <Button fullWidth size="lg">
            고객등록하기
          </Button>
        </Link>
      </StickyActionBar>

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
            ? "팀·협업업체 공유가 해제되고 비공유 탭으로 이동합니다. 등록된 고객은 삭제되지 않습니다."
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
    </main>
  );
}
