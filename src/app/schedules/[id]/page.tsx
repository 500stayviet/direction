"use client";

import { isLockedSchedule } from "@/lib/scheduleReuse";
import { ScheduleReuseButtons } from "@/components/ScheduleReuseButtons";
import { useLiveVisitSchedule } from "@/hooks/useLiveVisitSchedule";
import { withDetailDeadline } from "@/lib/detailLoad";
import { AppLoading } from "@/components/AppLoading";

import { customerParkingMatters } from "@/lib/customerParking";
import { FormEvent, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { VisitMemo, VisitMemoSummary } from "@/components/VisitMemo";
import { visitMemoFields, visitNotes } from "@/lib/visitPlace";
import { ScheduleAgendaDetail } from "@/components/ScheduleAgendaDetail";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useLegacyScheduleConflict } from "@/components/LegacyScheduleConflict";
import { PageHeader } from "@/components/ui/PageHeader";
import { PermanentDeleteConfirmModal } from "@/components/PermanentDeleteConfirmModal";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { CircleCheck } from "@/components/ui/CircleCheck";
import { ScheduleDateTimePicker } from "@/components/ScheduleDateTimePicker";
import { CustomerSearchInput } from "@/components/CustomerSearchInput";
import { CustomerListCard } from "@/components/CustomerListCard";
import { CustomerBrief, CustomerTouchPhoneBlock } from "@/components/CustomerBrief";
import { CustomerPreferredLocationBlock } from "@/components/CustomerPreferredLocationBlock";
import { SchedulePropertyBadges } from "@/components/VisitAddress";
import { PropertyEditor } from "@/components/PropertyEditor";
import { PropertyBrief } from "@/components/PropertyBrief";
import { RouteSummaryCard } from "@/components/RouteSummaryCard";
import { StickyActionBar } from "@/components/StickyActionBar";
import {
  dealTypeBarClass,
  dealTypeTextClass,
} from "@/components/ListEdgeChips";
import { Modal } from "@/components/ui/Modal";
import { RequiredFieldWarnModal } from "@/components/RequiredFieldWarnModal";
import { SaveCompleteModal } from "@/components/SaveCompleteModal";
import { SharePropertyModal } from "@/components/SharePropertyModal";
import { DetailHeaderButton } from "@/components/DetailHeaderButton";
import { TeamShareButton } from "@/components/SiteShareUi";
import {
  createEmptyProperty,
  displayRoomType,
  MAX_SCHEDULE_PROPERTIES,
} from "@/lib/constants";
import { addMinutesToHHmm, applyVisitTimeToArriveTimes, cascadeArriveTimes, sortPropertiesByArriveTime, swapPropertySlots } from "@/lib/arriveTime";
import { getCurrentUser, peekCurrentUser } from "@/lib/auth";
import { buildRouteSummary, findSmarterRouteHint, savedVisitRoute } from "@/lib/distance";
import {
  deleteSchedule,
  ENTITY_GONE_NOTICE,
  wasJustDeletedByMe,
  getCustomerById,
  loadScheduleDetail,
  setScheduleWorkspaceShared,
  touchRecentCustomer,
  upsertSchedule,
} from "@/lib/storage";
import { useCustomersList } from "@/hooks/useEntityList";
import {
  confirmForeignTeamDelete,
  confirmForeignTeamEdit,
  isForeignTeamItem,
} from "@/lib/teamActionGuard";
import { fetchWorkspaceStatus } from "@/lib/workspace";
import {
  formatVisitDateTime,
  customerNeedLabel,
  getCustomerBudgetLabel,
  getCustomerLoanLabel,
  getCustomerMoveInLabel,
  getCustomerParkingLabel,
  needsJeonseInsurance,
  insuranceDepositOf,
  matchesBudgetSearch,
  matchesPhoneSearch,
} from "@/lib/format";
import {
  findPropertiesValidationIssue,
  isSavedNoDepositRental,
  type PropertyFieldKey,
} from "@/lib/propertyValidation";
import type { Customer, Property, Schedule, User } from "@/lib/types";

type CustomerMode = "search" | "guest" | "selected";

/** 저장된 무보증 월세 매물만 확정 상태로 시작한다 */
function savedNoDepositIds(list: Property[]): Record<string, boolean> {
  return Object.fromEntries(
    list.filter(isSavedNoDepositRental).map((p) => [p.id, true])
  );
}

type ScheduleFocus =
  | { target: "customer"; message: string }
  | { target: "guestName"; message: string }
  | { target: "visitDate"; message: string }
  | { target: "visitTime"; message: string }
  | {
      target: "property";
      index: number;
      focusField: PropertyFieldKey;
      message: string;
    };

/** 매물 1개 일정: 네비게이션 시작 후 이 시간이 지나면 완료 문구로 전환 */
const SINGLE_NAV_DONE_MS = 30 * 60 * 1000;

function singleNavStartedKey(scheduleId: string) {
  return `schedule_nav_started:${scheduleId}`;
}

function CustomerMeta({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-semibold leading-none text-gray-400">
        {label}
      </p>
      <p className="mt-1 truncate text-[13px] font-bold leading-snug text-gray-900">
        {value}
      </p>
    </div>
  );
}

function ScheduleDetailInner() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const fromParam = searchParams.get("from");
  const fromList = fromParam === "schedules" || fromParam === "navi";
  const router = useRouter();
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const live = useLiveVisitSchedule();
  const [detailAttempt, setDetailAttempt] = useState(0);
  const [failedAttempt, setFailedAttempt] = useState<number>();
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [editing, setEditing] = useState(false);
  const [restoreMode, setRestoreMode] = useState(false);
  const restoreStarted = useRef(false);
  const [customerMode, setCustomerMode] = useState<CustomerMode>("selected");
  const [guestName, setGuestName] = useState("");
  const [customerQuery, setCustomerQuery] = useState("");
  const { items: customers } = useCustomersList();
  const [deleting, setDeleting] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [visitDate, setVisitDate] = useState("");
  const [notes, setNotes] = useState<string>();
  const [visitTime, setVisitTime] = useState("");
  const legacyConflict=useLegacyScheduleConflict(customers,()=>setVisitTime(""));
  const [properties, setProperties] = useState<Property[]>([]);
  /**
   * 매물 ID별 월세 `보증금 없음` 명시 여부(저장하지 않는 초안 상태).
   * 불러온 기록의 무보증 월세(보증금 0 + 월세액)만 확정으로 시작하고, 새로 추가한 매물의 공란은 미입력이다.
   */
  const [noDepositById, setNoDepositById] = useState<Record<string, boolean>>({});
  const [validationFocus, setValidationFocus] = useState<ScheduleFocus | null>(
    null
  );
  const [warnOpen, setWarnOpen] = useState(false);
  const customerPickRef = useRef<HTMLDivElement | null>(null);
  const guestNameRef = useRef<HTMLDivElement | null>(null);
  const visitDateRef = useRef<HTMLDivElement | null>(null);
  const visitTimeRef = useRef<HTMLDivElement | null>(null);
  const [customerDetailOpen, setCustomerDetailOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [hasTeammates, setHasTeammates] = useState(false);
  const [workspaceShareBusy, setWorkspaceShareBusy] = useState(false);
  const [savedOpen, setSavedOpen] = useState(false);
  const [agent, setAgent] = useState<User | null>(null);
  /** -1: 시작 전, 0..n-1: 현재 포커스 매물(시간순) */
  const [navStep, setNavStep] = useState(-1);
  /** 매물 1개: 시작 시각 기준 30분 경과 여부 */
  const [singleNavDone, setSingleNavDone] = useState(false);
  const [navModalOpen, setNavModalOpen] = useState(false);
  /** 모달에 표시 중인 단계(시간순 인덱스) */
  const [navAnnounceStep, setNavAnnounceStep] = useState<number | null>(null);
  const propertyRefs = useRef<(HTMLDivElement | null)[]>([]);
  const warnTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navModalTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const singleNavDoneTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const closeNavModal = () => {
    if (navModalTimer.current) {
      clearTimeout(navModalTimer.current);
      navModalTimer.current = null;
    }
    setNavModalOpen(false);
    setNavAnnounceStep(null);
  };

  const openNavAnnounce = (step: number) => {
    if (navModalTimer.current) clearTimeout(navModalTimer.current);
    setNavAnnounceStep(step);
    setNavModalOpen(true);
    navModalTimer.current = setTimeout(() => {
      setNavModalOpen(false);
      setNavAnnounceStep(null);
      navModalTimer.current = null;
    }, 1000);
  };

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    void (async () => {
      const [found, me, ws] = await Promise.all([
        withDetailDeadline(loadScheduleDetail(params.id, controller.signal)),
        getCurrentUser(),
        fetchWorkspaceStatus(),
      ]);
      if (cancelled) return;
      if (!found) {
        if (!wasJustDeletedByMe(params.id)) alert(ENTITY_GONE_NOTICE);
        router.replace("/");
        return;
      }
      setAgent(me);
      setHasTeammates(
        Boolean(
          ws.ok && ws.workspace && (ws.workspace.memberCount ?? 0) > 1
        )
      );
      setSchedule(found);
      setVisitDate(found.visitDate ?? "");
      setVisitTime(found.visitTime ?? "");
      setProperties(found.properties);
      setNoDepositById(savedNoDepositIds(found.properties));

      // 매물 1개: 이전에 네비게이션 시작한 시각이 있으면 복원 (30분 후 완료)
      if (singleNavDoneTimer.current) {
        clearTimeout(singleNavDoneTimer.current);
        singleNavDoneTimer.current = null;
      }
      const isSingle = found.properties.length === 1;
      let startedAt: number | null = null;
      try {
        const raw = localStorage.getItem(singleNavStartedKey(found.id));
        const n = raw ? Number(raw) : NaN;
        if (Number.isFinite(n) && n > 0) startedAt = n;
      } catch {
        /* ignore */
      }
      if (isSingle && startedAt != null) {
        const elapsed = Date.now() - startedAt;
        setNavStep(0);
        if (elapsed >= SINGLE_NAV_DONE_MS) {
          setSingleNavDone(true);
        } else {
          setSingleNavDone(false);
          singleNavDoneTimer.current = setTimeout(() => {
            setSingleNavDone(true);
            singleNavDoneTimer.current = null;
          }, SINGLE_NAV_DONE_MS - elapsed);
        }
      } else {
        setNavStep(-1);
        setSingleNavDone(false);
      }

      if (found.customerId) {
        setCustomer((await getCustomerById(found.customerId)) ?? null);
      } else {
        setCustomer(null);
      }
    })().catch(() => {
      if (!cancelled) {
        controller.abort();
        setFailedAttempt(detailAttempt);
      }
    });
    return () => {
      cancelled = true;
      controller.abort();
      if (navModalTimer.current) clearTimeout(navModalTimer.current);
      if (singleNavDoneTimer.current) clearTimeout(singleNavDoneTimer.current);
    };
  }, [params.id, router, detailAttempt]);

  useEffect(() => {
    if (!schedule || restoreStarted.current) return;
    if (searchParams.get("restore") !== "1") return;
    restoreStarted.current = true;
    if (schedule.scheduleKind || isLockedSchedule(schedule)) return;
    const myId = peekCurrentUser()?.id ?? agent?.id;
    if (
      isForeignTeamItem(schedule.createdBy, myId) &&
      !confirmForeignTeamEdit("네비")
    ) {
      router.replace(
        fromList ? `/schedules/${schedule.id}?from=schedules` : `/schedules/${schedule.id}`
      );
      return;
    }
    setVisitDate("");
    setVisitTime("");
    setRestoreMode(true);
    setEditing(true);
  }, [schedule, searchParams, router, agent?.id, fromList]);

  const customerTypeLabel = customer
    ? displayRoomType(customer.roomType, customer.buildingKind)
    : "";
  const customerTypeText =
    customerTypeLabel && customerTypeLabel !== "-"
      ? customerTypeLabel
      : "유형";
  const customerMoneyLabel = customer
    ? getCustomerBudgetLabel(customer).trim()
    : "";

  const routeSummary = useMemo(
    () => (editing ? savedVisitRoute(schedule ?? undefined, properties) ?? buildRouteSummary(properties) : schedule?.routeSummary ?? []),
    [editing, properties, schedule]
  );
  const smartHint = useMemo(
    () => findSmarterRouteHint(properties, routeSummary),
    [properties, routeSummary]
  );
  const shareProperties = useMemo(() => {
    return editing || !schedule ? properties : schedule.properties;
  }, [editing, properties, schedule]);

  const filteredCustomers = useMemo(() => {
    const q = customerQuery.trim().toLowerCase();
    if (!q) return [];
    return customers
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          matchesPhoneSearch(c.phone, q) ||
          matchesBudgetSearch(c, q)
      )
      .slice(0, 8);
  }, [customers, customerQuery]);

  const applyCustomer = (next: Customer) => {
    setCustomer(next);
    setCustomerMode("selected");
    setGuestName("");
    setProperties((prev) =>
      prev.map((p) => ({
        ...p,
        dealType: next.dealType,
        roomType: next.roomType ?? p.roomType ?? "원룸",
        deposit: p.deposit || next.deposit || 0,
        monthlyRent:
          next.dealType === "매매"
            ? undefined
            : p.monthlyRent ?? next.monthlyRent,
      }))
    );
  };

  const resetCustomerPick = () => {
    setCustomer(null);
    setGuestName("");
    setCustomerMode("search");
    setCustomerQuery("");
    setCustomerDetailOpen(false);
  };

  const restoreCustomerFromSchedule = (s: Schedule) => {
    setGuestName(s.guestName ?? "");
    setCustomerQuery("");
    setCustomerDetailOpen(false);
    if (s.customerId) {
      setCustomerMode("selected");
      void getCustomerById(s.customerId).then((found) => {
        setCustomer(found ?? null);
        setCustomerMode(found ? "selected" : s.guestName ? "guest" : "search");
      });
    } else {
      setCustomer(null);
      setCustomerMode(s.guestName ? "guest" : "search");
    }
  };

  /** 방문 약속 시간 순 매물 인덱스 */
  const navOrder = useMemo(() => {
    const list = schedule?.properties ?? [];
    return list
      .map((p, i) => ({
        i,
        t: p.arriveTime?.trim() || "99:99",
      }))
      .sort((a, b) => a.t.localeCompare(b.t))
      .map((x) => x.i);
  }, [schedule?.properties]);

  useEffect(() => {
    if (!validationFocus) return;
    const el =
      validationFocus.target === "customer"
        ? customerPickRef.current
        : validationFocus.target === "guestName"
          ? guestNameRef.current
          : validationFocus.target === "visitDate"
            ? visitDateRef.current
            : validationFocus.target === "visitTime"
              ? visitTimeRef.current
              : null;
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [validationFocus]);

  const showWarn = (focus: ScheduleFocus) => {
    setValidationFocus(focus);
    if (warnTimer.current) clearTimeout(warnTimer.current);
    warnTimer.current = setTimeout(() => setWarnOpen(true), 350);
  };

  if (failedAttempt === detailAttempt) {
    return <main className="space-y-3 p-4"><p role="alert">일정을 불러오지 못했어요.</p>
      <Button onClick={() => setDetailAttempt(n => n + 1)}>다시 시도</Button></main>;
  }
  if (!schedule || schedule.id !== params.id) return <AppLoading/>;

  if (schedule.scheduleKind) return <ScheduleAgendaDetail key={schedule.id} schedule={schedule} restore={searchParams.get("restore")==="1"}/>;

  const myId = peekCurrentUser()?.id ?? agent?.id;
  const isForeign = isForeignTeamItem(schedule.createdBy, myId);
  // 지난 방문일정은 보기만. 새 일정의 재료로만 쓴다.
  const locked = isLockedSchedule(schedule);
  // 조회 화면의 매물 값만 원본 최신값. 수정·저장은 schedule 을 그대로 쓴다.
  const shownProperties = live(schedule).properties;

  const handleDelete = () => {
    // 타인 팀공유 항목은 영구 삭제가 아니라 내 목록 숨김(기존 안내 유지)
    if (isForeign) {
      if (!confirmForeignTeamDelete("네비")) return;
      runDelete();
      return;
    }
    if (schedule.workspaceShared) {
      alert("일정 삭제 실패: 공유를 모두 끈 후 삭제할 수 있습니다.");
      return;
    }
    setDeleteConfirmOpen(true);
  };

  const runDelete = () => {
    setDeleting(true);
    const back =
      fromList
        ? "/schedules"
        : customer
          ? `/customers/${customer.id}`
          : "/schedules/new";
    void deleteSchedule(schedule.id)
      .then(() => router.replace(back))
      .catch((err: unknown) => {
        alert(err instanceof Error ? err.message : "삭제에 실패했습니다.");
        setDeleting(false);
        setDeleteConfirmOpen(false);
      });
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (customerMode === "guest") {
      if (!guestName.trim()) {
        showWarn({
          target: "guestName",
          message: "고객명 또는 명칭 입력은 필수입니다.",
        });
        return;
      }
    } else if (!customer) {
      showWarn({
        target: "customer",
        message:
          "고객을 선택하거나 고객없음을 눌러 고객명 또는 명칭을 입력해 주세요.",
      });
      return;
    }
    if (!visitDate) {
      showWarn({
        target: "visitDate",
        message: "고객방문일 칸 입력은 필수입니다.",
      });
      return;
    }
    if (!visitTime) {
      showWarn({
        target: "visitTime",
        message: "고객방문시간 칸 입력은 필수입니다.",
      });
      return;
    }
    const propertyIssue = findPropertiesValidationIssue(properties, {
      noDepositConfirmedById: noDepositById,
    });
    if (propertyIssue) {
      showWarn({
        target: "property",
        index: propertyIssue.index,
        focusField: propertyIssue.focusField,
        message: propertyIssue.message,
      });
      return;
    }
    setValidationFocus(null);
    setWarnOpen(false);
    const next: Schedule = {
      ...schedule,
      ...visitMemoFields(schedule, notes ?? visitNotes(schedule)),
      customerId: customerMode === "selected" ? customer?.id : undefined,
      guestName: customerMode === "guest" ? guestName.trim() : undefined,
      visitDate,
      visitTime,
      visitCompleted: restoreMode ? false : schedule.visitCompleted,
      properties,
      routeSummary,
      updatedAt: new Date().toISOString(),
    };
    try {
      if (!await legacyConflict.confirm(next,schedule.id)) return;
      await upsertSchedule(next);
    } catch(err) { alert(err instanceof Error?err.message:"일정 저장에 실패했습니다."); return; }
    if (customerMode === "selected" && customer) {
      await touchRecentCustomer(customer.id);
    }
    setSchedule(next);
    setRestoreMode(false);
    setNotes(undefined);
    setEditing(false);
    setSavedOpen(true);
    if (searchParams.get("restore") === "1") {
      router.replace(
        fromList ? `/schedules/${schedule.id}?from=schedules` : `/schedules/${schedule.id}`
      );
    }
  };

  const handleViewSwap = async (fromIndex: number, toIndex: number) => {
    if (isLockedSchedule(schedule ?? undefined)) return;
    if (!schedule || fromIndex === toIndex) return;
    const nextProperties = swapPropertySlots(
      schedule.properties,
      fromIndex,
      toIndex
    );
    const next: Schedule = {
      ...schedule,
      properties: nextProperties,
      routeSummary: buildRouteSummary(nextProperties),
      updatedAt: new Date().toISOString(),
    };
    setSchedule(next);
    setProperties(nextProperties);
    try {
      await upsertSchedule(next);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "순서 변경에 실패했습니다.");
    }
  };

  const cancelEditing = () => {
    if (!schedule) return;
    restoreStarted.current = true;
    setRestoreMode(false);
    setVisitDate(schedule.visitDate ?? "");
    setVisitTime(schedule.visitTime ?? "");
    setProperties(schedule.properties);
    setNoDepositById(savedNoDepositIds(schedule.properties));
    restoreCustomerFromSchedule(schedule);
    setNotes(undefined);
    setEditing(false);
    if (searchParams.get("restore") === "1") {
      router.replace(
        fromList ? `/schedules/${schedule.id}?from=schedules` : `/schedules/${schedule.id}`
      );
    }
  };

  return (
    <main data-schedule-entry={editing || undefined} data-app-editing={editing ? "true" : undefined}>
      <PageHeader
        title={editing ? "일정 수정" : "방문 일정"}
        titlePlacement="below"
        backHref={
          editing
            ? undefined
            : fromList
              ? "/schedules"
              : customer
                ? `/customers/${customer.id}`
                : "/schedules/new"
        }
        onBack={editing ? cancelEditing : undefined}
        right={
          <>
            {!editing &&
            (hasTeammates || schedule.workspaceShared) ? (
              <TeamShareButton
                active={Boolean(schedule.workspaceShared)}
                disabled={
                  workspaceShareBusy ||
                  (!hasTeammates && !schedule.workspaceShared)
                }
                locked={isForeign}
                onToggle={() => {
                  void (async () => {
                    if (!schedule || workspaceShareBusy || isForeign) return;
                    if (!hasTeammates && !schedule.workspaceShared) {
                      return;
                    }
                    const prevShared = Boolean(schedule.workspaceShared);
                    const nextShared = !prevShared;
                    setSchedule({
                      ...schedule,
                      workspaceShared: nextShared,
                      updatedAt: new Date().toISOString(),
                    });
                    setWorkspaceShareBusy(true);
                    try {
                      const updated = await setScheduleWorkspaceShared(
                        schedule.id,
                        nextShared
                      );
                      if (updated) setSchedule(updated);
                    } catch (err) {
                      setSchedule({
                        ...schedule,
                        workspaceShared: prevShared,
                      });
                      alert(
                        err instanceof Error
                          ? err.message
                          : "팀 공유 변경에 실패했습니다."
                      );
                    } finally {
                      setWorkspaceShareBusy(false);
                    }
                  })();
                }}
              />
            ) : null}
            {!editing ? (
              <DetailHeaderButton
                tone="share"
                onClick={() => setShareOpen(true)}
              >
                공유하기
              </DetailHeaderButton>
            ) : null}
            {locked && !editing ? null : <DetailHeaderButton
              tone={editing ? "cancel" : "edit"}
              onClick={() => {
                if (editing) {
                  cancelEditing();
                  return;
                }
                const myId = peekCurrentUser()?.id ?? agent?.id;
                if (
                  isForeignTeamItem(schedule.createdBy, myId) &&
                  !confirmForeignTeamEdit("네비")
                ) {
                  return;
                }
                setGuestName(schedule.guestName ?? "");
                setCustomerQuery("");
                setCustomerDetailOpen(false);
                setCustomerMode(
                  customer
                    ? "selected"
                    : schedule.guestName
                      ? "guest"
                      : "search"
                );
                setEditing(true);
              }}
            >
              {editing ? "취소" : "수정"}
            </DetailHeaderButton>}
            {!editing && !(locked && !isForeign) ? (
              <DetailHeaderButton
                tone="delete"
                disabled={deleting}
                onClick={handleDelete}
              >
                {deleting ? "삭제 중…" : "삭제"}
              </DetailHeaderButton>
            ) : null}
          </>
        }
      />

      {editing ? (
        <>
          <form
            id="schedule-edit-form"
            noValidate
            onSubmit={handleSave}
            className="space-y-3 pb-2"
          >
            <div ref={customerPickRef}>
            <Card
              className={[
                "space-y-2.5 !overflow-visible",
                validationFocus?.target === "customer"
                  ? "!border-red-500 !bg-red-50"
                  : "",
              ].join(" ")}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-baseline gap-2">
                  <p className="shrink-0 font-bold text-gray-900">고객 불러오기</p>
                  {customerMode !== "selected" ? (
                    <p className="min-w-0 text-[11px] leading-snug text-gray-400">
                      고객없음을 체크하면 고객명 또는 명칭만 입력할 수 있어요
                    </p>
                  ) : null}
                </div>
                {customerMode === "selected" ? (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={resetCustomerPick}
                  >
                    변경하기
                  </Button>
                ) : (
                  <label className="flex shrink-0 items-center gap-2 active:scale-95 transition-all duration-150">
                    <CircleCheck
                      checked={customerMode === "guest"}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setCustomerMode("guest");
                          setCustomer(null);
                          setCustomerQuery("");
                        } else {
                          resetCustomerPick();
                        }
                      }}
                    />
                    <span className="text-[14px] font-semibold text-gray-700">
                      고객없음
                    </span>
                  </label>
                )}
              </div>
              {customerMode === "guest" ? (
                <div ref={guestNameRef}>
                  <Input
                    label="고객명 또는 명칭"
                    required
                    invalid={validationFocus?.target === "guestName"}
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    placeholder="홍길동"
                  />
                </div>
              ) : customerMode !== "selected" ? (
                <>
                  <CustomerSearchInput
                    value={customerQuery}
                    onChange={setCustomerQuery}
                  />
                  {customerQuery.trim() && filteredCustomers.length === 0 ? (
                    <p className="py-3 text-center text-sm text-gray-500">
                      검색 결과가 없습니다
                    </p>
                  ) : null}
                </>
              ) : null}
            </Card>
            </div>

            {customerMode === "selected" && customer ? (
              <div
                role="button"
                tabIndex={0}
                onClick={() => setCustomerDetailOpen(true)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setCustomerDetailOpen(true);
                  }
                }}
                className="cursor-pointer overflow-visible pr-2 active:scale-[0.99] transition-all duration-150"
              >
                <CustomerListCard customer={customer} />
              </div>
            ) : null}

            {customerMode === "search" && filteredCustomers.length > 0 ? (
              <div className="space-y-2 overflow-visible pr-2">
                {filteredCustomers.map((c) => (
                  <div
                    key={c.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => applyCustomer(c)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        applyCustomer(c);
                      }
                    }}
                    className="cursor-pointer active:scale-[0.99] transition-all duration-150"
                  >
                    <CustomerListCard customer={c} />
                  </div>
                ))}
              </div>
            ) : null}

            <Card className="space-y-2">
              <div ref={visitDateRef}>
                <div ref={visitTimeRef}>
                  <ScheduleDateTimePicker label="고객방문일시" date={visitDate} time={visitTime} legacyTimePolicy invalid={validationFocus?.target === "visitDate" || validationFocus?.target === "visitTime" || (restoreMode && (!visitDate || !visitTime))} onChange={({date,time})=>{
                    setVisitDate(date);
                    setVisitTime(time);
                    setProperties(prev=>applyVisitTimeToArriveTimes(prev,time));
                  }}/>
                </div>
              </div>
            </Card>
            <div className="space-y-4">
              {properties.map((property, index) => (
                <div key={property.id} className="space-y-2">
                  {index > 0 && (
                    <div
                      className="mx-1 border-t-2 border-dashed border-gray-200"
                      aria-hidden
                    />
                  )}
                  <SchedulePropertyBadges property={property} scheduleId={schedule.id} scheduleOwner={schedule.ownerUserId || schedule.createdBy}
                    newSlot={!schedule.properties.some(p => p.id === property.id)}/>
                  <PropertyEditor
                    index={index}
                    property={property}
                    noDeposit={noDepositById[property.id] === true}
                    onNoDepositChange={(on) =>
                      setNoDepositById((prev) => ({ ...prev, [property.id]: on }))
                    }
                    onChange={(next) =>
                      setProperties((prev) => {
                        const prevItem = prev[index];
                        const replaced = prev.map((p, i) =>
                          i === index ? next : p
                        );
                        const cascaded = cascadeArriveTimes(
                          replaced,
                          index,
                          prevItem?.arriveTime ?? "",
                          next.arriveTime ?? ""
                        );
                        if (
                          (prevItem?.arriveTime ?? "") !==
                          (next.arriveTime ?? "")
                        ) {
                          return sortPropertiesByArriveTime(cascaded);
                        }
                        return cascaded;
                      })
                    }
                    enableLoad
                    canRemove={properties.length > 1}
                    onRemove={() =>
                      setProperties((prev) =>
                        prev.filter((_, i) => i !== index)
                      )
                    }
                    propertyCount={properties.length}
                    allProperties={properties}
                    onSwapWith={(target) =>
                      setProperties((prev) =>
                        swapPropertySlots(prev, index, target)
                      )
                    }
                    validationActive={
                      validationFocus?.target === "property" &&
                      validationFocus.index === index
                    }
                    focusField={
                      validationFocus?.target === "property" &&
                      validationFocus.index === index
                        ? validationFocus.focusField
                        : undefined
                    }
                  />
                  {routeSummary[index] && (
                    <RouteSummaryCard summary={routeSummary[index]} />
                  )}
                </div>
              ))}
            </div>
            {smartHint && (
              <Card className="bg-amber-50 border-amber-100">
                <p className="text-sm font-semibold text-amber-800">
                  💡 스마트 루트 추천
                </p>
                <p className="mt-1 text-sm text-amber-900">{smartHint}</p>
              </Card>
            )}
            <Button
              type="button"
              variant="outline"
              fullWidth
              onClick={() =>
                setProperties((prev) => {
                  if (prev.length >= MAX_SCHEDULE_PROPERTIES) return prev;
                  const last = prev[prev.length - 1];
                  const arriveTime = last?.arriveTime
                    ? addMinutesToHHmm(last.arriveTime, 30)
                    : visitTime || "";
                  return [
                    ...prev,
                    { ...createEmptyProperty(), arriveTime },
                  ];
                })
              }
              disabled={properties.length >= MAX_SCHEDULE_PROPERTIES}
            >
              + 매물 추가
            </Button>
            <VisitMemo value={notes ?? visitNotes(schedule)} onChange={setNotes} />
          </form>
          <StickyActionBar followKeyboard>
            <Button
              type="submit"
              form="schedule-edit-form"
              fullWidth
              size="lg"
            >
              변경사항 저장
            </Button>
          </StickyActionBar>
        </>
      ) : (
        <div className="space-y-2.5">
          <VisitMemoSummary schedule={schedule} />
          <div className="space-y-2">
            <div className="inline-flex max-w-full items-center gap-2 rounded-xl bg-[#3182F6] px-3 py-2 text-white">
              <span className="shrink-0 text-[12px] font-bold text-white/75">
                방문 시간
              </span>
              <span className="truncate text-[16px] font-extrabold tracking-tight">
                {formatVisitDateTime(schedule.visitDate, schedule.visitTime)}
              </span>
            </div>
            {customer ? (
              <article className="flex overflow-hidden rounded-xl border border-gray-200 bg-white">
                <div
                  className={[
                    "w-1.5 shrink-0",
                    dealTypeBarClass(customer.dealType),
                  ].join(" ")}
                  aria-hidden
                />
                <div className="min-w-0 flex-1 px-3 py-2">
                  <div className="flex min-w-0 items-center gap-2">
                    {customer.dealType?.trim() ? (
                      <span
                        className={[
                          "text-[22px] font-extrabold leading-none tracking-tight",
                          dealTypeTextClass(customer.dealType),
                        ].join(" ")}
                      >
                        {customer.dealType}
                      </span>
                    ) : null}
                    <span className="inline-flex max-w-[8.5rem] shrink-0 truncate rounded-md border border-gray-200 bg-gray-50 px-2 py-1 text-[16px] font-bold leading-none text-gray-600">
                      {customerTypeText}
                    </span>
                    {customerMoneyLabel && customerMoneyLabel !== "-" ? (
                      <span className="ml-auto min-w-0 truncate text-right text-[22px] font-extrabold leading-none tracking-tight text-gray-900">
                        {customerMoneyLabel}
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-1.5">
                    <CustomerTouchPhoneBlock
                      customer={customer}
                      nameAddon={
                        customer.nonOccupancy ? (
                          <span className="ml-1.5 text-[11px] font-semibold text-gray-400">
                            비입주
                          </span>
                        ) : null
                      }
                    />
                  </div>
                  <div className="mt-1.5 rounded-xl bg-[#F9FAFB]">
                    <button
                      type="button"
                      onClick={() => setCustomerDetailOpen((v) => !v)}
                      className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left active:scale-[0.99] transition-all duration-150"
                      aria-expanded={customerDetailOpen}
                    >
                      <span className="text-[13px] font-bold text-gray-600">
                        상세정보
                      </span>
                      <span className="text-[12px] font-bold text-[#3182F6]">
                        {customerDetailOpen
                          ? "상세정보 접기"
                          : "상세정보 펼치기"}
                      </span>
                    </button>
                    {customerDetailOpen ? (
                      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 border-t border-gray-100 px-2.5 py-2">
                        {(customer.preferredDongs?.length ?? 0) > 0 ? (
                          <div className="col-span-2 min-w-0">
                            <CustomerPreferredLocationBlock
                              customer={customer}
                            />
                          </div>
                        ) : null}
                        {customer.roomType === "토지" &&
                        customer.landCategory?.trim() ? (
                          <CustomerMeta
                            label="지목"
                            value={customer.landCategory.trim()}
                          />
                        ) : null}
                        {customer.roomType !== "토지" ? (
                        <CustomerMeta
                          label="입주희망"
                          value={getCustomerMoveInLabel(customer)}
                        />
                        ) : null}
                        {!(
                          customer.roomType === "상가" ||
                          customer.roomType === "사무실" ||
                          customer.roomType === "토지" ||
                          customer.roomType === "건물"
                        ) ? (
                          <>
                            <CustomerMeta
                              label="대출"
                              value={customerNeedLabel(getCustomerLoanLabel(customer))}
                            />
                            {needsJeonseInsurance(
                              customer.dealType,
                              customer.roomType,
                              insuranceDepositOf(customer.deposit, customer.depositTo)
                            ) ? (
                            <CustomerMeta
                              label="보증보험"
                              value={customerNeedLabel(customer.insuranceNeeded)}
                            />
                            ) : null}
                          </>
                        ) : null}
                        {customerParkingMatters(customer) ? (
                          <CustomerMeta
                            label="주차"
                            value={customerNeedLabel(getCustomerParkingLabel(customer))}
                          />
                        ) : null}
                        {customer.roomType !== "토지" ? (
                          <CustomerMeta
                            label="엘리베이터"
                            value={customerNeedLabel(customer.elevatorNeeded)}
                          />
                        ) : null}
                        {customer.notes?.trim() ? (
                          <div className="col-span-2 min-w-0">
                            <p className="text-[11px] font-semibold leading-none text-gray-400">
                              추가내용
                            </p>
                            <p className="mt-1 line-clamp-3 text-[13px] font-medium leading-snug text-gray-800">
                              {customer.notes}
                            </p>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </div>
              </article>
            ) : (
              <Card className="space-y-1 !px-3 !py-3">
                <p className="text-[20px] font-extrabold tracking-tight text-gray-900">
                  {schedule.guestName || "이름 없음"}
                </p>
                <p className="text-[13px] font-medium text-gray-500">
                  고객없음 · 고객명 또는 명칭만 등록
                </p>
              </Card>
            )}
          </div>

          {shownProperties.map((property, index) => (
            <div
              key={property.id}
              ref={(el) => {
                propertyRefs.current[index] = el;
              }}
              className="space-y-2 scroll-mt-20"
            >
              <SchedulePropertyBadges property={property} scheduleId={schedule.id} scheduleOwner={schedule.ownerUserId || schedule.createdBy}/>
              <PropertyBrief
                index={index}
                property={property}
                allProperties={shownProperties}
                onSwapWith={locked ? undefined : (target) =>
                  void handleViewSwap(index, target)
                }
              />
              {schedule.routeSummary[index] && (
                <RouteSummaryCard summary={schedule.routeSummary[index]} />
              )}
            </div>
          ))}

          {locked && !isForeign ? <ScheduleReuseButtons schedule={schedule} /> : null}

          <StickyActionBar>
            {(() => {
              const total = schedule.properties.length;
              const isSingle = total === 1;
              const finished = isSingle
                ? singleNavDone
                : total === 0 || navStep >= navOrder.length - 1;
              const label = finished
                ? "오늘도 수고하셨습니다"
                : navStep < 0
                  ? "네비게이션 시작"
                  : isSingle
                    ? "주소로 이동하세요"
                    : "다음 일정 시작하기";

              const goToNavStep = (next: number) => {
                setNavStep(next);
                const targetIndex = navOrder[next];
                propertyRefs.current[targetIndex]?.scrollIntoView({
                  behavior: "smooth",
                  block: "start",
                });
                openNavAnnounce(next);
              };

              return (
                <Button
                  fullWidth
                  size="lg"
                  disabled={finished}
                  className={
                    finished
                      ? "!bg-gray-300 !text-gray-600 hover:!bg-gray-300"
                      : ""
                  }
                  onClick={() => {
                    if (finished || total === 0) return;

                    if (isSingle) {
                      // 최초 시작 시각 기록 → 약 30분 후 완료 문구
                      if (!singleNavDone && navStep < 0) {
                        const startedAt = Date.now();
                        try {
                          localStorage.setItem(
                            singleNavStartedKey(schedule.id),
                            String(startedAt)
                          );
                        } catch {
                          /* ignore */
                        }
                        if (singleNavDoneTimer.current) {
                          clearTimeout(singleNavDoneTimer.current);
                        }
                        singleNavDoneTimer.current = setTimeout(() => {
                          setSingleNavDone(true);
                          singleNavDoneTimer.current = null;
                        }, SINGLE_NAV_DONE_MS);
                      }
                      goToNavStep(0);
                      return;
                    }

                    const next = navStep + 1;
                    if (next >= navOrder.length) return;
                    goToNavStep(next);
                  }}
                >
                  {label}
                </Button>
              );
            })()}
          </StickyActionBar>
        </div>
      )}

      <Modal
        open={navModalOpen && navAnnounceStep != null}
        onClose={closeNavModal}
        position="center"
        dense
        className="!bg-[#E8F3FF] ring-1 ring-inset ring-[#3182F6]/25"
      >
        <div className="flex flex-col items-center gap-3 py-1 text-center">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#3182F6] text-[16px] text-white">
            ▶
          </span>
          <p className="text-[20px] font-extrabold tracking-tight text-[#1B64DA]">
            {navAnnounceStep != null
              ? `${navAnnounceStep + 1}번 매물입니다.`
              : "매물 안내"}
          </p>
          <p className="text-[12px] font-medium text-[#3182F6]/75">
            원터치 네비게이션으로 이동하세요
          </p>
          <button
            type="button"
            onClick={closeNavModal}
            className="mt-1 w-full rounded-xl bg-white px-4 py-3 text-[15px] font-bold text-[#1B64DA] shadow-sm ring-1 ring-inset ring-[#3182F6]/20"
          >
            닫기
          </button>
        </div>
      </Modal>

      <Modal
        open={editing && customerDetailOpen && Boolean(customer)}
        onClose={() => setCustomerDetailOpen(false)}
        title="고객 정보"
        description="조회만 가능합니다"
        showClose
        className="max-h-[min(85vh,640px)] overflow-y-auto"
      >
        {customer ? <CustomerBrief customer={customer} showPhoneHint /> : null}
        <Button
          fullWidth
          variant="secondary"
          className="mt-4"
          onClick={() => setCustomerDetailOpen(false)}
        >
          닫기
        </Button>
      </Modal>

      <RequiredFieldWarnModal
        open={warnOpen}
        message={validationFocus?.message}
        onClose={() => setWarnOpen(false)}
      />

      <SharePropertyModal
        open={shareOpen}
        properties={shareProperties}
        agent={agent}
        onClose={() => setShareOpen(false)}
      />
      <SaveCompleteModal
        open={savedOpen}
        onClose={() => setSavedOpen(false)}
      />
      <PermanentDeleteConfirmModal
        open={deleteConfirmOpen}
        kind="방문 일정"
        busy={deleting}
        onCancel={() => setDeleteConfirmOpen(false)}
        onConfirm={runDelete}
      />
      {legacyConflict.modal}
    </main>
  );
}

export default function ScheduleDetailPage() {
  return (
    <Suspense
      fallback={
        <AppLoading/>
      }
    >
      <ScheduleDetailInner />
    </Suspense>
  );
}
