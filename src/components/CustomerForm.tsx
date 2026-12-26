"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Customer, DealType, RoomType } from "@/lib/types";
import { findCustomerBySamePhone } from "@/lib/duplicateEntity";
import {
  getCustomerFieldMessage,
  getMissingCustomerFields,
  type CustomerFieldKey,
} from "@/lib/customerValidation";
import { useCustomersList } from "@/hooks/useEntityList";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { RequiredFieldWarnModal } from "@/components/RequiredFieldWarnModal";
import { StickyActionBar } from "@/components/StickyActionBar";
import {
  buildCustomerFromDraft,
  customerValidationInputFromDraft,
  effectiveCustomerDealType,
} from "@/lib/customerFromDraft";
import { useHasTeam } from "@/hooks/useHasTeam";
import { useIntakeApply } from "@/hooks/useIntakeApply";
import type { IntakeParseResult } from "@/lib/intakeParse";
import {
  applyCustomerDealType,
  applyCustomerRoomType,
  createCustomerFormDraft,
  customerFormHasContent,
  isCustomerLandOrBuilding,
  type CustomerFormDraft,
} from "@/lib/customerFormDraft";
import {
  CustomerFormExtraFields,
  CustomerFormIdentityFields,
  CustomerFormLocationMoveInFields,
  CustomerFormTypeMoneyFields,
} from "@/components/CustomerFormFields";

const FORM_ID = "customer-form";
const NO_MISSING: CustomerFieldKey[] = [];

interface CustomerFormProps {
  initial?: Customer;
  restoreMode?: boolean;
  onSubmit: (customer: Customer) => void;
  submitLabel?: string;
  /** 신규 등록 페이지에서 팀 공유 필드를 숨긴다 (공유 범위는 저장 직전 모달에서 정한다) */
  hideTeamShare?: boolean;
}

export function CustomerForm({
  initial,
  restoreMode = false,
  onSubmit,
  submitLabel = "저장하기",
  hideTeamShare = false,
}: CustomerFormProps) {
  const { items: customers } = useCustomersList();
  const hasTeam = useHasTeam();
  const [draft, setDraft] = useState(() =>
    createCustomerFormDraft(initial, { restore: restoreMode })
  );
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const [validationActive, setValidationActive] = useState(restoreMode);
  const [focusField, setFocusField] = useState<CustomerFieldKey | null>(null);
  const [warnOpen, setWarnOpen] = useState(false);
  const [warnMessage, setWarnMessage] = useState("");
  const fieldRefs = useRef<Partial<Record<CustomerFieldKey, HTMLDivElement | null>>>({});
  const warnTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [phoneNonce, setPhoneNonce] = useState(0);

  const patch = useCallback((next: Partial<CustomerFormDraft>) => {
    setDraft((prev) => ({ ...prev, ...next }));
  }, []);
  const onNameChange = useCallback(
    (name: string) => patch({ name }),
    [patch]
  );
  const onPhoneChange = useCallback(
    (phone: string) => patch({ phone }),
    [patch]
  );

  const handleDealTypeChange = useCallback((next: DealType | "") => {
    setDraft((prev) => applyCustomerDealType(prev, next));
  }, []);

  const applyRoomType = useCallback((next: RoomType) => {
    setDraft((prev) => applyCustomerRoomType(prev, next));
  }, []);

  const resetCustomerDraft = useCallback(() => {
    setDraft(createCustomerFormDraft());
    setValidationActive(false);
  }, []);

  const applyIntakeParsed = useCallback(
    (parsed: IntakeParseResult) => {
      const nextPhone =
        parsed.phone || parsed.tenantPhone || parsed.landlordPhone || "";
      if (nextPhone) setPhoneNonce((n) => n + 1);
      void import("@/lib/intakeParse").then(({ applyIntakeToCustomer }) => {
        setDraft((prev) => applyIntakeToCustomer(prev, parsed, { hasTeam }));
        setValidationActive(true);
      });
    },
    [hasTeam]
  );

  const intake = useIntakeApply({
    kind: "customer",
    hasDraftContent: customerFormHasContent(draft),
    onResetDraft: resetCustomerDraft,
    onApplyParsed: applyIntakeParsed,
    photoErrorClassName: "-mt-1 text-[12px] font-semibold text-red-400",
  });

  const isLandOrBuilding = isCustomerLandOrBuilding(draft.roomType);
  const effectiveDealType: DealType | "" = isLandOrBuilding
    ? "매매"
    : draft.dealType;

  const duplicateCustomer = useMemo(
    () => findCustomerBySamePhone(draft.phone, customers, initial?.id),
    [draft.phone, customers, initial?.id]
  );

  const customerInput = {
    name: draft.name,
    phone: draft.phone,
    roomType: draft.roomType,
    buildingKind: draft.buildingKind,
    roomCount: draft.roomCount,
    dealType: effectiveDealType,
    deposit: draft.deposit,
    depositTo: draft.depositTo,
    depositSingle: draft.depositSingle,
    depositNone: draft.depositNone,
    depositToNone: draft.depositToNone,
    monthlyRent: draft.monthlyRent,
    monthlyRentTo: draft.monthlyRentTo,
    monthlyRentSingle: draft.monthlyRentSingle,
    nonOccupancy: draft.nonOccupancy,
    moveInFrom: draft.moveInFrom,
    moveInTo: draft.moveInTo,
    moveInSingle: draft.moveInSingle,
    parkingType: draft.parkingType,
    loanNeeded: draft.loanNeeded,
    insuranceNeeded: draft.insuranceNeeded,
    elevatorNeeded: draft.elevatorNeeded,
    workspaceShared: draft.workspaceShared,
    requireTeamShare: false,
    preferredGus: draft.preferredGus,
    preferredDongs: draft.preferredDongs,
    bathroomCount: draft.bathroomCount,
    usableArea: draft.usableArea,
    requireArea: true,
  };

  const missingFields = validationActive
    ? getMissingCustomerFields(customerInput)
    : NO_MISSING;
  const isInvalid = useCallback(
    (key: CustomerFieldKey) => missingFields.includes(key),
    [missingFields]
  );

  useEffect(() => {
    if (!validationActive || !focusField) return;
    fieldRefs.current[focusField]?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
  }, [validationActive, focusField]);

  useEffect(() => {
    return () => {
      if (warnTimer.current) clearTimeout(warnTimer.current);
    };
  }, []);

  const setFieldRef = useCallback(
    (key: CustomerFieldKey) => (node: HTMLDivElement | null) => {
      fieldRefs.current[key] = node;
    },
    []
  );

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
    [
      draft.roomType,
      draft.buildingKind,
      draft.roomCount,
      draft.bathroomCount,
      draft.deposit,
      draft.depositTo,
      draft.depositSingle,
      draft.depositNone,
      draft.depositToNone,
      draft.monthlyRent,
      draft.monthlyRentTo,
      draft.monthlyRentSingle,
      draft.landCategory,
      draft.usableArea,
    ]
  );

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const snap = draftRef.current;
    const savedDealType = effectiveCustomerDealType(snap);
    const missing = getMissingCustomerFields(
      customerValidationInputFromDraft(snap, { requireArea: true })
    );
    if (missing.length > 0) {
      const field = missing[0];
      setValidationActive(true);
      setFocusField(field);
      setWarnMessage(getCustomerFieldMessage(field, savedDealType));
      if (warnTimer.current) clearTimeout(warnTimer.current);
      warnTimer.current = setTimeout(() => setWarnOpen(true), 350);
      return;
    }
    const built = buildCustomerFromDraft(snap, { initial, restoreMode });
    if (!built) return;
    setValidationActive(false);
    setWarnOpen(false);
    onSubmit(built);
  };

  return (
    <>
      {intake.overlay}
      <form
        id={FORM_ID}
        noValidate
        onSubmit={handleSubmit}
        className="space-y-2.5 pb-2"
      >
        {intake.sourceSection}
        <Card data-step-card className="space-y-3">
          <CustomerFormIdentityFields
            name={draft.name}
            phone={draft.phone}
            phoneNonce={phoneNonce}
            nameInvalid={isInvalid("name")}
            phoneInvalid={isInvalid("phone")}
            duplicateHint={Boolean(duplicateCustomer)}
            setFieldRef={setFieldRef}
            onNameChange={onNameChange}
            onPhoneChange={onPhoneChange}
          />
        </Card>
        <Card data-step-card className="space-y-3">
          <CustomerFormTypeMoneyFields
            draft={typeMoneyDraft}
            effectiveDealType={effectiveDealType}
            isLandOrBuilding={isLandOrBuilding}
            isInvalid={isInvalid}
            setFieldRef={setFieldRef}
            keepDealOnReselect
            onRoomType={applyRoomType}
            onDealType={handleDealTypeChange}
            onPatch={patch}
          />
        </Card>
        <Card data-step-card className="space-y-3">
          <CustomerFormLocationMoveInFields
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
            setFieldRef={setFieldRef}
            onPreferredChange={patch}
            onPatch={patch}
          />
        </Card>
        <Card data-step-card className="space-y-3">
          <CustomerFormExtraFields
            deposit={draft.deposit}
            depositTo={draft.depositTo}
            roomType={draft.roomType}
            dealType={draft.dealType}
            loanNeeded={draft.loanNeeded}
            insuranceNeeded={draft.insuranceNeeded}
            parkingType={draft.parkingType}
            elevatorNeeded={draft.elevatorNeeded}
            preferredOptions={draft.preferredOptions}
            notes={draft.notes}
            workspaceShared={draft.workspaceShared}
            hasTeam={hasTeam && !hideTeamShare}
            isInvalid={isInvalid}
            setFieldRef={setFieldRef}
            onPatch={patch}
          />
        </Card>
      </form>

      <StickyActionBar aiFloor>
        <Button type="submit" form={FORM_ID} fullWidth size="lg">
          {submitLabel}
        </Button>
      </StickyActionBar>

      <RequiredFieldWarnModal
        open={warnOpen}
        message={warnMessage}
        onClose={() => setWarnOpen(false)}
      />
      {intake.modals}
    </>
  );
}
