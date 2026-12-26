"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { safeChatReturn } from "@/lib/inquiryOwnCard";
import { REG_PAGE_CLASS, RegLook } from "@/components/RegLook";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { StickyActionBar } from "@/components/StickyActionBar";
import { PropertyBrief } from "@/components/PropertyBrief";
import { DetailMatchPanel } from "@/components/DetailPageSheet";
import { PropertyEditor } from "@/components/PropertyEditor";
import { SharePropertyModal } from "@/components/SharePropertyModal";
import { DetailHeaderButton } from "@/components/DetailHeaderButton";
import { ListShareChips } from "@/components/ListShareChips";
import { deleteBlockReason, listShareRights } from "@/lib/networkShare";
import {
  MatchExcludeUndoToast,
  MatchingCustomersSection,
} from "@/components/MatchListPanel";
import {
  MatchAmountFilterModal,
} from "@/components/MatchAmountFilterModal";
import { getCurrentUser, peekCurrentUser } from "@/lib/auth";
import { DuplicatePropertyModal } from "@/components/DuplicatePropertyModal";
import { SaveCompleteModal } from "@/components/SaveCompleteModal";
import { PermanentDeleteConfirmModal } from "@/components/PermanentDeleteConfirmModal";
import {
  NetworkShareConfirmModal,
  type ShareChoice,
} from "@/components/NetworkShareConfirmModal";
import { SCHEDULE_DETAIL_FROM } from "@/lib/scheduleDraftReturn";
import { AppLoading, DetailLoading } from "@/components/AppLoading";
import { withDetailDeadline } from "@/lib/detailLoad";
import { RequiredFieldWarnModal } from "@/components/RequiredFieldWarnModal";
import {
  getMissingRequiredFields,
  isSavedNoDepositRental,
  getFieldErrorMessage,
  type PropertyFieldKey,
} from "@/lib/propertyValidation";
import { findDuplicateProperty, structuredUnitOf } from "@/lib/duplicateEntity";
import { validateUnitAddress } from "@/lib/propertyRoomNo";
import { groupedMatchesForProperty } from "@/lib/matchDisplay";
import {
  propertyFilterBasis,
} from "@/lib/matchCustomerProperty";
import { isFilterActive, matchFilterKey } from "@/lib/matchAmountFilter";
import {
  filterSignature,
  pickAlertEntryItem,
} from "@/lib/matchNewMatch";
import { useMatchAmountFilter } from "@/hooks/useMatchAmountFilter";
import { useMatchExcludes, useMatchSeen } from "@/hooks/useMatchPrefs";
import { useExternalMatches } from "@/hooks/useExternalMatches";
import { useAuthUserId } from "@/hooks/useAuthUserId";
import { useTeamShareDetailSeen } from "@/hooks/useTeamShareDetailSeen";
import { useExternalUnseenFor } from "@/hooks/useExternalMatchAlerts";
import { parseExternalTarget } from "@/lib/externalMatchAlerts";
import { NetworkMatchList, useNetworkCardController } from "@/components/NetworkMatchSection";
import type { PublicNetworkCustomer } from "@/lib/publicNetworkMatch";
import {
  deleteListedProperty,
  ENTITY_GONE_NOTICE,
  wasJustDeletedByMe,
  getListedPropertyById,
  loadPropertyDetail,
  peekOwnPropertyDetail,
  setListedPropertyNetworkShared,
  upsertListedProperty,
} from "@/lib/storage";
import {
  confirmForeignTeamDelete,
  isForeignTeamItem,
} from "@/lib/teamActionGuard";
import {
  getTeamAlertsSnapshot,
  pickEarlierUnseenMatchCustomerId,
  setInternalDetailObserved,
} from "@/lib/teamAlerts";
import { useInternalUnseenIds } from "@/hooks/useListCardAlertBadges";
import { fetchWorkspaceStatus } from "@/lib/workspace";
import { useCustomersList, usePropertiesList } from "@/hooks/useEntityList";
import { useHiddenFiltered, useMatchPoolEntities } from "@/hooks/useMatchPool";
import {
  availableIdSet,
  judgeAlertTarget,
} from "@/lib/matchPoolFreshness";
import type { ListedProperty, User } from "@/lib/types";

export default function PropertyDetailPage() {
  const params = useParams<{id:string}>();
  const userId = useAuthUserId();
  return <PropertyDetailPageContent key={(userId ?? "") + ":" + params.id}/>;
}

function PropertyDetailPageContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  // 일정 작성 화면에서 온 경우 뒤로는 목록이 아니라 그 화면으로 돌아간다.
  const scheduleBack = searchParams.get("from") === SCHEDULE_DETAIL_FROM ? () => router.back() : undefined;
  const [property, setProperty] = useState<ListedProperty | null>(null);
  const { items: customers } = useCustomersList();
  const { items: listed } = usePropertiesList();
  const [editing, setEditing] = useState(false);
  const [restoreMode, setRestoreMode] = useState(false);
  /** 복구 저장 직전의 공유 범위 선택 모달 */
  const [restoreShareOpen, setRestoreShareOpen] = useState(false);
  const [restoreSaving, setRestoreSaving] = useState(false);
  const [hasTeam, setHasTeam] = useState(false);
  const [teamStatus, setTeamStatus] = useState<"pending" | "ready" | "failed">("pending");
  const [teamRetry, setTeamRetry] = useState(0);
  const [detailFailed, setDetailFailed] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const restoreStarted = useRef(false);
  const [dupOpen, setDupOpen] = useState(false);
  const [validationActive, setValidationActive] = useState(false);
  /** 월세 `보증금 없음` 명시 여부. null이면 저장된 기록(보증금 0 + 월세액)에서 유추한다 */
  const [noDepositState, setNoDepositState] = useState<boolean | null>(null);
  const [focusField, setFocusField] = useState<PropertyFieldKey | undefined>();
  const [warnOpen, setWarnOpen] = useState(false);
  const [warnMessage, setWarnMessage] = useState("");
  const warnTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [agent, setAgent] = useState<User | null>(() => peekCurrentUser());
  const [deleting, setDeleting] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const [savedOpen, setSavedOpen] = useState(false);
  const [hasTeammates, setHasTeammates] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [undoPair, setUndoPair] = useState<{ customerId: string; propertyId: string } | null>(null);

  const authUserId = useAuthUserId();
  const [loadedForUserId, setLoadedForUserId] = useState<string | null>(null);
  const teamNew = useTeamShareDetailSeen("properties", property, params.id, authUserId, loadedForUserId);

  useEffect(() => {
    if (!authUserId) return;
    let cancelled = false;
    void withDetailDeadline(loadPropertyDetail(params.id, authUserId)).then(found => {
      if (cancelled) return;
      if (!found) {
        if (!wasJustDeletedByMe(params.id)) alert(ENTITY_GONE_NOTICE);
        router.replace("/properties");
        return;
      }
      setProperty(found);
      setLoadedForUserId(authUserId);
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
    void getCurrentUser().then(me => { if (!cancelled && me?.id === authUserId) setAgent(me); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [authUserId, teamRetry]);

  useEffect(() => {
    if (!property || restoreStarted.current) return;
    if (searchParams.get("restore") !== "1") return;
    restoreStarted.current = true;
    const myId = peekCurrentUser()?.id ?? agent?.id;
    if (isForeignTeamItem(property.createdBy, myId)) {
      router.replace(`/properties/${property.id}`);
      return;
    }
    if (!property.moveInVacant && !property.moveInNegotiable) {
      setProperty({
        ...property,
        moveInFrom: "",
        moveInTo: "",
        moveInSingle: false,
        moveInDate: "",
      });
    }
    setRestoreMode(true);
    setValidationActive(true);
    setEditing(true);
  }, [property, searchParams, router, agent?.id]);

  const myId = peekCurrentUser()?.id ?? agent?.id;
  const matchPool = useMatchPoolEntities(myId, { poll: true });
  const visibleFallbackCustomers = useHiddenFiltered(customers, "customers", myId);
  const customersForMatch = matchPool.customers ?? visibleFallbackCustomers;

  // 저장된 금액 조정(개인 조회 설정) — 없으면 기본 자동 결과
  const { filter: savedFilter, selection: savedSelection, save: saveFilter } = useMatchAmountFilter(
    "property",
    params.id
  );
  const filterActive = isFilterActive(savedFilter);
  // 제외한 쌍은 기본·금액 조정 결과 모두에서 뺀다(계정별 저장)
  const { excluded, exclude, undo } = useMatchExcludes();
  const savedMatches = useMemo(
    () =>
      property
        ? groupedMatchesForProperty(
            property,
            customersForMatch,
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
    [property, customersForMatch, myId, filterActive, savedFilter, excluded]
  );
  // 저장한 금액 범위 밖의 새 매칭을 보기 위한 임시 기본 범위 보기 — 저장 필터·미확인 기록은 바꾸지 않는다
  const extAlertEntry = searchParams.get("extAlert") === "1";
  const [viewDefaultRange, setViewDefaultRange] = useState(extAlertEntry);
  useEffect(() => {
    setViewDefaultRange(extAlertEntry);
  }, [params.id, extAlertEntry]);
  const defaultMatches = useMemo(
    () =>
      !property || !filterActive
        ? savedMatches
        : groupedMatchesForProperty(property, customersForMatch, myId, null, excluded),
    [property, savedMatches, filterActive, customersForMatch, myId, excluded]
  );
  const matches = viewDefaultRange ? defaultMatches : savedMatches;

  // 신규 매칭: 같은 조건에서 새로 들어온 항목만 상단 그룹으로(조건 저장 시 현재 결과가 기준)
  const { entry: seenEntry, reconcile, markSeen } = useMatchSeen(
    matchFilterKey("property", params.id)
  );
  const filterSig = filterSignature(filterActive ? savedFilter : null);
  const poolReady = matchPool.customers !== null;
  // 신규 판정은 제외·10개 제한 전의 전체 적격 결과 기준 — 순위 변화나 실행 취소로는 신규가 되지 않는다
  const eligibleKey = [...savedMatches.eligibleIds].sort().join(",");
  const excludedKey = [...savedMatches.excludedIds].sort().join(",");
  useEffect(() => {
    if (!property || editing || !poolReady) return;
    reconcile(
      filterSig,
      eligibleKey ? eligibleKey.split(",") : [],
      excludedKey ? excludedKey.split(",") : []
    );
  }, [property, editing, poolReady, filterSig, eligibleKey, excludedKey, reconcile]);
  // 상세가 확인한 신규 매칭을 리스트와 같은 선택기로 공유한다(조회 성공·편집 아님일 때만)
  const eligibleUnseen = new Set(seenEntry?.sig === filterSig ? seenEntry.unseen : []);
  const detailFreshKey = [...savedMatches.ownAll, ...savedMatches.partnerAll]
    .filter((item) => eligibleUnseen.has(item.id)).map((item) => item.id).sort().join(",");
  useEffect(() => {
    if (!property || editing || !poolReady) return;
    setInternalDetailObserved("properties", params.id, filterSig, detailFreshKey ? detailFreshKey.split(",") : []);
  }, [property, editing, poolReady, params.id, filterSig, detailFreshKey]);
  const internalUnseen = useInternalUnseenIds("properties", params.id, filterSig);
  const freshInternalIds = useMemo(() => new Set(internalUnseen), [internalUnseen]);
  const visiblePartners = useMemo(
    () => matches.partner.filter((item) => freshInternalIds.has(item.id)),
    [matches.partner, freshInternalIds]
  );

  // 외부 협력업체 고객 — 서버가 같은 수동 금액 범위로 판정하고, 신규·제외는 외부 공개 ID 기준
  // 알림 진입(extAlert=1)이면 저장한 수동 범위와 분리해 기본(자동) 범위로 조회한다 — 저장 필터는 바꾸지 않는다
  const externalFilter = viewDefaultRange ? null : filterActive ? savedFilter : null;
  const externalUnseen = useExternalUnseenFor("property", params.id);
  // 금액 조정을 적용(또는 초기화)하면 임시 기본 범위 보기를 끝내고 입력한 조건으로 다시 조회한다
  const applyFilterAndEndDefault = useCallback(
    (...args: Parameters<typeof saveFilter>) => {
      setViewDefaultRange(false);
      saveFilter(...args);
    },
    [saveFilter]
  );
  const external = useExternalMatches<PublicNetworkCustomer>(
    "property",
    params.id,
    externalFilter,
    // 본인 소유·진행 중인 매물 상세에서만 조회한다(팀원 소유·계약완료·편집 화면은 제외)
    Boolean(property) &&
      !editing &&
      !property?.contractCompleted &&
      !isForeignTeamItem(property?.createdBy, authUserId),
    authUserId,
    viewDefaultRange && filterActive
  );
  const externalVisible = external.status !== "idle";
  const externalCards = useNetworkCardController({
    sessionKey: external.sessionKey,
    kind: "property",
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
  const extTarget = parseExternalTarget(searchParams.get("extTarget"), "property");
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
      setExtTargetGone(true); // 보이지 않는 대상은 자동으로 읽음 처리하지 않는다
    }
  }, [extTarget, external.status, externalVisibleIds, params.id]);
  const externalNotice =
    extTargetGone ? (
      <p role="status" className="px-1 text-xs font-semibold text-amber-700">
        알림을 받은 협업 매칭이 더 이상 조회되지 않아요.
      </p>
    ) : null;
  // 저장한 금액 범위로 가려진 내 매칭·협업 새 매칭 — 확인 가능한 기본 범위 보기(읽음 기록은 바꾸지 않는다)
  const shownInternalIds = new Set([...savedMatches.own, ...savedMatches.partner].map((c) => c.id));
  const hiddenInternalAlerts = poolReady ? internalUnseen.filter((id) => !shownInternalIds.has(id)).length : 0;
  const hiddenAlerts = hiddenInternalAlerts + (external.status === "ready" ? hiddenExternalAlerts : 0);
  const rangeNotice =
    viewDefaultRange && filterActive ? (
      <button
        type="button"
        data-testid="match-range-back"
        onClick={() => setViewDefaultRange(false)}
        className="px-1 text-left text-xs font-semibold text-[#3182F6]"
      >
        기본 범위 결과를 보는 중 · 저장한 금액 범위로 돌아가기
      </button>
    ) : filterActive && hiddenAlerts > 0 ? (
      <button
        type="button"
        data-testid="match-range-hidden"
        onClick={() => setViewDefaultRange(true)}
        className="px-1 text-left text-xs font-semibold text-[#3182F6]"
      >
        저장한 금액 범위 밖의 새 매칭 {hiddenAlerts}건 · 기본 범위로 보기
      </button>
    ) : null;

  // 알림 진입은 저장한 수동 필터와 분리 — 자동(기본) 결과 기준으로 대상을 찾는다(defaultMatches).
  const wantScroll = searchParams.get("scrollMatch") === "1";
  const displayedIds = useMemo(
    () => new Set([...matches.own, ...visiblePartners].map((x) => x.id)),
    [matches.own, visiblePartners]
  );
  // 새 알림 링크의 대상 ID(match) — 현재 자동 결과에서 확인한다. 옛 링크(scrollMatch만)는 ID가 없다.
  const matchParam = searchParams.get("match");
  const alertTargetId = useMemo(() => {
    if (!property || editing) return null;
    if (matchParam && defaultMatches.eligibleIds.includes(matchParam)) return matchParam;
    const picked = pickEarlierUnseenMatchCustomerId(
      property.id,
      defaultMatches.ownAll.map((x) => x.id),
      defaultMatches.partnerAll.map((x) => x.id),
      getTeamAlertsSnapshot().alertSince
    );
    if (picked) return picked;
    if (wantScroll && displayedIds.size === 0) {
      return defaultMatches.ownAll[0]?.id ?? defaultMatches.partnerAll[0]?.id ?? null;
    }
    return null;
  }, [property, editing, defaultMatches, wantScroll, displayedIds, matchParam]);

  // 접근 철회·삭제·계약완료로 대상을 더 이상 조회할 수 없을 때의 안내(일시 오류와 구별: 풀이 준비된 뒤에만 판단)
  const targetJudgement = judgeAlertTarget({
    poolReady,
    targetId: matchParam,
    wantScroll,
    eligibleIds: defaultMatches.eligibleIds,
  });
  const availableIds = useMemo(
    () => availableIdSet(matchPool.customers),
    [matchPool.customers]
  );
  const verifyPool = matchPool.verify;
  const verifyCard = useCallback(
    (id: string) => verifyPool("customers", id),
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
    if (!property || editing) return;
    const scrollId =
      alertTargetId ??
      (wantScroll ? matches.own[0]?.id ?? matches.partner[0]?.id ?? null : null);
    if (!scrollId || scrolledFor.current === scrollId) return;
    const t = window.setTimeout(() => {
      const el = document.getElementById(`match-customer-${scrollId}`);
      if (!el) return;
      scrolledFor.current = scrollId;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 150);
    return () => window.clearTimeout(t);
  }, [property, editing, alertTargetId, wantScroll, matches.own, matches.partner, alertExtra]);

  if (!property) {
    const backHref = safeChatReturn(searchParams.get("chatReturn")) ?? "/properties";
    if (detailFailed) return <DetailLoading title="매물 정보" backHref={backHref} onBack={scheduleBack} onRetry={() => { setDetailFailed(false); setRetryTick(n => n+1); }}/>;
    const cached = peekOwnPropertyDetail(params.id, authUserId);
    if (cached) return <main className="-mx-4 -mt-[max(0.5rem,env(safe-area-inset-top))] min-h-screen bg-[#EFF3F7] px-3 pb-2 shadow-[0_200px_0_#EFF3F7]">
      <PageHeader title="매물 정보" titlePlacement="inline" titleAlign="left" variant="detailPage" backHref={scheduleBack ? undefined : backHref} onBack={scheduleBack}/>
      <div inert><PropertyBrief property={cached} index={0} showTitle={false} showArriveTime={false} variant="page"/></div>
      <AppLoading compact/>
    </main>;
    return <DetailLoading title="매물 정보" backHref={backHref} onBack={scheduleBack}/>;
  }

  const isForeign = isForeignTeamItem(property.createdBy, myId);

  const handleExclude = (c: { id: string }) => {
    markSeen(c.id);
    exclude(c.id, property.id);
    setUndoPair({ customerId: c.id, propertyId: property.id });
  };

  const saveProperty = async (choice?: ShareChoice) => {
    const next: ListedProperty = {
      ...property,
      // 토지·건물로 바뀌면 불필요한 구조 주소를 저장하지 않는다
      unitAddress: structuredUnitOf(property),
      address: property.address.trim(),
      contractCompleted: restoreMode ? false : property.contractCompleted,
      updatedAt: new Date().toISOString(),
    };
    // 복구/수정은 소유자의 명시 동작 — 완료 해제와 두 공유 OFF 를 서버가 한 번에 처리한다
    const list = await upsertListedProperty(
      next,
      restoreMode
        ? { restoreContract: true, restoreShare: choice }
        : undefined
    );
    // 실제 반영된 행(서버가 정한 공유·완료 상태)을 화면에 쓴다
    setProperty(list.find((p) => p.id === next.id) ?? next);
    setRestoreMode(false);
    setRestoreShareOpen(false);
    setEditing(false);
    setSavedOpen(true);
    if (searchParams.get("restore") === "1") {
      router.replace(`/properties/${property.id}`);
    }
  };

  /** 검증·중복 확인을 마친 뒤: 복구면 공유 범위를 다시 고르고, 일반 수정은 바로 저장 */
  const proceedSave = async () => {
    if (restoreMode) {
      setRestoreShareOpen(true);
      return;
    }
    await saveProperty();
  };

  const confirmRestoreShare = async (choice: ShareChoice) => {
    setRestoreSaving(true);
    try {
      await saveProperty(choice);
    } catch (err) {
      // 실패 시 모달·초안·기존 완료 상태 유지
      alert(err instanceof Error ? err.message : "저장에 실패했습니다.");
    } finally {
      setRestoreSaving(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const missing = getMissingRequiredFields(property, {
      requireSize: true,
      noDepositConfirmed:
        noDepositState ?? (property ? isSavedNoDepositRental(property) : false),
    });
    if (missing.length > 0) {
      const field = missing[0];
      setValidationActive(true);
      setFocusField(field);
      setWarnMessage(getFieldErrorMessage(field, property));
      if (warnTimer.current) clearTimeout(warnTimer.current);
      warnTimer.current = setTimeout(() => setWarnOpen(true), 350);
      return;
    }
    const unitError = validateUnitAddress(structuredUnitOf(property));
    if (unitError) {
      setValidationActive(true);
      setWarnMessage(unitError);
      if (warnTimer.current) clearTimeout(warnTimer.current);
      warnTimer.current = setTimeout(() => setWarnOpen(true), 350);
      return;
    }
    setValidationActive(false);
    setWarnOpen(false);
    if (
      findDuplicateProperty(
        { ...property, unitAddress: structuredUnitOf(property) },
        listed,
        property.id
      )
    ) {
      setDupOpen(true);
      return;
    }
    await proceedSave();
  };

  const handleDelete = () => {
    // 공유 중인 본인 항목은 공유를 모두 끈 뒤에만 삭제할 수 있다
    const blocked = deleteBlockReason({
      ownerId: property.createdBy,
      myUserId: myId,
      item: property,
    });
    if (blocked) {
      alert(blocked);
      return;
    }
    // 타인 팀공유 항목은 영구 삭제가 아니라 내 목록 숨김(기존 안내 유지)
    if (isForeign) {
      if (!confirmForeignTeamDelete("매물")) return;
      runDelete();
      return;
    }
    setDeleteConfirmOpen(true);
  };

  const runDelete = () => {
    setDeleting(true);
    void deleteListedProperty(property.id)
      .then(() => router.replace("/properties"))
      .catch((err: unknown) => {
        alert(err instanceof Error ? err.message : "삭제에 실패했습니다.");
        setDeleting(false);
        setDeleteConfirmOpen(false);
      });
  };

  const startEditing = () => {
    if (isForeign) return;
    setRestoreMode(false);
    setEditing(true);
  };

  const cancelEditing = () => {
    restoreStarted.current = true;
    setRestoreMode(false);
    void getListedPropertyById(params.id).then((found) => {
      if (found) setProperty(found);
    });
    setEditing(false);
    setValidationActive(false);
    if (searchParams.get("restore") === "1") {
      router.replace(`/properties/${params.id}`);
    }
  };

  const toggleTeamShare = async () => {
    if (!property || shareBusy || isForeign || !hasTeammates) return;
    const prevShared = Boolean(property.workspaceShared);
    const next = {
      ...property,
      workspaceShared: !prevShared,
      updatedAt: new Date().toISOString(),
    };
    setProperty(next);
    setShareBusy(true);
    try {
      await upsertListedProperty(next);
    } catch (err: unknown) {
      setProperty({ ...property, workspaceShared: prevShared });
      alert(err instanceof Error ? err.message : "팀 공유 변경에 실패했습니다.");
    } finally {
      setShareBusy(false);
    }
  };

  /** 협업업체 공유만 변경 — 팀 공유는 건드리지 않는다. 실패하면 최신 저장 상태로 되돌린다 */
  const toggleNetworkShare = async () => {
    if (!property || shareBusy) return;
    setShareBusy(true);
    try {
      const saved = await setListedPropertyNetworkShared(
        property.id,
        property.networkShared !== true
      );
      setProperty(saved);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "협업 공유 변경에 실패했습니다.");
      const latest = await getListedPropertyById(property.id);
      if (latest) setProperty(latest);
    } finally {
      setShareBusy(false);
    }
  };

  const shareRights = listShareRights({
    ownerId: property.createdBy,
    myUserId: myId,
    item: property,
  });

  const showTeamShare =
    !editing &&
    hasTeammates &&
    property.contractCompleted !== true;
  const showShareLabels = showTeamShare || shareRights.canToggleShare;
  const shownMatchIds = new Set([
    ...[...matches.own, ...visiblePartners].map((item) => `c:${item.id}`),
    ...(alertExtra ? [`c:${alertExtra.item.id}`] : []),
    ...(externalVisible && external.status === "ready"
      ? [...external.fresh, ...external.items].map((item) => `e:${item.publicId}`)
      : []),
  ]);
  const matchCountKnown = poolReady && (!externalVisible || external.status === "ready");

  return (
    <main
      data-app-editing={editing ? "true" : undefined}
      className={editing ? REG_PAGE_CLASS : "-mx-4 -mt-[max(0.5rem,env(safe-area-inset-top))] min-h-screen bg-[#EFF3F7] px-3 pb-2 shadow-[0_200px_0_#EFF3F7]"}
    >
      <PageHeader
        title={editing ? "매물 정보 수정" : "매물 정보"}
        titlePlacement="inline"
        titleAlign="left"
        variant={editing ? "navy" : "detailPage"}
        backHref={editing || scheduleBack ? undefined : safeChatReturn(searchParams.get("chatReturn")) ?? "/properties"}
        onBack={
          editing
            ? () => {
                cancelEditing();
              }
            : scheduleBack
        }
        right={
          <>
            {!editing ? (
              <DetailHeaderButton
                variant="detailPage"
                tone="share"
                data-testid="property-detail-share"
                onClick={() => setShareOpen(true)}
              >
                내용 복사
              </DetailHeaderButton>
            ) : null}
            {!isForeign || editing ? (
              <DetailHeaderButton
                variant={editing ? "navy" : "detailPage"}
                tone={editing ? "cancel" : "edit"}
                onClick={() => {
                  if (editing) {
                    cancelEditing();
                  } else {
                    startEditing();
                  }
                }}
              >
                {editing ? "취소" : "수정"}
              </DetailHeaderButton>
            ) : null}
            {!editing ? (
              <DetailHeaderButton
                variant="detailPage"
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

      {editing ? (
        <RegLook>
          <form
            id="property-edit-form"
            noValidate
            onSubmit={handleSave}
            className="pb-2"
          >
            <PropertyEditor
              index={0}
              showTitle={false}
              showArriveTime={false}
              enableIntake
              property={property}
              // 구조 데이터를 가진 신규 매물만 새 주소 입력 — 기존 매물은 자유 입력 유지
              structuredAddress={Boolean(structuredUnitOf(property))}
              noDeposit={
                noDepositState ?? isSavedNoDepositRental(property)
              }
              onNoDepositChange={setNoDepositState}
              registrationSurface
              requireSize
              validationActive={validationActive}
              focusField={focusField}
              onChange={(next) =>
                setProperty({
                  ...property,
                  ...next,
                  createdAt: property.createdAt,
                  updatedAt: property.updatedAt,
                })
              }
            />
          </form>
          <StickyActionBar aiFloor>
            <Button type="submit" form="property-edit-form" fullWidth size="lg">
              변경사항 저장
            </Button>
          </StickyActionBar>
        </RegLook>
      ) : (
        <div className="space-y-3 pb-4">
          <PropertyBrief
            index={0}
            property={property}
            showTitle={false}
            showArriveTime={false}
            variant="page"
            topLabels={
              showShareLabels ? (
                <ListShareChips
                  networkShared={property.networkShared === true}
                  teamShared={property.workspaceShared === true}
                  done={property.contractCompleted === true}
                  disabled={shareBusy}
                  foreign={isForeign}
                  showTeam={showTeamShare}
                  canToggle={shareRights.canToggleShare}
                  onToggleNetwork={() => void toggleNetworkShare()}
                  onToggleTeam={() => void toggleTeamShare()}
                  variant="switch"
                  teamNew={teamNew}
                  foreignHintText="팀원으로부터 공유받은 매물입니다. 공유 해제는 등록한 팀원만 할 수 있습니다."
                />
              ) : undefined
            }
          />

          <div>
            <DetailMatchPanel
              title="조건에 맞는 고객"
              count={matchCountKnown ? shownMatchIds.size : null}
              countTestId="property-detail-match-count"
              active={filterActive}
              onOpen={() => setFilterOpen(true)}
              onShowDefault={() => applyFilterAndEndDefault(null)}
            >
            {!poolReady && matchPool.lastFailed ? (
              <p role="status" className="text-xs text-slate-500">최신 매칭을 확인하지 못했습니다.</p>
            ) : !poolReady && matches.own.length === 0 ? <AppLoading compact/> : null}
            {targetJudgement === "unavailable" && !editing ? (
              <p role="status" className="px-1 text-sm font-semibold text-amber-700">
                이 고객은 더 이상 조회할 수 없습니다.
              </p>
            ) : null}
            {rangeNotice}
            {alertExtra ? (
              <MatchingCustomersSection
                variant="property-detail"
                title="알림 매칭"
                items={[alertExtra.item]}
                partnerIds={new Set(alertExtra.partner ? [alertExtra.item.id] : [])}
                freshIds={freshInternalIds}
                propertyId={property.id}
                emptyText=""
                onOpenMatch={markSeen}
                onContactMatch={markSeen}
                availableIds={availableIds}
                onVerify={verifyCard}
                onExclude={handleExclude}
              />
            ) : null}
            <MatchingCustomersSection
              variant="property-detail"
              title="내 고객"
              listHint="(내 고객리스트)"
              items={[...matches.own, ...visiblePartners]}
              partnerIds={new Set(visiblePartners.map((item) => item.id))}
              freshIds={freshInternalIds}
              propertyId={property.id}
              emptyText={poolReady ? "조건에 맞는 내 고객이 없습니다." : ""}
              onOpenMatch={markSeen}
              onContactMatch={markSeen}
              availableIds={availableIds}
              onVerify={verifyCard}
              onExclude={handleExclude}
            />
            {externalVisible ? (
              <NetworkMatchList
                kind="property"
                extraNotice={externalNotice}
                title="현장동선내 공유 고객"
                items={[...external.fresh, ...external.items]}
                freshIds={new Set(external.fresh.map((item) => item.publicId))}
                status={external.status}
                emptyText="조건에 맞는 현장동선내 공유 고객이 없습니다."
                notice={externalCards.notice}
                baseId={property.id}
                onChat={externalCards.startInquiry}
                onCall={externalCards.confirmCall}
                onCheckPhone={externalCards.checkPhone}
                checkingPhoneId={externalCards.checkingPhoneId}
                onOpenCard={externalCards.openCard}
                onRequestExclude={externalCards.requestExclude}
              />
            ) : null}
            </DetailMatchPanel>
          </div>
        </div>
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
        detail="property"
        dealType={property.dealType ?? ""}
        basis={propertyFilterBasis(property)}
        saved={filterActive ? savedFilter : null}
        selection={savedSelection}
        onApply={applyFilterAndEndDefault}
        onClose={() => setFilterOpen(false)}
      />

      <SharePropertyModal
        open={shareOpen}
        properties={[property]}
        agent={agent}
        onClose={() => setShareOpen(false)}
      />

      <RegLook>
      <DuplicatePropertyModal
        open={dupOpen}
        confirmLabel="그래도 저장"
        onCancel={() => setDupOpen(false)}
        onConfirm={() => {
          setDupOpen(false);
          void proceedSave();
        }}
      />
      <NetworkShareConfirmModal
        open={restoreShareOpen}
        hasTeam={hasTeam}
        teamStatus={teamStatus}
        onRetryTeam={() => { setTeamStatus("pending"); setTeamRetry(n => n+1); }}
        saving={restoreSaving}
        description="복구 후 공유할 범위를 다시 선택해 주세요."
        confirmLabel="복구하기"
        savingLabel="복구 중..."
        onClose={() => setRestoreShareOpen(false)}
        onConfirm={(choice) => void confirmRestoreShare(choice)}
      />
      <RequiredFieldWarnModal
        open={warnOpen}
        message={warnMessage}
        onClose={() => setWarnOpen(false)}
      />
      <SaveCompleteModal
        open={savedOpen}
        onClose={() => setSavedOpen(false)}
      />
      </RegLook>
      <PermanentDeleteConfirmModal
        open={deleteConfirmOpen}
        kind="매물"
        busy={deleting}
        onCancel={() => setDeleteConfirmOpen(false)}
        onConfirm={runDelete}
      />
    </main>
  );
}
