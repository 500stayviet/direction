"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Property } from "@/lib/types";
import { createEmptyProperty } from "@/lib/constants";
import { onlyDigits } from "@/lib/format";
import { isPlaceholderAddress } from "@/lib/seoulRegions";
import {
  getFieldErrorMessage,
  type PropertyFieldKey,
} from "@/lib/propertyValidation";
import {
  PROPERTY_DEPENDENCIES,
  propertyMissingFields,
  propertyReviewRows,
  propertySteps,
  rowsForSteps,
  stepFieldsOf,
} from "@/lib/registrationReview";
import {
  buildReviewRows,
  confirmReselect,
  firstBlockedRow,
  firstMissingInStep,
  nextReselectKeys,
  reviewValuesOf,
} from "@/lib/registrationFlow";
import type { IntakeParseResult } from "@/lib/intakeParse";
import { useHasTeam } from "@/hooks/useHasTeam";
import { useIntakeApply } from "@/hooks/useIntakeApply";
import { PropertyEditor, type PropertySlide } from "@/components/PropertyEditor";
import {
  RegistrationCancelModal,
  RegistrationStepper,
} from "@/components/RegistrationStepper";

interface PropertyRegistrationFlowProps {
  property: Property;
  onChange: (property: Property) => void;
  /** 모든 필수 항목과 다시 선택 항목이 정리된 뒤 호출 (중복 확인·저장은 페이지가 맡는다) */
  onRegister: () => void;
  onExit: () => void;
  cancelRequestNonce?: number;
  saving?: boolean;
  registerLabel?: string;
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
  saving = false,
  registerLabel = "매물등록하기",
}: PropertyRegistrationFlowProps) {
  const hasTeam = useHasTeam();
  const [validationActive, setValidationActive] = useState(false);
  const [focusField, setFocusField] = useState<PropertyFieldKey | undefined>();
  const [marks, setMarks] = useState<string[]>([]);
  const [jumpTo, setJumpTo] = useState<{ stepId: string; nonce: number } | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [advance, setAdvance] = useState<{ stepId: string; nonce: number } | null>(null);

  const propertyRef = useRef(property);
  propertyRef.current = property;

  const hasContent = Boolean(
    onlyDigits(property.tenantPhone ?? "").length >= 9 ||
      onlyDigits(property.landlordPhone ?? "").length >= 9 ||
      (property.notes ?? "").trim() ||
      (property.deposit ?? 0) > 0 ||
      (property.roomNo ?? "").trim() ||
      (property.buildingName ?? "").trim() ||
      property.roomType ||
      !isPlaceholderAddress(property.address ?? "")
  );

  const resetDraft = useCallback(() => {
    onChange({ ...createEmptyProperty(), id: propertyRef.current.id });
    setValidationActive(false);
    setMarks([]);
  }, [onChange]);

  const applyIntakeParsed = useCallback(
    (parsed: IntakeParseResult) => {
      void import("@/lib/intakeParse").then(({ applyIntakeToProperty }) => {
        const next = applyIntakeToProperty(propertyRef.current, parsed);
        if (!hasTeam) next.workspaceShared = false;
        onChange(next);
        setValidationActive(true);
      });
    },
    [hasTeam, onChange]
  );

  const intake = useIntakeApply({
    sourceLayout: "stack",
    kind: "property",
    hasDraftContent: hasContent,
    onResetDraft: resetDraft,
    onApplyParsed: applyIntakeParsed,
    sourceClassName: "space-y-1",
  });

  const steps = useMemo(() => propertySteps(property), [property]);
  const stepFields = useMemo(() => stepFieldsOf(steps), [steps]);
  const allDefs = useMemo(() => propertyReviewRows(property), [property]);
  const defs = useMemo(() => rowsForSteps(allDefs, steps), [allDefs, steps]);
  const missing = useMemo(() => propertyMissingFields(property), [property]);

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

  const rows = useMemo(() => buildReviewRows(defs, missing, marks), [defs, missing, marks]);

  const requestCancel = useCallback(() => {
    if (saving) return;
    if (hasContent || intake.filledFromIntake) setCancelOpen(true);
    else onExit();
  }, [saving, hasContent, intake.filledFromIntake, onExit]);

  const lastCancelNonce = useRef(cancelRequestNonce);
  useEffect(() => {
    if (cancelRequestNonce === lastCancelNonce.current) return;
    lastCancelNonce.current = cancelRequestNonce;
    requestCancel();
  }, [cancelRequestNonce, requestCancel]);

  const backToStart = () => {
    resetDraft();
    intake.setFilledFromIntake(false);
  };

  const validateStep = (stepId: string, silent = false): string | null => {
    const first = firstMissingInStep(missing, stepFields, stepId);
    if (!first) return null;
    if (!silent) {
      setValidationActive(true);
      setFocusField(first as PropertyFieldKey);
    }
    return getFieldErrorMessage(first as PropertyFieldKey, property);
  };

  const register = () => {
    if (saving) return;
    const blocked = firstBlockedRow(rows);
    if (blocked) {
      setValidationActive(true);
      setFocusField(
        (missing.find((k) => blocked.fieldKeys.includes(k)) as PropertyFieldKey | undefined) ??
          undefined
      );
      setJumpTo((j) => ({ stepId: blocked.stepId, nonce: (j?.nonce ?? 0) + 1 }));
      return;
    }
    onRegister();
  };

  const stepDefs = steps.map((st) => ({
    id: st.id,
    title: st.title,
    render: () => (
      <PropertyEditor
        slide={st.id as PropertySlide}
        onChoice={(stepId) =>
          setAdvance((a) => ({ stepId, nonce: (a?.nonce ?? 0) + 1 }))
        }
        index={0}
        property={property}
        onChange={onChange}
        showTitle={false}
        showArriveTime={false}
        showTeamShare={false}
        validationActive={validationActive}
        focusField={focusField}
      />
    ),
  }));

  return (
    <>
      {intake.overlay}
      <RegistrationStepper
        steps={stepDefs}
        advanceRequest={advance}
        rows={rows}
        hasContent={hasContent || intake.filledFromIntake}
        intakeSource={intake.sourceSection}
        validateStep={validateStep}
        onBackToStart={backToStart}
        onStepConfirmed={(stepId) =>
          setMarks((prev) => confirmReselect(prev, defs, stepId))
        }
        onRegister={register}
        onCancelRequest={requestCancel}
        jumpTo={jumpTo}
        saving={saving}
        registerLabel={registerLabel}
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
