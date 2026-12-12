"use client";

import { ListLoadFailedNotice } from "@/components/ListLoadFailedNotice";
import { Fragment, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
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
  markShareSeen,
  subscribeTeamAlerts,
} from "@/lib/teamAlerts";
import {
  isEntityListEmptyConfirmed,
  usePropertiesList,
} from "@/hooks/useEntityList";
import { ListShareChips } from "@/components/ListShareChips";
import { ShareCategoryTabs } from "@/components/ShareCategoryTabs";
import { ShareFilterControl } from "@/components/ShareFilterControl";
import { TeamPropertyGroupCard } from "@/components/TeamPropertyGroupCard";
import { useShareView } from "@/hooks/useShareTab";
import { useListShareActions } from "@/hooks/useListShareActions";
import { buildPropertyListEntries, listEntriesContain } from "@/lib/duplicateEntity";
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
  const [shareView, setShareView] = useShareView();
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

  // 검색 전 건수 — 필터마다 항목을 한 번씩만 센다(이미 로드된 목록에서 계산, 서버 요청 없음)
  const counts = useMemo(() => countByShareView(view), [view]);

  const { entries, completed } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const split = splitByShareView(view, shareView);
    const single = (property: ListedProperty): ListEntry => ({ kind: "single", property });
    if (shareView === "private" || shareView === "network") {
      return {
        entries: split.active.filter((p) => matchesQuery(p, q)).map(single),
        completed: split.completed.filter((p) => matchesQuery(p, q)).map(single),
      };
    }
    // 공유중 모두·팀공유 — 팀만 공유 원본의 같은 호실만 묶고, 협업 ON 원본은 임의로 합치지 않는다
    const out = buildPropertyListEntries(split.active, (p) => matchesQuery(p, q));
    return {
      entries: out,
      completed: split.completed.filter((p) => matchesQuery(p, q)).map(single),
    };
  }, [view, shareView, query]);

  const visibleCount = entries.length + completed.length;
  const scrollShareId = searchParams.get("scrollShare");
  const scrollTarget = scrollShareId
    ? view.find((p) => p.id === scrollShareId)
    : undefined;

  // 알림 대상(묶음이면 구성원 모두)이 검색에 가려져 있으면 대상당 한 번 검색만 해제한다 — 필터 전환은 ListScrollShareTarget 이 맡는다
  const revealedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!scrollShareId || !scrollTarget || revealedFor.current === scrollShareId) return;
    revealedFor.current = scrollShareId;
    const q = query.trim().toLowerCase();
    const home = homeShareView(scrollTarget);
    const inAll = splitByShareView(view, home);
    const allEntries = buildPropertyListEntries(inAll.active, (p) => matchesQuery(p, q));
    const allCompleted = inAll.completed.filter((p) => matchesQuery(p, q));
    const plan = planScrollReveal({
      hasTarget: true,
      shownNow:
        listEntriesContain(entries, scrollTarget.id) ||
        completed.some((e) => e.kind === "single" && e.property.id === scrollTarget.id),
      viewMatches: matchesShareView(scrollTarget, shareView),
      shownInHomeWithQuery:
        listEntriesContain(allEntries, scrollTarget.id) ||
        allCompleted.some((p) => p.id === scrollTarget.id),
    });
    if (plan.clearSearch) setQuery("");
  }, [scrollShareId, scrollTarget, view, entries, completed, shareView, query]);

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
            variant="list"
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
                  variant="label"
                  teamNew={isShareUnseen("properties", p.id)}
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

  const renderEntry = (entry: ListEntry, index: number) =>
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
    <main className="-mx-4 min-h-dvh bg-[#F9FAFB] px-4 pb-4">
      <ListScrollShareTarget
        idPrefix="list-property"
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
        title="매물 리스트"
        backHref="/"
        subtitle={loading ? "불러오는 중…" : `등록 ${properties.length}건`}
      />

      <div className="space-y-2 pb-4">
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
              placeholder="주소 · 호실 · 유형"
              aria-label="매물 검색"
              className="min-h-[44px] rounded-full border-gray-300 bg-white px-4 shadow-none"
            />
          </div>
          {shareViewTab(shareView) === "shared" && shareView !== "private" ? (
            <ShareFilterControl value={shareView} counts={counts} onChange={setShareView} />
          ) : null}
        </div>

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
                  : "이 목록에 해당하는 매물이 없습니다."}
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
                `${propertyListBaseAddress(pendingProperty?.address) || "이 매물"}을(를) 계약완료 처리합니다. 비공유 목록 하단으로 이동합니다.`,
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
