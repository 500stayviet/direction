"use client";

import { ListLoadFailedNotice } from "@/components/ListLoadFailedNotice";
import { Fragment, Suspense, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ListScrollShareTarget } from "@/components/ListScrollShareTarget";
import { PrefetchHref } from "@/components/PrefetchHref";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Modal } from "@/components/ui/Modal";
import { StickyActionBar } from "@/components/StickyActionBar";
import { SwipeRevealRow } from "@/components/SwipeRevealRow";
import { PropertyListCard } from "@/components/PropertyListCard";
import { ListSearchInput } from "@/components/CustomerSearchInput";
import { consumeListSwipeNudge } from "@/lib/customerSwipeHint";
import {
  clearListedPropertyAllSharing,
  completeListedPropertyContract,
  setListedPropertyNetworkShared,
  upsertListedProperty,
} from "@/lib/storage";
import { peekCurrentUser } from "@/lib/auth";
import { isForeignTeamItem } from "@/lib/teamActionGuard";
import {
  getTeamAlertsSnapshot,
  hasUnseenMatchForProperty,
  isShareUnseen,
  markShareSeen,
  subscribeTeamAlerts,
} from "@/lib/teamAlerts";
import {
  isEntityListEmptyConfirmed,
  usePropertiesList,
} from "@/hooks/useEntityList";
import { isDemoEntityId } from "@/lib/demoSeedPayload";
import { ListShareChips } from "@/components/ListShareChips";
import { ShareTabBar } from "@/components/ShareTabBar";
import { TeamPropertyGroupCard } from "@/components/TeamPropertyGroupCard";
import { useShareTab } from "@/hooks/useShareTab";
import { useListShareActions } from "@/hooks/useListShareActions";
import { groupTeamOnlyBySameUnit } from "@/lib/duplicateEntity";
import {
  classifyShareTab,
  completeShareWarning,
  countByShareTab,
  listShareRights,
  revokeActionLabel,
  splitPrivateTab,
} from "@/lib/networkShare";
import type { ListedProperty } from "@/lib/types";

type PendingAction = {
  id: string;
  type: "complete" | "revoke";
};

function matchesQuery(p: ListedProperty, q: string): boolean {
  if (!q) return true;
  return (
    p.address.toLowerCase().includes(q) ||
    p.roomNo.toLowerCase().includes(q) ||
    (p.buildingName ?? "").toLowerCase().includes(q) ||
    (p.roomType ?? "").includes(q) ||
    (p.dealType ?? "").includes(q) ||
    (p.moveInFrom ?? "").includes(q) ||
    (p.moveInTo ?? "").includes(q) ||
    (p.moveInDate ?? "").toLowerCase().includes(q)
  );
}

function byCreatedDesc(a: ListedProperty, b: ListedProperty): number {
  return (
    new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime() ||
    (a.id < b.id ? 1 : -1)
  );
}

type ListEntry =
  | { kind: "single"; property: ListedProperty }
  | { kind: "group"; key: string; items: ListedProperty[] };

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
  const searchParams = useSearchParams();
  const {
    items: properties,
    status,
    loading,
    failed,
    retry,
    setItems: setProperties,
  } = usePropertiesList();
  const [shareTab, setShareTab] = useShareTab();
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState<PendingAction | null>(null);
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
      if (isDemoEntityId(item.id)) {
        const list = await upsertListedProperty({
          ...item,
          contractCompleted: true,
          updatedAt: new Date().toISOString(),
        });
        const found = list.find((p) => p.id === item.id);
        if (!found) throw new Error("계약완료 처리에 실패했습니다.");
        return found;
      }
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

  // 검색 전 건수 — 항목당 한 탭만 센다
  const counts = useMemo(() => countByShareTab(view), [view]);

  const { entries, completed } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const inTab = view.filter((p) => classifyShareTab(p) === shareTab);
    if (shareTab === "private") {
      const split = splitPrivateTab(inTab);
      const pick = (list: ListedProperty[]): ListEntry[] =>
        list
          .filter((p) => matchesQuery(p, q))
          .map((property) => ({ kind: "single", property }));
      return { entries: pick(split.active), completed: pick(split.completed) };
    }
    const sorted = [...inTab].sort(byCreatedDesc);
    if (shareTab === "team") {
      // 원본 행을 먼저 묶고, 구성원 하나라도 검색에 맞으면 묶음 카드를 보인다
      const groups = groupTeamOnlyBySameUnit(sorted);
      const out: ListEntry[] = [];
      for (const g of groups) {
        if (!g.items.some((p) => matchesQuery(p, q))) continue;
        const first = g.items[0];
        if (g.items.length >= 2 && g.key) {
          out.push({ kind: "group", key: g.key, items: g.items });
        } else if (first) {
          out.push({ kind: "single", property: first });
        }
      }
      return { entries: out, completed: [] as ListEntry[] };
    }
    return {
      entries: sorted
        .filter((p) => matchesQuery(p, q))
        .map((property): ListEntry => ({ kind: "single", property })),
      completed: [] as ListEntry[],
    };
  }, [view, shareTab, query]);

  const visibleCount = entries.length + completed.length;
  const scrollShareId = searchParams.get("scrollShare");
  const scrollTarget = scrollShareId
    ? view.find((p) => p.id === scrollShareId)
    : undefined;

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
    if (isShareUnseen("properties", p.id)) {
      markShareSeen("properties", p.id);
    }
    router.push(propertyHref(p));
  };

  const myId = peekCurrentUser()?.id;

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

  const renderSingle = (p: ListedProperty, index: number) => {
    const done = Boolean(p.contractCompleted);
    const showTeamChip = Boolean(p.workspaceId) && !isDemoEntityId(p.id);
    const foreign = isForeignTeamItem(p.createdBy, myId);
    const rights = listShareRights({
      ownerId: isDemoEntityId(p.id) ? myId : p.createdBy,
      myUserId: myId,
      isDemo: isDemoEntityId(p.id),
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
                />
              ) : null
            }
            renderCard={(card) => (
              <SwipeRevealRow
                disabled={busy}
                hintNudge={nudgeFirstCard && index === 0}
                leftActionLabel={done ? "복구/수정" : "계약완료"}
                rightActionLabel={revokeActionLabel(p)}
                rightActionClassName="bg-gray-600"
                onTap={() => openProperty(p)}
                onSwipeLeft={
                  rights.canRestore
                    ? () => {
                        markShareSeen("properties", p.id);
                        router.push(`/properties/${p.id}?restore=1`);
                      }
                    : rights.canComplete
                      ? () => setPending({ id: p.id, type: "complete" })
                      : undefined
                }
                onSwipeRight={
                  rights.canRevokeAll
                    ? () => setPending({ id: p.id, type: "revoke" })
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

  const renderEntry = (entry: ListEntry, index: number) =>
    entry.kind === "group" ? (
      <div key={entry.key} id={`list-property-${entry.items[0]?.id}`}>
        <TeamPropertyGroupCard
          items={entry.items}
          viewerId={myId}
          onOpen={openProperty}
        />
      </div>
    ) : (
      renderSingle(entry.property, index)
    );

  return (
    <main className="-mx-4 min-h-dvh bg-[#F9FAFB] px-4 pb-4">
      <ListScrollShareTarget
        idPrefix="list-property"
        targetTab={scrollTarget ? classifyShareTab(scrollTarget) : null}
        currentTab={shareTab}
        onSelectTab={setShareTab}
      />
      <PageHeader
        title="매물 리스트"
        backHref="/"
        subtitle={loading ? "불러오는 중…" : `등록 ${properties.length}건`}
      />

      <div className="space-y-2 pb-4">
        <ShareTabBar value={shareTab} counts={counts} onChange={setShareTab} />
        <ListSearchInput
          value={query}
          onChange={setQuery}
          placeholder="주소 · 호실 · 유형"
          aria-label="매물 검색"
          className="min-h-[44px] rounded-full border-gray-300 bg-white px-4 shadow-none"
        />

        {failed ? <ListLoadFailedNotice onRetry={retry} /> : null}
        {loading ? (
          <Card>
            <p className="text-sm text-gray-400">불러오는 중…</p>
          </Card>
        ) : visibleCount === 0 && failed ? null : visibleCount === 0 ? (
          <Card>
            <p className="text-sm text-gray-500">
              {query.trim()
                ? "검색 결과가 없습니다."
                : isEntityListEmptyConfirmed(status, properties.length)
                  ? "등록된 매물이 없습니다. 아래 버튼으로 추가해 주세요."
                  : "이 탭에 해당하는 매물이 없습니다."}
            </p>
          </Card>
        ) : (
          <div className="space-y-2 overflow-visible pr-2">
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

      <StickyActionBar>
        <Link href="/properties/new">
          <Button fullWidth size="lg">
            매물등록하기
          </Button>
        </Link>
      </StickyActionBar>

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
            ? "팀·협업업체 공유가 해제되고 비공유 탭으로 이동합니다. 등록된 매물은 삭제되지 않습니다."
            : [
                `${pendingProperty?.address.trim() || "이 매물"}을(를) 계약완료 처리합니다. 비공유 목록 하단으로 이동합니다.`,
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
    </main>
  );
}
