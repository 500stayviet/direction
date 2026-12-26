"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Property } from "@/lib/types";
import {
  createEmptyProperty,
  isBuildingType,
  isLandType,
  isRoomCountFixed,
  isUnitRoomType,
  needsRoomBathCounts,
} from "@/lib/constants";
import { onlyDigits } from "@/lib/format";
import { syncUnitAddress } from "@/lib/duplicateEntity";
import { isPlaceholderAddress } from "@/lib/seoulRegions";
import {
  getFieldErrorMessage,
  type PropertyFieldKey,
} from "@/lib/propertyValidation";
import {
  PROPERTY_DEPENDENCIES,
  propertyAmenities,
  propertyMissingFields,
  propertyReviewRows,
  propertyUnitError,
  UNIT_ADDRESS_FIELD,
  propertySteps,
  rowsForSteps,
  stepFieldsOf,
  type RegistrationStepSpec,
} from "@/lib/registrationReview";
import {
  buildReviewRows,
  confirmReselect,
  firstBlockedRow,
  validationStepAfterChange,
  firstMissingInStep,
  nextReselectKeys,
  reviewValuesOf,
  advanceContactState,
  contactOtherRole,
  clearPropertyForDealCross,
  crossesDealGroup,
  initialContactState,
  type ContactFlowState,
  type OptionsAnswer,
} from "@/lib/registrationFlow";
import { applyPropertyRegistrationIntake } from "@/lib/registrationIntake";
import type { IntakeParseResult } from "@/lib/intakeParse";
import { useHasTeam } from "@/hooks/useHasTeam";
import { useIntakeApply } from "@/hooks/useIntakeApply";
import { PropertyEditor, type PropertySlide, type PropertyTypeQuestion } from "@/components/PropertyEditor";
import { RegLook } from "@/components/RegLook";
import {
  RegistrationCancelModal,
  RegistrationStepper,
} from "@/components/RegistrationStepper";

interface PropertyRegistrationFlowProps {
  header?: ReactNode;
  property: Property;
  onChange: (property: Property) => void;
  /** 모든 필수 항목과 다시 선택 항목이 정리된 뒤 호출 (중복 확인·저장은 페이지가 맡는다) */
  onRegister: () => void;
  onExit: () => void;
  cancelRequestNonce?: number;
  onMethodVisibilityChange?: (visible: boolean) => void;
  saving?: boolean;
  registerLabel?: string;
  /** 구조화 주소(건물명·동·지상/지하·호) 입력 사용 — 신규 매물 페이지에서 활성화 */
  structuredAddress?: boolean;
  visitReview?: { noDeposit: boolean };
  /** 일정에서 넘어온 값을 채운 뒤 첫 질문부터 바로 시작한다. */
  autoStart?: boolean;
}

/** 새 디자인은 매물 등록 화면에만 켠다. 방문일정에서 이어지는 등록은 기존 모양을 유지한다. */
function FlowLook({ navy, page = false, hidden, children }: {
  navy: boolean;
  page?: boolean;
  hidden?: boolean;
  children: ReactNode;
}) {
  if (navy) return <RegLook page={page} hidden={hidden}>{children}</RegLook>;
  return page ? <div hidden={hidden}>{children}</div> : <>{children}</>;
}

type PropertyFlowStep = RegistrationStepSpec & { typeQuestion?: PropertyTypeQuestion };

function isTypeChild(step: PropertyFlowStep): boolean {
  return Boolean(step.typeQuestion && step.typeQuestion !== "roomType");
}

function propertyTypeQuestions(property: Property): PropertyFlowStep[] {
  const room = property.roomType;
  if (isLandType(room)) {
    return [{ id: "landDetails", typeQuestion: "landDetails", title: "토지 정보를 알려주세요", fields: [] }];
  }
  if (isBuildingType(room)) {
    return [{ id: "buildingKind", typeQuestion: "buildingKind", title: "건물 종류는요?", fields: ["buildingKind"] }];
  }
  const questions: PropertyFlowStep[] = [];
  if (room === "원룸" || needsRoomBathCounts(room)) {
    if (room !== "원룸" && !isRoomCountFixed(room)) {
      questions.push({ id: "roomCount", typeQuestion: "roomCount", title: "방은 몇 개인가요?", fields: ["roomCount"] });
    }
    questions.push({
      id: "bathroomCount", typeQuestion: "bathroomCount", title: "화장실은 몇 개인가요?", fields: ["bathroomCount"],
    });
  }
  if (isUnitRoomType(room)) {
    questions.push({ id: "usableArea", typeQuestion: "usableArea", title: "평형은요?", fields: ["usableArea"] });
  }
  return questions;
}

/**
 * 매물 신규 등록 단계형 화면. 입력 칸은 `PropertyEditor`의 `slide` 모드로 재사용한다.
 * 기존 한 화면 폼은 등록 페이지에서 되돌릴 수 있게 유지한다.
 */
export function PropertyRegistrationFlow({
  property,
  onChange,
  onRegister,
  onExit,
  cancelRequestNonce = 0,
  onMethodVisibilityChange,
  header,
  saving = false,
  registerLabel = "매물등록하기",
  structuredAddress = false,
  visitReview,
  autoStart = false,
}: PropertyRegistrationFlowProps) {
  const navy = !visitReview;
  const hasTeam = useHasTeam();
  /** 오류를 표시 중인 단계. "*"는 전체(인테이크 반영 직후), null은 표시 없음 */
  const [validationStep, setValidationStep] = useState<string | null>(null);
  const [focusField, setFocusField] = useState<PropertyFieldKey | undefined>();
  const [marks, setMarks] = useState<string[]>([]);
  const [reviewKeys, setReviewKeys] = useState<string[]>([]);
  const [jumpTo, setJumpTo] = useState<{ stepId: string; nonce: number; rowKey?: string } | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [advance, setAdvance] = useState<{ stepId: string; nonce: number } | null>(null);
  const [reviewRequest, setReviewRequest] = useState<{ nonce: number } | null>(visitReview ? { nonce: 1 } : null);
  /** 월세 `보증금 없음` 명시 여부(저장하지 않는 초안 상태). 초기값 0·공란은 미입력 */
  const [noDeposit, setNoDeposit] = useState(visitReview?.noDeposit ?? false);
  /** 주거용 옵션 `있음/없음` 응답(저장하지 않는 초안 상태) — 슬라이드를 오가도 유지된다 */
  const [optionsAnswer, setOptionsAnswer] = useState<OptionsAnswer>("");

  /** 연락처 질문의 화면 상태(첫 역할·두 번째 칸). 저장 필드는 기존 tenantPhone/landlordPhone */
  const [contactState, setContactState] = useState<ContactFlowState>(() =>
    initialContactState(property.tenantPhone, property.landlordPhone)
  );

  const propertyRef = useRef(property);
  const noDepositRef = useRef(false);
  const contactStateRef = useRef(contactState);
  const openedAddressDetail = useRef<string | null>(null);
  propertyRef.current = property;
  contactStateRef.current = contactState;

  // 미리 채운 번호도 연락처 질문에서 각각 편집할 수 있게 연락처 상태를 맞춘다.
  useEffect(() => {
    if (!autoStart) return;
    setContactState(initialContactState(propertyRef.current.tenantPhone, propertyRef.current.landlordPhone));
  }, [autoStart]);

  const contactTarget = contactState.first && (
    contactState.secondOpen ? contactOtherRole(contactState.first) : contactState.first
  );
  useEffect(() => {
    if (!contactTarget) return;
    const frame = requestAnimationFrame(() => {
      document
        .querySelector(`[data-flow-current="true"] [data-registration-phone="${contactTarget}"]`)
        ?.scrollIntoView({ block: "center", behavior: "smooth" });
    });
    return () => cancelAnimationFrame(frame);
  }, [contactTarget]);

  /**
   * 입력 칸의 변경. 거래가 매매 ↔ 전세·월세로 바뀌면 이전 금액과 임대인/매도인 번호는
   * 새 거래의 값으로 재사용하지 않는다(임차인 번호·주소·추가내용 등 독립 값은 유지).
   */
  const handleEditorChange = useCallback(
    (next: Property) => {
      const prev = propertyRef.current;
      if (!crossesDealGroup(prev.dealType, next.dealType)) {
        onChange(next);
        return;
      }
      setNoDeposit(false);
      setContactState((s) => ({
        first: s.first === "landlord" ? null : s.first,
        secondOpen: false,
      }));
      onChange(clearPropertyForDealCross(prev.dealType, next));
    },
    [onChange]
  );

  const hasContent = Boolean(
    onlyDigits(property.tenantPhone ?? "").length >= 9 ||
      onlyDigits(property.landlordPhone ?? "").length >= 9 ||
      (property.notes ?? "").trim() ||
      (property.deposit ?? 0) > 0 ||
      (property.roomNo ?? "").trim() ||
      (property.buildingName ?? "").trim() ||
      property.dealType ||
      property.roomType ||
      !isPlaceholderAddress(property.address ?? "")
  );

  const resetDraft = useCallback(() => {
    onChange({ ...createEmptyProperty(), id: propertyRef.current.id });
    setValidationStep(null);
    setFocusField(undefined);
    setMarks([]);
    setReviewKeys([]);
    setNoDeposit(false);
    setOptionsAnswer("");
    setContactState({ first: null, secondOpen: false });
    openedAddressDetail.current = null;
  }, [onChange]);

  const applyIntakeParsed = useCallback(
    (parsed: IntakeParseResult, checkKeys?: readonly string[]) => {
      const applied = applyPropertyRegistrationIntake(propertyRef.current, parsed);
      setReviewKeys([...(checkKeys ?? [])]);
      if (!hasTeam) applied.workspaceShared = false;
      // 주소 슬라이드를 거치지 않고 확인 화면으로 가도 구조 주소를 만든다
      const next = structuredAddress ? syncUnitAddress(applied) : applied;
      onChange(next);
      // 메시지·사진으로 들어온 번호도 확인 화면 재수정에서 각각 편집할 수 있게 연락처 상태를 맞춘다
      setContactState(initialContactState(next.tenantPhone, next.landlordPhone));
      // 음성·메시지에서 명시한 옵션만 응답으로 반영한다 — 말하지 않은 옵션은 미확인으로 남아 확인 화면에서 묻는다
      if ((next.options ?? []).length > 0) setOptionsAnswer("있음");
      else if (parsed.optionsNone === true) setOptionsAnswer("없음");
      else setOptionsAnswer("");
      // 명시한 무보증만 확정하고, 양수 보증금이나 월세 외 거래로 바뀌면 해제한다.
      setNoDeposit(
        parsed.depositNone === true
          ? true
          : (next.deposit ?? 0) > 0 || next.dealType !== "월세"
            ? false
            : noDepositRef.current
      );
      setValidationStep("*");
      setReviewRequest((r) => ({ nonce: (r?.nonce ?? 0) + 1 }));
    },
    [hasTeam, onChange, structuredAddress]
  );

  const intake = useIntakeApply({
    sourceLayout: "stack",
    sourceOrder: ["talk", "message", "photo"],
    waitForNext: true,
    reviewOnApply: true,
    kind: "property",
    hasDraftContent: hasContent,
    onResetDraft: resetDraft,
    onApplyParsed: applyIntakeParsed,
    cards: navy,
    sourceClassName: "space-y-1",
    photoErrorClassName: "-mt-1 text-[12px] font-semibold text-red-400",
  });

  const steps = useMemo(() => propertySteps(property), [property]);
  const flowSteps = steps.flatMap<PropertyFlowStep>((step) =>
    step.id === "type"
      ? [{ ...step, typeQuestion: "roomType", fields: ["roomType"] }, ...propertyTypeQuestions(property)]
      : [step]
  );
  const stepFields = useMemo(() => {
    const base = stepFieldsOf(steps);
    // 구조 주소 오류는 주소 슬라이드에서 검증한다
    return structuredAddress && base.address
      ? { ...base, address: [...base.address, UNIT_ADDRESS_FIELD] }
      : base;
  }, [steps, structuredAddress]);
  const flowStepFields = { ...stepFields, ...stepFieldsOf(flowSteps), address: stepFields.address };
  /** 확인 화면 수정: 장 전체 키는 그대로 두고, 최종 등록에서 돌아온 하위 질문은 자기 키만 검사한다. */
  const typeChildSteps = flowSteps.filter(isTypeChild);
  const reviewStepFields = { ...stepFieldsOf(typeChildSteps), ...stepFields };
  noDepositRef.current = noDeposit;
  // 빈 목록의 명시적 `없음`만 확정 — 옵션을 고르면 자동으로 있음이 된다
  const optionsNone =
    optionsAnswer === "없음" && (property.options ?? []).length === 0;
  const allDefs = useMemo(
    () => propertyReviewRows(property, { noDeposit, optionsNone }),
    [property, noDeposit, optionsNone]
  );
  const defs = useMemo(() => rowsForSteps(allDefs, steps), [allDefs, steps]);
  const missing = useMemo(
    () => {
      const fields = propertyMissingFields(property, { noDeposit, optionsNone, requireUnit: structuredAddress });
      if (visitReview && property.hasPartnerAgency && !property.partnerAgency?.name?.trim()) fields.unshift("partnerName");
      return fields;
    },
    [property, noDeposit, optionsNone, structuredAddress, visitReview]
  );

  // 옵션을 묻지 않는 유형(상가·사무실·토지·건물)으로 바뀌면 과거 있음/없음 확정을 버려
  // 주거용으로 돌아왔을 때 이전 응답이 부당하게 유지되지 않게 한다
  const optionsApplicable = propertyAmenities(property).options;
  useEffect(() => {
    if (!optionsApplicable) setOptionsAnswer("");
  }, [optionsApplicable]);

  const valuesSig = JSON.stringify(reviewValuesOf(allDefs));
  const prevValuesRef = useRef<Record<string, string>>(reviewValuesOf(allDefs));
  useEffect(() => {
    const next = JSON.parse(valuesSig) as Record<string, string>;
    setMarks((prev) => {
      const out = nextReselectKeys(prev, prevValuesRef.current, next, PROPERTY_DEPENDENCIES);
      return out.length === prev.length && out.every((k, i) => k === prev[i]) ? prev : out;
    });
    prevValuesRef.current = next;
  }, [valuesSig]);

  const rows = useMemo(() => buildReviewRows(defs, missing, marks, reviewKeys), [defs, missing, marks, reviewKeys]);
  // 직접 입력에서는 화장실을 건너뛰어도 별도로 열린 평형 질문의 누락을 표시한다.
  const flowMissing = isUnitRoomType(property.roomType) && !(Number(property.usableArea) > 0)
    ? [...missing, "usableArea"]
    : missing;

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
    const first = firstMissingInStep(
      fromReview ? missing : flowMissing,
      fromReview ? reviewStepFields : flowStepFields,
      stepId
    );
    if (!first) return null;
    if (!silent) {
      setValidationStep(stepId);
      setFocusField(
        first === UNIT_ADDRESS_FIELD ? undefined : (first as PropertyFieldKey)
      );
    }
    if (first === UNIT_ADDRESS_FIELD) {
      return propertyUnitError(property) ?? "주소의 동·호를 확인해 주세요.";
    }
    return getFieldErrorMessage(first as PropertyFieldKey, property);
  };

  const register = () => {
    if (saving) return;
    const blocked = firstBlockedRow(rows);
    if (blocked) {
      const blockedKey = missing.find((k) => blocked.fieldKeys.includes(k));
      // 유형 행이 막힌 경우 유형 자체가 있으면 실제로 비어 있는 하위 질문으로 돌려보낸다.
      const childStep =
        blocked.stepId === "type" && !missing.includes("roomType")
          ? typeChildSteps.find((st) => st.fields.some((k) => missing.includes(k)))
          : undefined;
      const targetId = childStep?.id ?? blocked.stepId;
      setValidationStep(targetId);
      setFocusField(
        blockedKey && blockedKey !== UNIT_ADDRESS_FIELD
          ? (blockedKey as PropertyFieldKey)
          : undefined
      );
      setJumpTo((j) => ({ stepId: targetId, nonce: (j?.nonce ?? 0) + 1, rowKey: blocked.key }));
      return;
    }
    onRegister();
  };

  const advanceWithinStep = (stepId: string): boolean => {
    const current = propertyRef.current;
    if (stepId === "contact") {
      const next = advanceContactState(contactStateRef.current, {
        tenant: current.tenantPhone,
        landlord: current.landlordPhone,
      });
      if (next.consumed) setContactState(next.state);
      return next.consumed;
    }
    if (stepId === "address" && structuredAddress && current.address !== openedAddressDetail.current &&
        propertyUnitError(current)) {
      const detail = document.querySelector('[data-flow-current="true"] [data-registration-unit-address]');
      if (detail) {
        openedAddressDetail.current = current.address;
        detail.scrollIntoView({ block: "center", behavior: "smooth" });
        return true;
      }
    }
    return false;
  };

  const typeFamilyIds = flowSteps.filter((st) => st.typeQuestion).map((st) => st.id);
  const stepDefs = flowSteps.map((st) => ({
    id: st.id,
    title: st.title,
    // 유형 카드 안의 방·화장실·평형 등은 같은 카드의 하위 질문으로 연다(카드 수·번호는 그대로).
    parentId: isTypeChild(st) ? "type" : undefined,
    compactChoice: st.id === "roomCount" || st.id === "bathroomCount",
    state: st.typeQuestion
      ? (st.typeQuestion === "roomType" ? typeFamilyIds : [st.id]).some((id) => validateStep(id, true))
        ? "required" as const
        : "done" as const
      : undefined,
    optional: (st.id === "contact" && contactState.secondOpen && validateStep(st.id, true) === null) ||
      st.id === "memo" || st.id === "buildingInfo",
    requireComplete: st.id === "contact",
    onNext: () => advanceWithinStep(st.id),
    render: (fromReview = false) => (
      <PropertyEditor
        slide={st.typeQuestion ? "type" : st.id as PropertySlide}
        typeQuestion={fromReview && !isTypeChild(st) ? undefined : st.typeQuestion}
        onChoice={
          fromReview && isTypeChild(st)
            ? undefined
            : () => setAdvance((a) => ({ stepId: st.id, nonce: (a?.nonce ?? 0) + 1 }))
        }
        contactFlow={{ state: contactState, onChange: setContactState }}
        index={0}
        property={property}
        onChange={handleEditorChange}
        noDeposit={noDeposit}
        onNoDepositChange={setNoDeposit}
        optionsAnswer={optionsAnswer}
        onOptionsAnswerChange={setOptionsAnswer}
        showTitle={false}
        showArriveTime={false}
        showTeamShare={false}
        validationActive={validationStep === "*" || validationStep === st.id}
        focusField={focusField}
        requireArea
        structuredAddress={structuredAddress}
        registrationSurface
      />
    ),
  }));

  return (
    <>
      <FlowLook navy={navy}>{intake.overlay}</FlowLook>
      {/* 대화로 입력은 화면 전체를 쓰는 자체 디자인이라 등록 화면 영역 밖에 둔다 */}
      {intake.talkPage}
      <FlowLook navy={navy} page hidden={Boolean(intake.talkPage)}>
      {header}
      <RegistrationStepper
        steps={stepDefs}
        fixedFlowActions
        advanceRequest={advance}
        reviewRequest={reviewRequest}
        autoStart={autoStart}
        rows={rows}
        hasContent={
          hasContent ||
          Boolean(property.tenantPhone?.trim() || property.landlordPhone?.trim() ||
            property.hasPartnerAgency || property.partnerAgency?.name?.trim() ||
            property.partnerAgency?.phone?.trim() || property.partnerAgency?.dong?.trim()) ||
          intake.filledFromIntake
        }
        intakeSource={intake.sourceSection}
        validateStep={validateStep}
        onStepChange={(id) => {
          // 검증한 단계가 아닌 장으로 옮기면 오류·포커스를 정리한다.
          if (validationStepAfterChange(validationStep, id) === null) {
            setValidationStep(null);
            setFocusField(undefined);
          }
        }}
        onBackToStart={backToStart}
        onDismissModals={() => setCancelOpen(false)}
        onStepConfirmed={(stepId, fromReview) => {
          const typeQuestion = flowSteps.find((step) => step.id === stepId)?.typeQuestion;
          const confirmedRows = !fromReview && typeQuestion
            ? defs.filter((row) => row.key === (typeQuestion === "usableArea" ? "usableArea" : "roomType"))
            : defs;
          const reviewStepId = typeQuestion ? "type" : stepId;
          setMarks((prev) => confirmReselect(prev, confirmedRows, reviewStepId));
          setReviewKeys((prev) => confirmReselect(prev, confirmedRows, reviewStepId));
        }}
        onRegister={register}
        onCancelRequest={requestCancel}
        cancelRequestNonce={cancelRequestNonce}
        onMethodVisibilityChange={onMethodVisibilityChange}
        jumpTo={jumpTo}
        saving={saving}
        registerLabel={registerLabel}
        registerIcon="company"
      />
      </FlowLook>
      <FlowLook navy={navy}>
      <RegistrationCancelModal
        open={cancelOpen}
        onKeep={() => setCancelOpen(false)}
        onConfirm={() => {
          setCancelOpen(false);
          onExit();
        }}
      />
      {intake.modals}
      </FlowLook>
    </>
  );
}
