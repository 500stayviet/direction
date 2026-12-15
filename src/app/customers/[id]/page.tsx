"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { safeChatReturn } from "@/lib/inquiryOwnCard";
import Link from "next/link";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { CustomerForm } from "@/components/CustomerForm";
import { CustomerBrief } from "@/components/CustomerBrief";
import { StickyActionBar } from "@/components/StickyActionBar";
import { DetailHeaderButton } from "@/components/DetailHeaderButton";
import { ListShareChips } from "@/components/ListShareChips";
import {
  MatchExcludeUndoToast,
  MatchingPropertiesSection,
} from "@/components/MatchListPanel";
import {
  MatchAmountFilterButtons,
  MatchAmountFilterModal,
} from "@/components/MatchAmountFilterModal";
import { SaveCompleteModal } from "@/components/SaveCompleteModal";
import {
  NetworkShareConfirmModal,
  type ShareChoice,
} from "@/components/NetworkShareConfirmModal";
import { AppLoading, DetailLoading } from "@/components/AppLoading";
import { withDetailDeadline } from "@/lib/detailLoad";
import { deleteBlockReason, listShareRights } from "@/lib/networkShare";
import {
  confirmForeignTeamDelete,
  isForeignTeamItem,
} from "@/lib/teamActionGuard";
import { peekCurrentUser } from "@/lib/auth";
import {
  deleteCustomer,
  getSchedulesByCustomer,
  LINKED_SCHEDULES_CHANGED,
  ENTITY_GONE_NOTICE,
  wasJustDeletedByMe,
  getCustomerById,
  loadCustomerDetail,
  peekOwnCustomerDetail,
  setCustomerNetworkShared,
  touchRecentCustomer,
  upsertCustomer,
} from "@/lib/storage";
import { usePropertiesList } from "@/hooks/useEntityList";
import { useHiddenFiltered, useMatchPoolEntities } from "@/hooks/useMatchPool";
import {
  availableIdSet,
  judgeAlertTarget,
} from "@/lib/matchPoolFreshness";
import { groupedMatchesForCustomer } from "@/lib/matchDisplay";
import {
  amountFitnessForPair,
  customerFilterBasis,
} from "@/lib/matchCustomerProperty";
import { isFilterActive, matchFilterKey } from "@/lib/matchAmountFilter";
import {
  filterSignature,
  pickAlertEntryItem,
  splitNewMatches,
} from "@/lib/matchNewMatch";
import { useMatchAmountFilter } from "@/hooks/useMatchAmountFilter";
import { useMatchExcludes, useMatchSeen } from "@/hooks/useMatchPrefs";
import { useExternalMatches } from "@/hooks/useExternalMatches";
import { useAuthUserId } from "@/hooks/useAuthUserId";
import { useTeamShareDetailSeen } from "@/hooks/useTeamShareDetailSeen";
import { useExternalUnseenFor } from "@/hooks/useExternalMatchAlerts";
import { markExternalPairSeenNow, parseExternalTarget } from "@/lib/externalMatchAlerts";
import { NetworkMatchList, useNetworkCardController } from "@/components/NetworkMatchSection";
import type { PublicNetworkProperty } from "@/lib/publicNetworkMatch";
import {
  getTeamAlertsSnapshot,
  pickEarlierUnseenMatchPropertyId,
} from "@/lib/teamAlerts";
import { fetchWorkspaceStatus } from "@/lib/workspace";
import type { Customer } from "@/lib/types";
import { PermanentDeleteConfirmModal } from "@/components/PermanentDeleteConfirmModal";

export default function CustomerDetailPage() {
  const params = useParams<{id:string}>();
  const userId = useAuthUserId();
  return <CustomerDetailPageContent key={(userId ?? "") + ":" + params.id}/>;
}

function CustomerDetailPageContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [customer, setCustomer] = useState<Customer | null>(null);
  const { items: properties } = usePropertiesList();
  const [editing, setEditing] = useState(false);
  const [restoreMode, setRestoreMode] = useState(false);
  /** 복구 저장 직전의 공유 범위 선택 — 검증을 통과한 수정 초안을 보관한다 */
  const [restoreDraft, setRestoreDraft] = useState<Customer | null>(null);
  const [restoreSaving, setRestoreSaving] = useState(false);
  const [hasTeam, setHasTeam] = useState(false);
  const [teamStatus, setTeamStatus] = useState<"pending" | "ready" | "failed">("pending");
  const [teamRetry, setTeamRetry] = useState(0);
  const [detailFailed, setDetailFailed] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const restoreStarted = useRef(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [linkedScheduleIds, setLinkedScheduleIds] = useState<string[]>([]);
  const [shareBusy, setShareBusy] = useState(false);
  const [savedOpen, setSavedOpen] = useState(false);
  const [hasTeammates, setHasTeammates] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [undoPair, setUndoPair] = useState<{ customerId: string; propertyId: string } | null>(null);

  const authUserId = useAuthUserId();
  const [loadedForUserId, setLoadedForUserId] = useState<string | null>(null);
  const teamNew = useTeamShareDetailSeen("customers", customer, params.id, authUserId, loadedForUserId);

  useEffect(() => {
    if (!authUserId) return;
    let cancelled = false;
    void withDetailDeadline(loadCustomerDetail(params.id, authUserId)).then(found => {
      if (cancelled) return;
      if (!found) {
        if (!wasJustDeletedByMe(params.id)) alert(ENTITY_GONE_NOTICE);
        router.replace("/");
        return;
      }
      setCustomer(found);
      setLoadedForUserId(authUserId);
      void touchRecentCustomer(found.id);
    }).catch(() => { if (!cancelled) setDetailFailed(true); });
    return () => { cancelled = true; };
  }, [params.id, router, authUserId, retryTick]);

  // 공유 상태와 프로필은 상세 본문을 기다리게 하지 않는다. 팀 상태는 한 번만 조회.
  useEffect(() => {
    if (!authUserId) return;
    let cancelled = false;
    void withDetailDeadline(fetchWorkspaceStatus()).then(ws => {
      if (cancelled) return;
      if (!ws.ok) { setTeamStatus("failed"); return; }
      setTeamStatus("ready");
      setHasTeam(Boolean(ws.workspace));
      setHasTeammates(Boolean(ws.workspace && (ws.workspace.memberCount ?? 0) > 1));
    }).catch(() => { if (!cancelled) setTeamStatus("failed"); });
    return () => { cancelled = true; };
  }, [authUserId, teamRetry]);


  useEffect(() => {
    if (!customer || restoreStarted.current) return;
    if (searchParams.get("restore") !== "1") return;
    // 소유자 확인 전에는 복구 진입을 보류한다 (id 미확인이면 남의 공유 건 판별 불가)
    if (!authUserId) return;
    restoreStarted.current = true;
    if (isForeignTeamItem(customer.createdBy, authUserId)) {
      // 팀 공유로 받은 남의 고객은 수정·복구 진입 불가
      router.replace(`/customers/${customer.id}`);
      return;
    }
    setRestoreMode(true);
    setEditing(true);
  }, [customer, searchParams, router, authUserId]);

  const myId = peekCurrentUser()?.id;
  const matchPool = useMatchPoolEntities(myId, { poll: true });
  const visibleFallbackProperties = useHiddenFiltered(properties, "properties", myId);
  const propertiesForMatch = matchPool.properties ?? visibleFallbackProperties;

  // 저장된 금액 조정(개인 조회 설정) — 없으면 기본 자동 결과
  const { filter: savedFilter, save: saveFilter } = useMatchAmountFilter(
    "customer",
    params.id
  );
  const filterActive = isFilterActive(savedFilter);
  // 제외한 쌍은 기본·금액 조정 결과 모두에서 뺀다(계정별 저장)
  const { excluded, exclude, undo } = useMatchExcludes();
  const matches = useMemo(
    () =>
      customer
        ? groupedMatchesForCustomer(
            customer,
            propertiesForMatch,
            myId,
            filterActive ? savedFilter : null,
            excluded
          )
        : {
            own: [],
            partner: [],
            ownAll: [],
            partnerAll: [],
            eligibleIds: [],
            excludedIds: [],
          },
    [customer, propertiesForMatch, myId, filterActive, savedFilter, excluded]
  );

  // 신규 매칭: 같은 조건에서 새로 들어온 항목만 상단 그룹으로(조건 저장 시 현재 결과가 기준)
  const { entry: seenEntry, reconcile, markSeen } = useMatchSeen(
    matchFilterKey("customer", params.id)
  );
  const filterSig = filterSignature(filterActive ? savedFilter : null);
  const poolReady = matchPool.properties !== null;
  // 신규 판정은 제외·10개 제한 전의 전체 적격 결과 기준 — 순위 변화나 실행 취소로는 신규가 되지 않는다
  const eligibleKey = [...matches.eligibleIds].sort().join(",");
  const excludedKey = [...matches.excludedIds].sort().join(",");
  useEffect(() => {
    if (!customer || editing || !poolReady) return;
    reconcile(
      filterSig,
      eligibleKey ? eligibleKey.split(",") : [],
      excludedKey ? excludedKey.split(",") : []
    );
  }, [customer, editing, poolReady, filterSig, eligibleKey, excludedKey, reconcile]);
  const split = useMemo(
    () =>
      customer
        ? splitNewMatches(matches.own, matches.partner, seenEntry, filterSig, (p) =>
            amountFitnessForPair(customer, p)
          )
        : { fresh: [], own: [], partner: [], partnerIds: new Set<string>() },
    [customer, matches, seenEntry, filterSig]
  );

  // 외부 협력업체 매물 — 서버가 같은 수동 금액 범위로 판정하고, 신규·제외는 외부 공개 ID 기준
  // 알림 진입(extAlert=1)이면 저장한 수동 범위와 분리해 기본(자동) 범위로 조회한다 — 저장 필터는 바꾸지 않는다
  const extAlertEntry = searchParams.get("extAlert") === "1";
  const [viewDefaultRange, setViewDefaultRange] = useState(extAlertEntry);
  useEffect(() => {
    setViewDefaultRange(extAlertEntry);
  }, [params.id, extAlertEntry]);
  const externalFilter = viewDefaultRange ? null : filterActive ? savedFilter : null;
  const externalUnseen = useExternalUnseenFor("customer", params.id);
  // 금액 조정을 적용(또는 초기화)하면 임시 기본 범위 보기를 끝내고 입력한 조건으로 다시 조회한다
  const applyFilterAndEndDefault = useCallback(
    (next: Parameters<typeof saveFilter>[0]) => {
      setViewDefaultRange(false);
      saveFilter(next);
    },
    [saveFilter]
  );
  const external = useExternalMatches<PublicNetworkProperty>(
    "customer",
    params.id,
    externalFilter,
    // 본인 소유·진행 중인 고객 상세에서만 조회한다(팀원 소유·계약완료·편집 화면은 제외)
    Boolean(customer) &&
      !editing &&
      !customer?.contractCompleted &&
      !isForeignTeamItem(customer?.createdBy, authUserId),
    authUserId
  );
  const externalVisible = external.status !== "idle";
  const externalCards = useNetworkCardController({
    sessionKey: external.sessionKey,
    kind: "customer",
    baseId: params.id,
    filter: externalFilter,
    status: external.status,
    fresh: external.fresh,
    items: external.items,
    onVerify: external.verify,
    onOpen: external.markSeen,
    onExclude: (publicId) => setUndoPair(external.excludeItem(publicId)),
  });

  // 저장한 수동 범위 밖(기본 범위에서만 보이는) 외부 알림 대상을 별도로 확인할 수 있게 안내한다
  const externalVisibleIds = useMemo(
    () => new Set([...external.fresh, ...external.items].map((i) => i.publicId)),
    [external.fresh, external.items]
  );
  const hiddenExternalAlerts = externalUnseen.filter((id) => !externalVisibleIds.has(id)).length;
  // 알림 링크의 대상(공개 ID) 위치 확인 — 보이면 스크롤, 더 이상 조회되지 않으면 안내하고 확인 처리한다
  const extTarget = parseExternalTarget(searchParams.get("extTarget"), "customer");
  const [extTargetGone, setExtTargetGone] = useState(false);
  const extTargetHandled = useRef<string | null>(null);
  useEffect(() => {
    setExtTargetGone(false);
    extTargetHandled.current = null;
  }, [params.id, extTarget]);
  useEffect(() => {
    if (!extTarget || external.status !== "ready" || extTargetHandled.current === extTarget) return;
    extTargetHandled.current = extTarget;
    if (externalVisibleIds.has(extTarget)) {
      window.requestAnimationFrame(() =>
        document.getElementById(`ext-match-${extTarget}`)?.scrollIntoView({ block: "center", behavior: "smooth" })
      );
    } else {
      setExtTargetGone(true);
      markExternalPairSeenNow(authUserId, "customer", params.id, extTarget);
    }
  }, [extTarget, external.status, externalVisibleIds, params.id, authUserId]);
  const externalNotice =
    extTargetGone ? (
      <p role="status" className="px-1 text-xs font-semibold text-amber-700">
        알림을 받은 협업 매칭이 더 이상 조회되지 않아요.
      </p>
    ) : external.status !== "ready" ? null : viewDefaultRange && filterActive ? (
      <button
        type="button"
        onClick={() => setViewDefaultRange(false)}
        className="px-1 text-left text-xs font-semibold text-[#3182F6]"
      >
        기본 범위 결과를 보는 중 · 저장한 금액 범위로 돌아가기
      </button>
    ) : filterActive && hiddenExternalAlerts > 0 ? (
      <button
        type="button"
        onClick={() => setViewDefaultRange(true)}
        className="px-1 text-left text-xs font-semibold text-[#3182F6]"
      >
        저장한 금액 범위 밖의 새 협업 매칭 {hiddenExternalAlerts}건 · 기본 범위로 보기
      </button>
    ) : null;

  // 알림 진입은 저장한 수동 필터와 분리 — 자동(기본) 결과 기준으로 대상을 찾는다.
  const defaultMatches = useMemo(
    () =>
      !customer
        ? matches
        : !filterActive
          ? matches
          : groupedMatchesForCustomer(customer, propertiesForMatch, myId, null, excluded),
    [customer, matches, filterActive, propertiesForMatch, myId, excluded]
  );
  const wantScroll = searchParams.get("scrollMatch") === "1";
  const displayedIds = useMemo(
    () => new Set([...matches.own, ...matches.partner].map((x) => x.id)),
    [matches]
  );
  // 새 알림 링크의 대상 ID(match) — 현재 자동 결과에서 확인한다. 옛 링크(scrollMatch만)는 ID가 없다.
  const matchParam = searchParams.get("match");
  const alertTargetId = useMemo(() => {
    if (!customer || editing) return null;
    if (matchParam && defaultMatches.eligibleIds.includes(matchParam)) return matchParam;
    const picked = pickEarlierUnseenMatchPropertyId(
      customer.id,
      defaultMatches.ownAll.map((x) => x.id),
      defaultMatches.partnerAll.map((x) => x.id),
      getTeamAlertsSnapshot().alertSince
    );
    if (picked) return picked;
    if (wantScroll && displayedIds.size === 0) {
      return defaultMatches.ownAll[0]?.id ?? defaultMatches.partnerAll[0]?.id ?? null;
    }
    return null;
  }, [customer, editing, defaultMatches, wantScroll, displayedIds, matchParam]);

  // 접근 철회·삭제·계약완료로 대상을 더 이상 조회할 수 없을 때의 안내(일시 오류와 구별: 풀이 준비된 뒤에만 판단)
  const targetJudgement = judgeAlertTarget({
    poolReady,
    targetId: matchParam,
    wantScroll,
    eligibleIds: defaultMatches.eligibleIds,
  });
  const availableIds = useMemo(
    () => availableIdSet(matchPool.properties),
    [matchPool.properties]
  );
  const verifyPool = matchPool.verify;
  const verifyCard = useCallback(
    (id: string) => verifyPool("properties", id),
    [verifyPool]
  );
  // 카드를 열어 알림이 해제돼도 이미 연 대상이 사라지지 않게 처음 잡은 대상을 유지
  const [pinnedAlert, setPinnedAlert] = useState<{ forId: string; id: string } | null>(null);
  useEffect(() => {
    if (alertTargetId && pinnedAlert?.forId !== params.id) {
      setPinnedAlert({ forId: params.id, id: alertTargetId });
    }
  }, [alertTargetId, pinnedAlert, params.id]);
  const alertExtra = useMemo(
    () =>
      pickAlertEntryItem(
        { own: defaultMatches.ownAll, partner: defaultMatches.partnerAll },
        displayedIds,
        pinnedAlert?.forId === params.id ? pinnedAlert.id : null
      ),
    [defaultMatches, displayedIds, pinnedAlert, params.id]
  );
  const scrolledFor = useRef<string | null>(null);
  useEffect(() => {
    if (!customer || editing) return;
    const scrollId =
      alertTargetId ??
      (wantScroll ? matches.own[0]?.id ?? matches.partner[0]?.id ?? null : null);
    if (!scrollId || scrolledFor.current === scrollId) return;
    const t = window.setTimeout(() => {
      const el = document.getElementById(`match-property-${scrollId}`);
      if (!el) return;
      scrolledFor.current = scrollId;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 150);
    return () => window.clearTimeout(t);
  }, [customer, editing, alertTargetId, wantScroll, matches.own, matches.partner, alertExtra]);

  // 편집 도중 소유자 확인이 풀리거나 남의 공유 건이 되면 편집·복구 상태를 모두 정리한다
  const ownerConfirmed =
    Boolean(authUserId) &&
    Boolean(customer) &&
    !isForeignTeamItem(customer?.createdBy, authUserId);
  useEffect(() => {
    if (ownerConfirmed) return;
    setEditing(false);
    setRestoreMode(false);
    setRestoreDraft(null);
    // 남의 공유 건으로 확인되면 복구 쿼리도 제거한다 (id 미확인 상태에서는 보류)
    if (
      customer &&
      authUserId &&
      searchParams.get("restore") === "1"
    ) {
      router.replace(`/customers/${customer.id}`);
    }
  }, [ownerConfirmed, customer, authUserId, searchParams, router]);

  if (!customer) {
    const backHref = safeChatReturn(searchParams.get("chatReturn")) ?? "/customers";
    if (detailFailed) return <DetailLoading title="고객 정보" backHref={backHref} onRetry={() => { setDetailFailed(false); setRetryTick(n => n+1); }}/>;
    const cached = peekOwnCustomerDetail(params.id, authUserId);
    if (cached) return <main className="space-y-2">
      <PageHeader title="고객 정보" titlePlacement="inline" titleAlign="left" variant="customerDetail" backHref={backHref}/>
      <div inert><CustomerBrief customer={cached} variant="detail"/></div>
      <AppLoading compact/>
    </main>;
    return <DetailLoading title="고객 정보" backHref={backHref}/>;
  }

  const isForeign = isForeignTeamItem(customer.createdBy, myId);
  /** 확인된 로그인 id 기준으로 내 고객일 때만 수정 가능 (id 미확인 시 차단) */
  const canEdit =
    Boolean(authUserId) && !isForeignTeamItem(customer.createdBy, authUserId);

  const finishSave = (list: Customer[], next: Customer) => {
    // 실제 반영된 행(서버가 정한 공유·완료 상태)을 화면에 쓴다
    setCustomer(list.find((c) => c.id === next.id) ?? next);
    setRestoreMode(false);
    setRestoreDraft(null);
    setEditing(false);
    setSavedOpen(true);
    if (searchParams.get("restore") === "1") {
      router.replace(`/customers/${customer.id}`);
    }
  };

  const confirmRestoreShare = async (choice: ShareChoice) => {
    if (!restoreDraft || !canEdit) return;
    setRestoreSaving(true);
    try {
      const list = await upsertCustomer(restoreDraft, {
        restoreContract: true,
        restoreShare: choice,
      });
      finishSave(list, restoreDraft);
    } catch (err) {
      // 실패 시 모달·초안·기존 완료 상태 유지
      alert(err instanceof Error ? err.message : "저장에 실패했습니다.");
    } finally {
      setRestoreSaving(false);
    }
  };

  const handleDelete = () => {
    // 공유 중인 본인 항목은 공유를 모두 끈 뒤에만 삭제할 수 있다
    const blocked = deleteBlockReason({
      ownerId: customer.createdBy,
      myUserId: myId,
      item: customer,
    });
    if (blocked) {
      alert(blocked);
      return;
    }
    // 타인 팀공유 항목은 영구 삭제가 아니라 내 목록 숨김(기존 안내 유지)
    if (isForeign) {
      if (!confirmForeignTeamDelete("고객")) return;
      runDelete();
      return;
    }
    void getSchedulesByCustomer(customer.id).then((related) => {
      setLinkedScheduleIds(
        related
          .filter((s) => !s.createdBy || s.createdBy === myId)
          .map((s) => s.id)
      );
      setDeleteConfirmOpen(true);
    });
  };

  const runDelete = () => {
    setDeleting(true);
    void deleteCustomer(customer.id, isForeign ? undefined : linkedScheduleIds)
      .then(() => router.replace("/customers"))
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : "삭제에 실패했습니다.";
        alert(msg);
        setDeleting(false);
        if (msg === LINKED_SCHEDULES_CHANGED) {
          // 대상이 바뀌었으므로 새 개수로 다시 확인받는다
          void getSchedulesByCustomer(customer.id).then((related) =>
            setLinkedScheduleIds(
              related
                .filter((s) => !s.createdBy || s.createdBy === myId)
                .map((s) => s.id)
            )
          );
          return;
        }
        setDeleteConfirmOpen(false);
      });
  };

  const handleExclude = (p: { id: string }) => {
    markSeen(p.id);
    exclude(customer.id, p.id);
    setUndoPair({ customerId: customer.id, propertyId: p.id });
  };

  const startEditing = () => {
    if (!canEdit) return;
    setRestoreMode(false);
    setEditing(true);
  };

  const stopEditing = () => {
    setRestoreMode(false);
    setEditing(false);
    if (searchParams.get("restore") === "1") {
      router.replace(`/customers/${customer.id}`);
    }
  };

  const toggleTeamShare = async () => {
    if (!customer || shareBusy || isForeign || !hasTeammates) return;
    const prevShared = Boolean(customer.workspaceShared);
    const next = {
      ...customer,
      workspaceShared: !prevShared,
      updatedAt: new Date().toISOString(),
    };
    setCustomer(next);
    setShareBusy(true);
    try {
      await upsertCustomer(next);
    } catch (err: unknown) {
      setCustomer({ ...customer, workspaceShared: prevShared });
      alert(err instanceof Error ? err.message : "팀 공유 변경에 실패했습니다.");
    } finally {
      setShareBusy(false);
    }
  };

  /** 협업업체 공유만 변경 — 팀 공유는 건드리지 않는다. 실패하면 최신 저장 상태로 되돌린다 */
  const toggleNetworkShare = async () => {
    if (!customer || shareBusy) return;
    setShareBusy(true);
    try {
      const saved = await setCustomerNetworkShared(
        customer.id,
        customer.networkShared !== true
      );
      setCustomer(saved);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "협업 공유 변경에 실패했습니다.");
      const latest = await getCustomerById(customer.id);
      if (latest) setCustomer(latest);
    } finally {
      setShareBusy(false);
    }
  };

  const shareRights = listShareRights({
    ownerId: customer.createdBy,
    myUserId: myId,
    item: customer,
  });

  // 팀원 2명 이상일 때만 표시 (이미 공유중이어도 팀 없으면 숨김)
  const showTeamShare =
    !editing &&
    hasTeammates &&
    customer.contractCompleted !== true;

  // 화면에 실제로 보이는 매칭 수(내부 + 외부, 중복 ID 제외). 조회가 끝나기 전에는 임의 수를 보이지 않는다.
  const shownMatchIds = new Set<string>([
    ...split.fresh.map((x) => `p:${x.id}`),
    ...split.own.map((x) => `p:${x.id}`),
    ...(alertExtra ? [`p:${alertExtra.item.id}`] : []),
    ...(externalVisible && external.status === "ready"
      ? [...external.fresh, ...external.items].map((x) => `e:${x.publicId}`)
      : []),
  ]);
  const matchCountKnown = poolReady && (!externalVisible || external.status === "ready");
  const showShareLabels = showTeamShare || shareRights.canToggleShare;
  const topLabels =
    matchCountKnown || showShareLabels ? (
      <>
        {matchCountKnown ? (
          <span
            data-testid="customer-detail-match-count"
            className="inline-flex h-[22px] shrink-0 items-center rounded-md border border-gray-300 bg-white px-2 text-[11px] font-bold leading-none text-gray-500"
          >
            {`매칭 ${shownMatchIds.size}`}
          </span>
        ) : null}
        {showShareLabels ? (
          <span className="ml-auto">
            <ListShareChips
              networkShared={customer.networkShared === true}
              teamShared={customer.workspaceShared === true}
              done={customer.contractCompleted === true}
              disabled={shareBusy}
              foreign={isForeign}
              showTeam={showTeamShare}
              canToggle={shareRights.canToggleShare}
              onToggleNetwork={() => void toggleNetworkShare()}
              onToggleTeam={() => void toggleTeamShare()}
              variant="label"
              teamNew={teamNew}
              foreignHintText="팀원으로부터 공유받은 고객입니다. 공유 해제는 등록한 팀원만 할 수 있습니다."
            />
          </span>
        ) : null}
      </>
    ) : null;

  return (
    <main
      className={
        editing
          ? undefined
          : "-mx-4 min-h-screen bg-gradient-to-b from-[#E0F2FE] to-[#F8FAFC] px-4 pb-2"
      }
    >
      <PageHeader
        title={editing ? "고객 정보 수정" : "고객 정보"}
        titlePlacement="inline"
        titleAlign="left"
        variant="customerDetail"
        backHref={safeChatReturn(searchParams.get("chatReturn")) ?? "/customers"}
        right={
          <>
            {canEdit || editing ? (
              <DetailHeaderButton
                variant="customerDetail"
                tone={editing ? "cancel" : "edit"}
                onClick={() => {
                  if (editing) stopEditing();
                  else startEditing();
                }}
              >
                {editing ? "취소" : "수정"}
              </DetailHeaderButton>
            ) : null}
            {!editing ? (
              <DetailHeaderButton
                variant="customerDetail"
                tone={isForeign ? "cancel" : "delete"}
                aria-label={isForeign ? "내 목록에서 숨기기" : undefined}
                disabled={deleting}
                onClick={handleDelete}
              >
                {isForeign
                  ? deleting ? "숨기는 중…" : "숨기기"
                  : deleting ? "삭제 중…" : "삭제"}
              </DetailHeaderButton>
            ) : null}
          </>
        }
      />

      {editing && canEdit ? (
        <CustomerForm
          initial={customer}
          restoreMode={restoreMode}
          submitLabel="변경사항 저장"
          onSubmit={(next) => {
            if (!canEdit) return;
            // 복구는 공유 범위를 다시 고른 뒤 저장 — 일반 수정은 바로 저장
            if (restoreMode) {
              setRestoreDraft(next);
              return;
            }
            void upsertCustomer(next)
              .then((list) => finishSave(list, next))
              .catch((err: unknown) => {
                alert(
                  err instanceof Error ? err.message : "저장에 실패했습니다."
                );
              });
          }}
        />
      ) : (
        <>
          <div className="space-y-3 pb-4">
            <CustomerBrief
              customer={customer}
              showPhoneHint
              variant="detail"
              topLabels={editing ? null : topLabels}
            />

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 px-1">
                <p className="text-sm font-bold text-gray-800">
                  조건에 맞는 매물
                </p>
                <MatchAmountFilterButtons
                  active={filterActive}
                  onOpen={() => setFilterOpen(true)}
                  onShowDefault={() => applyFilterAndEndDefault(null)}
                />
              </div>
              {!poolReady && matchPool.lastFailed ? (
                <p role="status" className="text-xs text-slate-500">최신 매칭을 확인하지 못했습니다.</p>
              ) : !poolReady && matches.own.length === 0 ? <AppLoading compact/> : null}
              {targetJudgement === "unavailable" && !editing ? (
                <p role="status" className="px-1 text-sm font-semibold text-amber-700">
                  이 매물은 더 이상 조회할 수 없습니다.
                </p>
              ) : null}
              {alertExtra ? (
                <MatchingPropertiesSection
                  title="알림 매칭"
                  items={[alertExtra.item]}
                  partnerIds={new Set(alertExtra.partner ? [alertExtra.item.id] : [])}
                  customerId={customer.id}
                  emptyText=""
                  variant="customer-detail"
                  onOpenMatch={markSeen}
                  availableIds={availableIds}
                  onVerify={verifyCard}
                  onExclude={handleExclude}
                />
              ) : null}
              {split.fresh.length > 0 ? (
                <MatchingPropertiesSection
                  title="신규 매칭"
                  items={split.fresh}
                  partnerIds={split.partnerIds}
                  customerId={customer.id}
                  emptyText=""
                  variant="customer-detail"
                  onOpenMatch={markSeen}
                  availableIds={availableIds}
                  onVerify={verifyCard}
                  onExclude={handleExclude}
                />
              ) : null}
              {externalVisible && external.fresh.length > 0 ? (
                <NetworkMatchList
                  kind="customer"
                  title="신규 매칭 · 현장동선내 공유 매물"
                  items={external.fresh}
                  status={external.status}
                  emptyText=""
                  freshGroup
                  baseId={customer.id}
                  onChat={externalCards.startInquiry}
                  onOpenCard={externalCards.openCard}
                  onRequestExclude={externalCards.requestExclude}
                />
              ) : null}
              <MatchingPropertiesSection
                title="내 매물"
                listHint="(내 매물리스트)"
                items={split.own}
                customerId={customer.id}
                emptyText={poolReady ? "조건에 맞는 내 매물이 없습니다." : ""}
                variant="customer-detail"
                onOpenMatch={markSeen}
                availableIds={availableIds}
                onVerify={verifyCard}
                onExclude={handleExclude}
              />
              {externalVisible ? (
                <NetworkMatchList
                  kind="customer"
                  extraNotice={externalNotice}
                  title="현장동선내 공유 매물"
                  items={external.items}
                  status={external.status}
                  emptyText="조건에 맞는 현장동선내 공유 매물이 없습니다."
                  notice={externalCards.notice}
                  baseId={customer.id}
                  onChat={externalCards.startInquiry}
                  onOpenCard={externalCards.openCard}
                  onRequestExclude={externalCards.requestExclude}
                />
              ) : null}
            </div>
          </div>

          <StickyActionBar>
            <Link href={`/schedules/new?customerId=${customer.id}`}>
              <Button fullWidth size="lg">
                이 고객으로 방문 일정 만들기
              </Button>
            </Link>
          </StickyActionBar>
        </>
      )}

      {externalCards.modals}

      <MatchExcludeUndoToast
        open={undoPair !== null}
        onDismiss={() => setUndoPair(null)}
        onUndo={() => {
          if (undoPair) undo(undoPair.customerId, undoPair.propertyId);
          setUndoPair(null);
        }}
      />

      <MatchAmountFilterModal
        open={filterOpen && !editing}
        detail="customer"
        dealType={customer.dealType}
        basis={customerFilterBasis(customer)}
        saved={filterActive ? savedFilter : null}
        onApply={applyFilterAndEndDefault}
        onClose={() => setFilterOpen(false)}
      />

      <NetworkShareConfirmModal
        open={restoreDraft !== null}
        hasTeam={hasTeam}
        teamStatus={teamStatus}
        onRetryTeam={() => { setTeamStatus("pending"); setTeamRetry(n => n+1); }}
        saving={restoreSaving}
        description="복구 후 공유할 범위를 다시 선택해 주세요."
        confirmLabel="복구하기"
        savingLabel="복구 중..."
        onClose={() => setRestoreDraft(null)}
        onConfirm={(choice) => void confirmRestoreShare(choice)}
      />
      <SaveCompleteModal
        open={savedOpen}
        onClose={() => setSavedOpen(false)}
      />
      <PermanentDeleteConfirmModal
        open={deleteConfirmOpen}
        kind="고객"
        linkedScheduleCount={linkedScheduleIds.length}
        busy={deleting}
        onCancel={() => setDeleteConfirmOpen(false)}
        onConfirm={runDelete}
      />
    </main>
  );
}
