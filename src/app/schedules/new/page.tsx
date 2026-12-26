"use client";

import { AppLoading } from "@/components/AppLoading";

import {
  FormEvent,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { visitMemoFields } from "@/lib/visitPlace";
import { VisitMemo } from "@/components/VisitMemo";
import { ScheduleAgendaComposer } from "@/components/ScheduleAgendaComposer";
import { ScheduleReuseEntry } from "@/components/ScheduleReuseEntry";
import { reuseSeed } from "@/lib/scheduleReuse";
import { agendaFixedDate, scheduleDate } from "@/lib/scheduleAgenda";
import { useLegacyScheduleConflict } from "@/components/LegacyScheduleConflict";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { ScheduleDateTimePicker } from "@/components/ScheduleDateTimePicker";
import { CustomerSearchInput } from "@/components/CustomerSearchInput";
import { CustomerListCard } from "@/components/CustomerListCard";
import { CustomerBrief } from "@/components/CustomerBrief";
import { SchedulePropertyBadges } from "@/components/VisitAddress";
import { PropertyEditor } from "@/components/PropertyEditor";
import { RouteSummaryCard } from "@/components/RouteSummaryCard";
import { StickyActionBar } from "@/components/StickyActionBar";
import { CircleCheck } from "@/components/ui/CircleCheck";
import {
  createEmptyProperty,
  MAX_SCHEDULE_PROPERTIES,
} from "@/lib/constants";
import { buildRouteSummary, findSmarterRouteHint } from "@/lib/distance";
import { createId } from "@/lib/id";
import {
  getCustomerById,
  touchRecentCustomer,
  upsertSchedule,
} from "@/lib/storage";
import { getAccessToken, peekCurrentUser } from "@/lib/auth";
import { useCustomersList, usePropertiesList } from "@/hooks/useEntityList";
import { useHiddenFiltered } from "@/hooks/useMatchPool";
import type { Customer, ListedProperty, Property, Schedule } from "@/lib/types";
import {
  matchesBudgetSearch,
  matchesPhoneSearch,
} from "@/lib/format";
import {
  findPropertiesValidationIssue,
  type PropertyFieldKey,
} from "@/lib/propertyValidation";
import { addMinutesToHHmm, applyVisitTimeToArriveTimes, cascadeArriveTimes, sortPropertiesByArriveTime, swapPropertySlots } from "@/lib/arriveTime";
import { Modal } from "@/components/ui/Modal";
import { RequiredFieldWarnModal } from "@/components/RequiredFieldWarnModal";
import { MatchingPropertyPickModal } from "@/components/MatchingPropertyPickModal";
import { listedToScheduleProperty } from "@/components/PropertyLoadPicker";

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

type CustomerMode = "search" | "guest" | "selected";

function ScheduleCreateInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const presetCustomerId = searchParams.get("customerId");

  const [query, setQuery] = useState("");
  const { items: customers } = useCustomersList();
  const { items: rawListedProperties } = usePropertiesList();
  // 오래된 캐시 목록에 남은 '내가 숨긴' 팀 공유 매물은 매칭 선택 모달에서 뺀다
  const listedProperties = useHiddenFiltered(rawListedProperties, "properties", peekCurrentUser()?.id);
  const [mode, setMode] = useState<CustomerMode>("search");
  const [pickOpen, setPickOpen] = useState(false);
  const [selected, setSelected] = useState<Customer | null>(null);
  const [guestName, setGuestName] = useState("");
  const [visitDate, setVisitDate] = useState("");
  const [notes, setNotes] = useState("");
  const [visitTime, setVisitTime] = useState("");
  const legacyConflict=useLegacyScheduleConflict(customers,()=>setVisitTime(""));
  /** 매물 ID별 월세 `보증금 없음` 명시 여부(저장하지 않는 초안 상태). 공란은 미입력 */
  const [noDepositById, setNoDepositById] = useState<Record<string, boolean>>({});
  const [properties, setProperties] = useState<Property[]>([
    createEmptyProperty(),
  ]);
  const [validationFocus, setValidationFocus] = useState<ScheduleFocus | null>(
    null
  );
  const [warnOpen, setWarnOpen] = useState(false);
  const [customerDetailOpen, setCustomerDetailOpen] = useState(false);
  const warnTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const customerRef = useRef<HTMLDivElement | null>(null);
  const guestNameRef = useRef<HTMLDivElement | null>(null);
  const visitDateRef = useRef<HTMLDivElement | null>(null);
  const visitTimeRef = useRef<HTMLDivElement | null>(null);

  const applyCustomerDealType = (customer: Customer) => {
    setSelected(customer);
    setMode("selected");
    setGuestName("");
    setProperties((prev) =>
      prev.map((p) => ({
        ...p,
        dealType: customer.dealType,
        roomType: customer.roomType ?? p.roomType ?? "원룸",
        deposit: p.deposit || customer.deposit || 0,
        monthlyRent:
          customer.dealType === "매매"
            ? undefined
            : p.monthlyRent ?? customer.monthlyRent,
      }))
    );
  };

  useEffect(() => {
    if (!presetCustomerId) return;
    void (async () => {
      const found = await getCustomerById(presetCustomerId);
      if (!found) return;
      applyCustomerDealType(found);
      setPickOpen(true);
    })();
  }, [presetCustomerId]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return customers
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
            matchesPhoneSearch(c.phone, q) ||
            matchesBudgetSearch(c, q)
      )
      .slice(0, 8);
  }, [customers, query]);

  const routeSummary = useMemo(
    () => buildRouteSummary(properties),
    [properties]
  );
  const smartHint = useMemo(
    () => findSmarterRouteHint(properties, routeSummary),
    [properties, routeSummary]
  );

  const updateProperty = (index: number, next: Property) => {
    setProperties((prev) => {
      const prevItem = prev[index];
      const replaced = prev.map((p, i) => (i === index ? next : p));
      const cascaded = cascadeArriveTimes(
        replaced,
        index,
        prevItem?.arriveTime ?? "",
        next.arriveTime ?? ""
      );
      if ((prevItem?.arriveTime ?? "") !== (next.arriveTime ?? "")) {
        return sortPropertiesByArriveTime(cascaded);
      }
      return cascaded;
    });
  };

  const swapProperty = (fromIndex: number, toIndex: number) => {
    setProperties((prev) => swapPropertySlots(prev, fromIndex, toIndex));
  };

  const applyPickedProperties = (picked: ListedProperty[]) => {
    setPickOpen(false);
    if (picked.length === 0) return;
    setProperties(
      applyVisitTimeToArriveTimes(
        picked.map(listedToScheduleProperty),
        visitTime
      )
    );
  };

  const addProperty = () => {
    if (properties.length >= MAX_SCHEDULE_PROPERTIES) return;
    const empty = createEmptyProperty();
    const last = properties[properties.length - 1];
    const arriveTime = last?.arriveTime
      ? addMinutesToHHmm(last.arriveTime, 30)
      : visitTime || "";
    setProperties((prev) => [
      ...prev,
      {
        ...(selected
          ? {
              ...empty,
              dealType: selected.dealType,
              roomType: selected.roomType ?? empty.roomType,
              deposit: selected.deposit || 0,
              monthlyRent:
                selected.dealType === "매매"
                  ? undefined
                  : selected.monthlyRent,
            }
          : empty),
        arriveTime,
      },
    ]);
  };

  const removeProperty = (index: number) => {
    if (properties.length <= 1) return;
    setProperties((prev) => prev.filter((_, i) => i !== index));
  };

  useEffect(() => {
    if (!validationFocus) return;
    const el =
      validationFocus.target === "customer"
        ? customerRef.current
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

  const resetCustomer = () => {
    setSelected(null);
    setGuestName("");
    setMode("search");
    setQuery("");
    setCustomerDetailOpen(false);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (mode === "guest") {
      if (!guestName.trim()) {
        showWarn({
          target: "guestName",
          message: "고객명 또는 명칭 입력은 필수입니다.",
        });
        return;
      }
    } else if (!selected) {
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

    const now = new Date().toISOString();
    const schedule: Schedule = {
      id: createId("sch"),
      customerId: selected?.id,
      guestName: mode === "guest" ? guestName.trim() : undefined,
      visitDate: visitDate || now.slice(0, 10),
      visitTime: visitTime || undefined,
      ...visitMemoFields(undefined, notes),
      properties,
      routeSummary: buildRouteSummary(properties),
      workspaceShared: false,
      createdAt: now,
      updatedAt: now,
    };
    try {
      if (!await legacyConflict.confirm(schedule)) return;
      await upsertSchedule(schedule);
      // 네비(현장동선) 입력 → 미팅 확정 파서 샘플 수집
      const token = await getAccessToken();
      if (token) {
        void fetch("/api/navi-meeting-samples/collect", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ schedule }),
        }).catch(() => undefined);
      }
      if (selected) await touchRecentCustomer(selected.id);
      router.push(`/schedules/${schedule.id}`);
    } catch (err) {
      alert(err instanceof Error ? err.message : "일정 저장에 실패했습니다.");
    }
  };

  const goBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
      return;
    }
    if (presetCustomerId) {
      router.replace(`/customers/${presetCustomerId}`);
      return;
    }
    router.replace("/");
  };

  return (
    <main data-schedule-entry className="relative">
      <PageHeader
        title="방문 일정 만들기"
        onBack={pickOpen ? () => setPickOpen(false) : goBack}
        subtitle="고객 선택 후 매물 동선을 구성하세요"
      />

      <form
        id="schedule-create-form"
        noValidate
        onSubmit={handleSubmit}
        className="space-y-2.5 overscroll-y-contain pb-2"
      >
        <div className="space-y-3">
          <div ref={customerRef}>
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
                {mode !== "selected" ? (
                  <p className="min-w-0 text-[11px] leading-snug text-gray-400">
                    고객없음을 체크하면 고객명 또는 명칭만 입력할 수 있어요
                  </p>
                ) : null}
              </div>
              {mode === "selected" ? (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={resetCustomer}
                >
                  변경하기
                </Button>
              ) : (
                <label className="flex shrink-0 items-center gap-2 active:scale-95 transition-all duration-150">
                  <CircleCheck
                    checked={mode === "guest"}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setMode("guest");
                        setSelected(null);
                        setQuery("");
                      } else {
                        resetCustomer();
                      }
                    }}
                  />
                  <span className="text-[14px] font-semibold text-gray-700">
                    고객없음
                  </span>
                </label>
              )}
            </div>

            {mode === "guest" ? (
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
            ) : mode !== "selected" ? (
              <>
                <CustomerSearchInput value={query} onChange={setQuery} />
                {query.trim() && filtered.length === 0 ? (
                  <p className="py-3 text-center text-sm text-gray-500">
                    검색 결과가 없습니다
                  </p>
                ) : null}
              </>
            ) : null}
          </Card>
          </div>

          {mode === "selected" && selected ? (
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
              <CustomerListCard customer={selected} />
            </div>
          ) : null}

          {mode === "search" && filtered.length > 0 ? (
            <div className="space-y-2 overflow-visible pr-2">
              {filtered.map((c) => (
                <div
                  key={c.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => applyCustomerDealType(c)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      applyCustomerDealType(c);
                    }
                  }}
                  className="cursor-pointer active:scale-[0.99] transition-all duration-150"
                >
                  <CustomerListCard customer={c} />
                </div>
              ))}
            </div>
          ) : null}

          <Card className="space-y-2.5">
            <div className="grid grid-cols-1 gap-2">
              <div ref={visitDateRef}>
                <div ref={visitTimeRef}>
                  <ScheduleDateTimePicker label="고객방문일시" date={visitDate} time={visitTime} legacyTimePolicy invalid={validationFocus?.target === "visitDate" || validationFocus?.target === "visitTime"} onChange={({date,time})=>{
                    setVisitDate(date);
                    setVisitTime(time);
                    setProperties(prev=>applyVisitTimeToArriveTimes(prev,time));
                  }}/>
                </div>
              </div>
            </div>
          </Card>
        </div>

        <div className="space-y-4">
          {properties.map((property, index) => (
            <div key={property.id} className="space-y-1.5">
              {index > 0 && (
                <div
                  className="mx-1 border-t-2 border-dashed border-gray-200"
                  aria-hidden
                />
              )}
              <SchedulePropertyBadges property={property} newSlot/>
              <PropertyEditor
                index={index}
                property={property}
                noDeposit={noDepositById[property.id] === true}
                onNoDepositChange={(on) =>
                  setNoDepositById((prev) => ({ ...prev, [property.id]: on }))
                }
                onChange={(next) => updateProperty(index, next)}
                canRemove={properties.length > 1}
                onRemove={() => removeProperty(index)}
                propertyCount={properties.length}
                allProperties={properties}
                onSwapWith={(target) => swapProperty(index, target)}
                enableLoad
                highlightLoaded={Boolean(property.listedFromId)}
                showTeamShare={false}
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
          <Card className="border-amber-100 bg-amber-50">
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
          onClick={addProperty}
          disabled={properties.length >= MAX_SCHEDULE_PROPERTIES}
        >
          + 매물 추가
        </Button>
        <VisitMemo value={notes} onChange={setNotes} />
      </form>

      <StickyActionBar aboveTab followKeyboard>
        <Button type="submit" form="schedule-create-form" fullWidth size="lg">
          방문일정 생성하기
        </Button>
      </StickyActionBar>

      <Modal
        open={customerDetailOpen && Boolean(selected)}
        onClose={() => setCustomerDetailOpen(false)}
        title="고객 정보"
        description="조회만 가능합니다"
        showClose
        className="max-h-[min(85vh,640px)] overflow-y-auto"
      >
        {selected ? <CustomerBrief customer={selected} /> : null}
        <Button
          fullWidth
          variant="secondary"
          className="mt-4"
          onClick={() => setCustomerDetailOpen(false)}
        >
          닫기
        </Button>
      </Modal>

      <MatchingPropertyPickModal
        open={pickOpen}
        customer={selected}
        properties={listedProperties}
        onClose={() => setPickOpen(false)}
        onConfirm={applyPickedProperties}
      />

      <RequiredFieldWarnModal
        open={warnOpen}
        message={validationFocus?.message}
        onClose={() => setWarnOpen(false)}
      />
      {legacyConflict.modal}
    </main>
  );
}

function ScheduleNewEntry() {
  const params = useSearchParams();
  if (params.get("legacy") === "1") return <ScheduleCreateInner />;
  const from = params.get("from");
  const reuse = params.get("reuse");
  if (from && (reuse === "customer" || reuse === "properties")) return <ScheduleReuseEntry id={from} mode={reuse} />;
  const customerId = params.get("customerId");
  if (customerId) return <ScheduleAgendaComposer preset={reuseSeed({ customerId }, "customer")} />;
  return <ScheduleAgendaComposer fromHome={params.get("from") === "home"} fixedDate={agendaFixedDate(params.get("date"), scheduleDate())} />;
}

export default function NewSchedulePage() {
  return (
    <Suspense
      fallback={
        <AppLoading/>
      }
    >
      <ScheduleNewEntry />
    </Suspense>
  );
}
