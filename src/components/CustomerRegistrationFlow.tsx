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
import { needsRoomBathCounts } from "@/lib/constants";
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
  const [jumpTo, setJumpTo] = useState<{ stepId: string; nonce: number; fromReview?: boolean } | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [advance, setAdvance] = useState<{ stepId: string; nonce: number } | null>(null);
  const [reviewRequest, setReviewRequest] = useState<{ nonce: number } | null>(null);

  /** 단일 선택이 확정되면 해당 슬라이드의 자동 진행을 요청한다. */
  const requestAdvance = useCallback((stepId: string) => {
    setAdvance((a) => ({ stepId, nonce: (a?.nonce ?? 0) + 1 }));
  }, []);

  const patch = useCallback(
    (next: Partial<CustomerFormDraft>) => {
      setDraft((prev) => ({ ...prev, ...next }));
      if (next.buildingKind) requestAdvance("type");
    },
    [requestAdvance]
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
    (next: RoomType) => {
      setDraft((prev) => {
        const applied = applyCustomerRoomType(prev, next, {
          clearRentOnLandOrBuilding: true,
        });
        // 신규 입력은 화장실 수를 기본 선택하지 않고 사용자가 고르게 한다.
        return needsRoomBathCounts(next) ? { ...applied, bathroomCount: 0 } : applied;
      });
      // 평형·방 수 등 후속 입력이 있으므로 유형 선택만으로 자동 진행하지 않는다.
    },
    []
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
    (key: CustomerFieldKey) => isStepFieldInvalid(validationStep, stepFields, missing, key),
    [validationStep, missing, stepFields]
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

  const validateStep = (stepId: string, silent = false): string | null => {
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
    // 연락처 누락은 이동을 막지 않는다. 확인 화면에서 안내하고 최종 등록에서 검증한다.
    if (stepId === "contact") return null;
    const first = firstMissingInStep(missing, stepFields, stepId);
    if (!first) return null;
    if (!silent) setValidationStep(stepId);
    return getCustomerFieldMessage(first as CustomerFieldKey, dealForMessage);
  };

  const register = async () => {
    if (saving) return;
    const blocked = firstBlockedRow(rows);
    if (blocked) {
      setValidationStep(blocked.stepId);
      setJumpTo((j) => ({ stepId: blocked.stepId, nonce: (j?.nonce ?? 0) + 1 }));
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

  const renderStep = (id: string) => {
    const common = { setFieldRef: NOOP_REF, onPatch: patch };
    switch (id) {
      case "contact":
        return (
          <CustomerFormIdentityFields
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
            onRoomType={applyRoomType}
            onDealType={handleDealTypeChange}
            keepDealOnReselect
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
            notes={draft.notes}
            workspaceShared={draft.workspaceShared}
            hasTeam={hasTeam && !hideTeamShare}
            isInvalid={isInvalid}
            setFieldRef={NOOP_REF}
            onPatch={patch}
          />
        );
    }
  };

  const stepDefs = steps.map((st) => ({
    id: st.id,
    title: st.title,
    optional: st.id === "contact" || st.id === "memo",
    render: () => renderStep(st.id),
  }));

  return (
    <>
      {intake.overlay}
      <RegistrationStepper
        steps={stepDefs}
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
          setMarks((prev) => confirmReselect(prev, defs, stepId));
          setReviewKeys((prev) => confirmReselect(prev, defs, stepId));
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
