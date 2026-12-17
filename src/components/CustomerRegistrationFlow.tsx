"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Customer, DealType, RoomType } from "@/lib/types";
import {
  applyCustomerDealType,
  applyCustomerRoomType,
  createCustomerFormDraft,
  customerFormHasContent,
  isCustomerLandOrBuilding,
  type CustomerFormDraft,
} from "@/lib/customerFormDraft";
import {
  buildCustomerFromDraft,
  effectiveCustomerDealType,
} from "@/lib/customerFromDraft";
import {
  getCustomerFieldMessage,
  type CustomerFieldKey,
} from "@/lib/customerValidation";
import {
  CUSTOMER_DEPENDENCIES,
  customerMissingFields,
  customerReviewRows,
  customerSteps,
  rowsForSteps,
  stepFieldsOf,
  type RegistrationStepSpec,
} from "@/lib/registrationReview";
import {
  buildReviewRows,
  confirmReselect,
  firstBlockedRow,
  isStepFieldInvalid,
  validationStepAfterChange,
  firstMissingInStep,
  nextReselectKeys,
  reviewValuesOf,
  crossesDealGroup,
} from "@/lib/registrationFlow";
import { applyCustomerRegistrationIntake } from "@/lib/registrationIntake";
import type { IntakeParseResult } from "@/lib/intakeParse";
import { findCustomerBySamePhone } from "@/lib/duplicateEntity";
import { useCustomersList } from "@/hooks/useEntityList";
import {
  bathroomCountOptionsForType,
  isRoomCountFixed,
  isUnitRoomType,
  needsRoomBathCounts,
  roomCountOptionsForType,
} from "@/lib/constants";
import { useHasTeam } from "@/hooks/useHasTeam";
import { useIntakeApply } from "@/hooks/useIntakeApply";
import {
  CustomerFormExtraFields,
  CustomerFormIdentityFields,
  CustomerFormLocationMoveInFields,
  CustomerFormTypeMoneyFields,
} from "@/components/CustomerFormFields";
import {
  RegistrationCancelModal,
  RegistrationStepper,
} from "@/components/RegistrationStepper";

interface CustomerRegistrationFlowProps {
  onSubmit: (customer: Customer) => Promise<void> | void;
  /** 저장 없이 등록 화면을 나갈 때 (리스트로 이동) */
  onExit: () => void;
  /** 페이지 헤더의 뒤로가기 등 외부 이탈 요청. 값이 바뀔 때마다 취소 절차를 연다 */
  cancelRequestNonce?: number;
  onMethodVisibilityChange?: (visible: boolean) => void;
  submitLabel?: string;
  /** 신규 등록 페이지에서 팀 공유 필드를 숨긴다 (공유 범위는 저장 직전 모달에서 정한다) */
  hideTeamShare?: boolean;
}

const NOOP_REF = () => () => {};

type CustomerTypeChild = RegistrationStepSpec;

/**
 * 고객 신규 등록 단계형 화면. 기존 `CustomerForm`의 초안·변경 핸들러·저장 변환을 그대로 쓴다.
 * 기존 한 화면 폼(CustomerForm)은 삭제하지 않고 등록 페이지에서 되돌릴 수 있게 유지한다.
 */
export function CustomerRegistrationFlow({
  onSubmit,
  onExit,
  cancelRequestNonce = 0,
  onMethodVisibilityChange,
  submitLabel = "고객등록하기",
  hideTeamShare = false,
}: CustomerRegistrationFlowProps) {
  const hasTeam = useHasTeam();
  const { items: customers } = useCustomersList();
  const [draft, setDraft] = useState<CustomerFormDraft>(() =>
    createCustomerFormDraft()
  );
  /** 오류를 표시 중인 단계. "*"는 전체(인테이크 반영 직후), null은 표시 없음 */
  const [validationStep, setValidationStep] = useState<string | null>(null);
  const [phoneNonce, setPhoneNonce] = useState(0);
  const [roomTypeOpen, setRoomTypeOpen] = useState(false);
  const [marks, setMarks] = useState<string[]>([]);
  const [reviewKeys, setReviewKeys] = useState<string[]>([]);
  const [jumpTo, setJumpTo] = useState<{ stepId: string; nonce: number; fromReview?: boolean; rowKey?: string } | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [advance, setAdvance] = useState<{ stepId: string; nonce: number } | null>(null);
  const [reviewRequest, setReviewRequest] = useState<{ nonce: number } | null>(null);

  /** 단일 선택이 확정되면 해당 슬라이드의 자동 진행을 요청한다. */
  const requestAdvance = useCallback((stepId: string) => {
    setAdvance((a) => ({ stepId, nonce: (a?.nonce ?? 0) + 1 }));
  }, []);

  /** 한 페이지 입력의 변경. `inFlow`면 유형 카드 하위 선택을 확정할 때 다음 질문을 연다. */
  const patchWith = useCallback(
    (next: Partial<CustomerFormDraft>, inFlow: boolean) => {
      setDraft((prev) => ({ ...prev, ...next }));
      if (next.buildingKind) requestAdvance("type");
      // 유형 카드 안의 선택형 하위 질문: 방 수 → 화장실 수 순서로 한 칸씩 연다. 평형은 입력 후 `다음`.
      if (!inFlow) return;
      if (next.bathroomCount) requestAdvance("bathroomCount");
      else if (next.roomCount) requestAdvance("roomCount");
    },
    [requestAdvance]
  );
  const patch = useCallback((next: Partial<CustomerFormDraft>) => patchWith(next, true), [patchWith]);
  const patchInReview = useCallback(
    (next: Partial<CustomerFormDraft>) => patchWith(next, false),
    [patchWith]
  );
  const onNameChange = useCallback((name: string) => patch({ name }), [patch]);
  const onPhoneChange = useCallback((phone: string) => patch({ phone }), [patch]);
  const handleDealTypeChange = useCallback(
    (next: DealType | "") => {
      setDraft((prev) => {
        const applied = applyCustomerDealType(prev, next);
        // 매매 ↔ 전세·월세는 금액의 의미가 달라 이전 금액을 새 거래의 값으로 재사용하지 않는다.
        if (!crossesDealGroup(prev.dealType, next)) return applied;
        return {
          ...applied,
          deposit: 0,
          depositTo: 0,
          monthlyRent: 0,
          monthlyRentTo: 0,
          depositNone: false,
          depositToNone: false,
          depositSingle: true,
          monthlyRentSingle: true,
          insuranceNeeded: "",
        };
      });
      // 거래종류가 확정되면 다음 장(매물유형)으로 한 번 이동한다.
      if (next) requestAdvance("deal");
    },
    [requestAdvance]
  );
  const applyRoomType = useCallback(
    (next: RoomType, inFlow = true) => {
      setDraft((prev) => {
        // 같은 유형을 다시 고르면 기존 유효값을 그대로 둔다.
        if (prev.roomType === next) return prev;
        const applied = applyCustomerRoomType(prev, next, {
          clearRentOnLandOrBuilding: true,
        });
        if (!needsRoomBathCounts(next)) return applied;
        // 고정 투룸 외에는 기본값을 확정하지 않고, 기존 값 중 새 유형에서 가능한 값만 보존한다.
        const keep = (value: number, options: readonly string[]) =>
          value > 0 && options.includes(String(value)) ? value : 0;
        return {
          ...applied,
          roomCount: isRoomCountFixed(next)
            ? 2
            : keep(prev.roomCount, roomCountOptionsForType(next)),
          bathroomCount: keep(prev.bathroomCount, bathroomCountOptionsForType(next)),
        };
      });
      // 건물은 종류, 토지는 지목 입력이 남아 있어 그 선택에서 진행한다. 그 외 유형은 선택 즉시
      // 다음 질문(방 수 등 하위 질문 또는 금액)으로 간다.
      if (inFlow && next !== "건물" && next !== "토지") requestAdvance("type");
    },
    [requestAdvance]
  );
  const resetDraft = useCallback(() => {
    setDraft(createCustomerFormDraft());
    setValidationStep(null);
    setRoomTypeOpen(false);
    setPhoneNonce((n) => n + 1);
    setMarks([]);
    setReviewKeys([]);
  }, []);

  const applyIntakeParsed = useCallback(
    (parsed: IntakeParseResult, checkKeys?: readonly string[]) => {
      const nextPhone = parsed.phone || parsed.tenantPhone || parsed.landlordPhone || "";
      if (nextPhone) setPhoneNonce((n) => n + 1);
      setDraft((prev) => applyCustomerRegistrationIntake(prev, parsed, { hasTeam }));
      setReviewKeys([...(checkKeys ?? [])]);
      setValidationStep("*");
      setReviewRequest((r) => ({ nonce: (r?.nonce ?? 0) + 1 }));
    },
    [hasTeam]
  );

  const hasContent = Boolean(draft.dealType) || customerFormHasContent(draft);
  const intake = useIntakeApply({
    sourceLayout: "stack",
    sourceOrder: ["talk", "message", "photo"],
    waitForNext: true,
    reviewOnApply: true,
    kind: "customer",
    hasDraftContent: hasContent,
    onResetDraft: resetDraft,
    onApplyParsed: applyIntakeParsed,
    sourceClassName: "space-y-1",
    photoErrorClassName: "-mt-1 text-[12px] font-semibold text-red-400",
  });

  const steps = useMemo(() => customerSteps(draft), [draft]);
  const stepFields = useMemo(() => stepFieldsOf(steps), [steps]);
  // 유형 카드의 하위 질문(방 수 → 화장실 수 → 평형). 바깥 카드 수·번호에는 포함하지 않는다.
  const typeChildren = useMemo<CustomerTypeChild[]>(() => {
    const rt = draft.roomType;
    if (!rt || isCustomerLandOrBuilding(rt)) return [];
    const list: CustomerTypeChild[] = [];
    if (needsRoomBathCounts(rt)) {
      if (!isRoomCountFixed(rt)) {
        list.push({ id: "roomCount", title: "방은 몇 개인가요?", fields: ["roomCount"] });
      }
      list.push({ id: "bathroomCount", title: "화장실은 몇 개인가요?", fields: ["bathroomCount"] });
    }
    if (isUnitRoomType(rt)) list.push({ id: "usableArea", title: "평형은요?", fields: ["usableArea"] });
    return list;
  }, [draft.roomType]);
  const flowSteps = useMemo(
    () => steps.flatMap<RegistrationStepSpec>((st) => {
      if (st.id === "type") return [st, ...typeChildren];
      if (st.id === "contact") return [st, { id: "phone", title: "전화번호를 알려주세요", fields: ["phone"] }];
      return [st];
    }),
    [steps, typeChildren]
  );
  /** 오류 표시용: 하위 질문의 키도 해당 질문 id로 찾을 수 있게 한다(확인 화면의 전체 유형 수정 포함). */
  const invalidFields = useMemo(
    () => ({ ...stepFields, ...stepFieldsOf(typeChildren), type: stepFields.type, phone: ["phone"] }),
    [stepFields, typeChildren]
  );
  /** 한 페이지 진행용: 유형 카드는 유형(·건물 종류)만으로 완성으로 보고 하위 질문은 따로 검사한다. */
  const flowStepFields = useMemo(
    () => ({
      ...invalidFields,
      type: (stepFields.type ?? []).filter((k) => k === "roomType" || k === "buildingKind"),
      contact: [],
    }),
    [invalidFields, stepFields]
  );
  const allDefs = useMemo(() => customerReviewRows(draft), [draft]);
  const defs = useMemo(() => rowsForSteps(allDefs, steps), [allDefs, steps]);
  const missing = useMemo(() => customerMissingFields(draft), [draft]);

  // 앞 항목이 바뀌면 의존 항목을 `다시 선택 필요`로 표시한다.
  const valuesSig = JSON.stringify(reviewValuesOf(allDefs));
  const prevValuesRef = useRef<Record<string, string>>(reviewValuesOf(allDefs));
  useEffect(() => {
    const next = JSON.parse(valuesSig) as Record<string, string>;
    setMarks((prev) => {
      const out = nextReselectKeys(prev, prevValuesRef.current, next, CUSTOMER_DEPENDENCIES);
      return out.length === prev.length && out.every((k, i) => k === prev[i]) ? prev : out;
    });
    prevValuesRef.current = next;
  }, [valuesSig]);

  const rows = useMemo(() => buildReviewRows(defs, missing, marks, reviewKeys), [defs, missing, marks, reviewKeys]);

  const dealForMessage = effectiveCustomerDealType(draft);
  const isInvalid = useCallback(
    (key: CustomerFieldKey) => isStepFieldInvalid(validationStep, invalidFields, missing, key),
    [validationStep, missing, invalidFields]
  );

  const isLandOrBuilding = isCustomerLandOrBuilding(draft.roomType);
  const effectiveDealType: DealType | "" = dealForMessage;

  const typeMoneyDraft = useMemo(
    () => ({
      roomType: draft.roomType,
      buildingKind: draft.buildingKind,
      roomCount: draft.roomCount,
      bathroomCount: draft.bathroomCount,
      deposit: draft.deposit,
      depositTo: draft.depositTo,
      depositSingle: draft.depositSingle,
      depositNone: draft.depositNone,
      depositToNone: draft.depositToNone,
      monthlyRent: draft.monthlyRent,
      monthlyRentTo: draft.monthlyRentTo,
      monthlyRentSingle: draft.monthlyRentSingle,
      landCategory: draft.landCategory,
      usableArea: draft.usableArea,
    }),
    [draft]
  );

  const requestCancel = useCallback(() => {
    if (saving) return;
    if (hasContent || intake.filledFromIntake) setCancelOpen(true);
    else onExit();
  }, [saving, hasContent, intake.filledFromIntake, onExit]);

  const backToStart = () => {
    resetDraft();
    intake.setFilledFromIntake(false);
  };

  const validateStep = (stepId: string, silent = false, fromReview = false): string | null => {
    // 일반 유형으로 돌아와 거래종류가 비었으면 금액 전에 거래종류를 다시 고르게 한다.
    if (
      stepId === "type" &&
      !isCustomerLandOrBuilding(draft.roomType) &&
      !draft.dealType &&
      draft.roomType
    ) {
      if (!silent) setJumpTo((j) => ({
          stepId: "deal",
          nonce: (j?.nonce ?? 0) + 1,
          fromReview: false,
        }));
      return "거래종류를 먼저 선택해 주세요.";
    }
    // 확인 화면 수정: 장 전체 키는 그대로, 최종 등록에서 돌아온 하위 질문은 자기 키만 검사한다.
    const first = firstMissingInStep(missing, fromReview ? invalidFields : flowStepFields, stepId);
    if (!first) return null;
    if (!silent) setValidationStep(stepId);
    return getCustomerFieldMessage(first as CustomerFieldKey, dealForMessage);
  };

  const register = async () => {
    if (saving) return;
    const blocked = firstBlockedRow(rows);
    if (blocked) {
      // 유형 행이 막힌 경우 유형(·건물 종류)이 있으면 실제로 비어 있는 하위 질문으로 돌려보낸다.
      const typeOwn = flowStepFields.type ?? [];
      const childTarget =
        blocked.stepId === "type" && !typeOwn.some((k) => missing.includes(k))
          ? typeChildren.find((c) => c.fields.some((k) => missing.includes(k)))
          : undefined;
      const targetId = blocked.stepId === "contact" ? "phone" : (childTarget?.id ?? blocked.stepId);
      setValidationStep(targetId);
      setJumpTo((j) => ({ stepId: targetId, nonce: (j?.nonce ?? 0) + 1, rowKey: blocked.key }));
      return;
    }
    const built = buildCustomerFromDraft(draft);
    if (!built) return;
    setSaving(true);
    try {
      await onSubmit(built);
    } finally {
      setSaving(false);
    }
  };

  const renderStep = (id: string, fromReview = false) => {
    // 확인 화면에서 한 행을 고칠 때는 선택만으로 이동하지 않고 `수정 완료`로 돌아간다.
    const common = { setFieldRef: NOOP_REF, onPatch: fromReview ? patchInReview : patch };
    switch (id) {
      case "roomCount":
      case "bathroomCount":
      case "usableArea":
        return (
          <CustomerFormTypeMoneyFields
            part="type"
            typeQuestion={id}
            draft={typeMoneyDraft}
            effectiveDealType={effectiveDealType}
            isLandOrBuilding={isLandOrBuilding}
            isInvalid={isInvalid}
            roomTypeOpen={roomTypeOpen}
            onRoomTypeOpenChange={setRoomTypeOpen}
            onRoomType={applyRoomType}
            onDealType={handleDealTypeChange}
            {...common}
          />
        );
      case "contact":
      case "phone":
        return (
          <CustomerFormIdentityFields
            part={id === "phone" ? "phone" : fromReview ? undefined : "name"}
            name={draft.name}
            phone={draft.phone}
            phoneNonce={phoneNonce}
            nameInvalid={isInvalid("name")}
            phoneInvalid={isInvalid("phone")}
            duplicateHint={Boolean(findCustomerBySamePhone(draft.phone, customers))}
            setFieldRef={NOOP_REF}
            onNameChange={onNameChange}
            onPhoneChange={onPhoneChange}
          />
        );
      case "type":
      case "deal":
      case "money":
        return (
          <CustomerFormTypeMoneyFields
            part={id}
            draft={typeMoneyDraft}
            effectiveDealType={effectiveDealType}
            isLandOrBuilding={isLandOrBuilding}
            isInvalid={isInvalid}
            roomTypeOpen={roomTypeOpen}
            onRoomTypeOpenChange={setRoomTypeOpen}
            onRoomType={(next) => applyRoomType(next, !fromReview)}
            onDealType={handleDealTypeChange}
            keepDealOnReselect
            typeQuestion={id === "type" && !fromReview ? "roomType" : undefined}
            {...common}
          />
        );
      case "location":
      case "moveIn":
        return (
          <CustomerFormLocationMoveInFields
            part={id}
            preferredGus={draft.preferredGus}
            preferredDongs={draft.preferredDongs}
            moveInFrom={draft.moveInFrom}
            moveInTo={draft.moveInTo}
            moveInSingle={draft.moveInSingle}
            nonOccupancy={draft.nonOccupancy}
            effectiveDealType={effectiveDealType}
            showMoveIn={draft.roomType !== "토지"}
            locationInvalid={isInvalid("preferredLocation")}
            moveInInvalid={isInvalid("moveIn")}
            onMoveInConfirm={() => requestAdvance("moveIn")}
            onPreferredChange={patch}
            {...common}
          />
        );
      default:
        return (
          <CustomerFormExtraFields
            deposit={draft.deposit}
            depositTo={draft.depositTo}
            part={id as "conditions" | "memo"}
            roomType={draft.roomType}
            dealType={draft.dealType}
            loanNeeded={draft.loanNeeded}
            insuranceNeeded={draft.insuranceNeeded}
            parkingType={draft.parkingType}
            elevatorNeeded={draft.elevatorNeeded}
            preferredOptions={draft.preferredOptions}
            onConditionsComplete={fromReview ? undefined : () => requestAdvance("conditions")}
            notes={draft.notes}
            workspaceShared={draft.workspaceShared}
            hasTeam={hasTeam && !hideTeamShare}
            isInvalid={isInvalid}
            setFieldRef={NOOP_REF}
            onPatch={common.onPatch}
          />
        );
    }
  };

  const typeFamilyIds = flowSteps
    .filter((st) => st.id === "type" || typeChildren.some((c) => c.id === st.id))
    .map((st) => st.id);
  const stepDefs = flowSteps.map((st) => {
    const child = typeChildren.some((c) => c.id === st.id);
    return {
      id: st.id,
      title: st.id === "contact" ? "고객명 또는 명칭을 알려주세요" : st.title,
      parentId: child ? "type" : st.id === "phone" ? "contact" : undefined,
      state:
        st.id === "type" || child
          ? ((st.id === "type" ? typeFamilyIds : [st.id]).some((id) => validateStep(id, true))
              ? ("required" as const)
              : ("done" as const))
          : undefined,
      optional: st.id === "memo",
      requireComplete: st.id === "phone",
      render: (fromReview = false) => renderStep(st.id, fromReview),
    };
  });

  return (
    <>
      {intake.overlay}
      <RegistrationStepper
        steps={stepDefs}
        fixedFlowActions
        advanceRequest={advance}
        reviewRequest={reviewRequest}
        rows={rows}
        hasContent={hasContent || Boolean(draft.phone.trim()) || intake.filledFromIntake}
        intakeSource={intake.sourceSection}
        validateStep={validateStep}
        onStepChange={(id) => setValidationStep((v) => validationStepAfterChange(v, id))}
        onBackToStart={backToStart}
        onDismissModals={() => setCancelOpen(false)}
        onStepConfirmed={(stepId) => {
          // 유형 카드의 하위 질문은 확인 행 기준으로 유형 장에 속한다.
          const reviewStepId = stepId === "phone" ? "contact" : typeChildren.some((c) => c.id === stepId) ? "type" : stepId;
          setMarks((prev) => confirmReselect(prev, defs, reviewStepId));
          setReviewKeys((prev) => confirmReselect(prev, defs, reviewStepId));
        }}
        onRegister={() => void register()}
        onCancelRequest={requestCancel}
        cancelRequestNonce={cancelRequestNonce}
        onMethodVisibilityChange={onMethodVisibilityChange}
        jumpTo={jumpTo}
        saving={saving}
        registerLabel={submitLabel}
      />
      <RegistrationCancelModal
        open={cancelOpen}
        onKeep={() => setCancelOpen(false)}
        onConfirm={() => {
          setCancelOpen(false);
          onExit();
        }}
      />
      {intake.modals}
    </>
  );
}
