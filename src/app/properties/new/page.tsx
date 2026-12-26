"use client";

import { homeShareView, listShareViewHref } from "@/lib/networkShare";
import { FormEvent, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { RegLook } from "@/components/RegLook";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { DetailHeaderButton } from "@/components/DetailHeaderButton";
import { StickyActionBar } from "@/components/StickyActionBar";
import { PropertyEditor } from "@/components/PropertyEditor";
import { USE_STEP_REGISTRATION } from "@/lib/registrationFlag";
import { PropertyRegistrationFlow } from "@/components/PropertyRegistrationFlow";
import { BlankFormModal } from "@/components/BlankFormModal";
import { DuplicatePropertyModal } from "@/components/DuplicatePropertyModal";
import { RequiredFieldWarnModal } from "@/components/RequiredFieldWarnModal";
import { SaveCompleteModal } from "@/components/SaveCompleteModal";
import {
  NetworkShareConfirmModal,
  type ShareChoice,
} from "@/components/NetworkShareConfirmModal";

import { useHasTeam } from "@/hooks/useHasTeam";
import { getCurrentUser, peekCurrentUser } from "@/lib/auth";
import { createEmptyProperty } from "@/lib/constants";
import { findRegistrationDuplicate, structuredUnitOf, syncUnitAddress } from "@/lib/duplicateEntity";
import { applyOutingPrefill, takeOutingRegisterPrefill } from "@/lib/outingRegisterOffer";
import { propertyUnitError } from "@/lib/registrationReview";
import {
  getMissingRequiredFields,
  getFieldErrorMessage,
  type PropertyFieldKey,
} from "@/lib/propertyValidation";
import { upsertListedProperty } from "@/lib/storage";
import { usePropertiesList } from "@/hooks/useEntityList";
import type { ListedProperty, PropertyWithUnit, User } from "@/lib/types";
import { leaveRegistration } from "@/lib/registrationHistory";

export default function NewPropertyPage() {
  const router = useRouter();
  const [cancelNonce, setCancelNonce] = useState(0);
  const [methodVisible, setMethodVisible] = useState(true);
  const [saving, setSaving] = useState(false);
  const { items: listed } = usePropertiesList();
  const [property, setProperty] = useState<PropertyWithUnit>(() => createEmptyProperty());
  /** 월세 `보증금 없음` 명시 여부(저장하지 않는 초안 상태) */
  const [noDeposit, setNoDeposit] = useState(false);
  /** 임장 일정에서 넘어온 주소·번호를 채웠으면 true — 첫 질문부터 바로 이어 입력한다 */
  const [prefilled, setPrefilled] = useState(false);
  const [dupOpen, setDupOpen] = useState(false);
  const [validationActive, setValidationActive] = useState(false);
  const [focusField, setFocusField] = useState<PropertyFieldKey | undefined>();
  const [warnOpen, setWarnOpen] = useState(false);
  const [warnMessage, setWarnMessage] = useState("");
  const [savedOpen, setSavedOpen] = useState(false);
  /** 저장된 공유 상태에 맞는 목록 탭 주소 */
  const [savedHref, setSavedHref] = useState("/properties");
  /** 검증을 마친 저장 대기 스냅샷 — 있으면 공유 범위 모달이 열린다. 취소하면 해제하고 초안은 그대로 둔다 */
  const [shareSnapshot, setShareSnapshot] = useState<PropertyWithUnit | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [agent, setAgent] = useState<User | null>(() => peekCurrentUser());
  const hasTeam = useHasTeam();
  const warnTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const offer = takeOutingRegisterPrefill();
    if (!offer) return;
    setProperty((cur) => syncUnitAddress(applyOutingPrefill(cur, offer)));
    setPrefilled(true);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void getCurrentUser().then((u) => {
      if (!cancelled) setAgent(u);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const saveProperty = async (choice: ShareChoice) => {
    if (saving || !shareSnapshot) return;
    const now = new Date().toISOString();
    const saved: ListedProperty = {
      ...shareSnapshot,
      // 토지·건물 전체는 구조 주소를 저장하지 않는다
      unitAddress: structuredUnitOf(shareSnapshot),
      workspaceShared: hasTeam && choice.workspaceShared,
      networkShared: choice.networkShared,
      address: shareSnapshot.address.trim(),
      createdAt: now,
      updatedAt: now,
    };
    setSaving(true);
    try {
      await upsertListedProperty(saved); // 저장 뒤에는 저장된 공유 상태에 맞는 탭으로 이동한다
      setShareSnapshot(null);
      setSavedHref(listShareViewHref("/properties", homeShareView(saved) === "private" ? "private" : "all"));
      setSavedOpen(true);
    } catch (err) {
      // 모달과 선택을 유지해 같은 입력으로 재시도할 수 있게 한다
      alert(err instanceof Error ? err.message : "매물 저장에 실패했습니다.");
    } finally {
      setSaving(false);
    }
  };

  const proceedToSave = () => {
    if (saving || savedOpen) return;
    setShareSnapshot(property);
  };

  /** 단계형 화면: 필수 검증은 확인 화면이 끝냈으므로 중복 확인부터 진행한다. */
  const registerFromSteps = () => {
    if (saving || savedOpen || shareSnapshot) return;
    // 자동 입력으로 건너온 경우에도 구조 주소 누락·동 미확인·충돌이면 저장하지 않는다
    const unitError = propertyUnitError(property);
    if (unitError) {
      setWarnMessage(unitError);
      setWarnOpen(true);
      return;
    }
    if (findRegistrationDuplicate(property, listed)) {
      setDupOpen(true);
      return;
    }
    proceedToSave();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving || savedOpen || shareSnapshot) return;
    const missing = getMissingRequiredFields(property, {
      requireSize: true,
      noDepositConfirmed: noDeposit,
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
    const unitError = propertyUnitError(property);
    if (unitError) {
      setValidationActive(true);
      setWarnMessage(unitError);
      if (warnTimer.current) clearTimeout(warnTimer.current);
      warnTimer.current = setTimeout(() => setWarnOpen(true), 350);
      return;
    }
    setValidationActive(false);
    setWarnOpen(false);
    if (findRegistrationDuplicate(property, listed)) {
      setDupOpen(true);
      return;
    }
    proceedToSave();
  };

  const goBack = () => {
    if (USE_STEP_REGISTRATION) {
      setCancelNonce((n) => n + 1);
      return;
    }
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
      return;
    }
    router.replace("/properties");
  };

  const header = (
      <PageHeader
        title="매물 등록"
        variant="navy"
        onBack={!USE_STEP_REGISTRATION || methodVisible ? goBack : undefined}
        subtitle="방문 일정과 같은 매물 정보로 등록해요"
        right={
          <DetailHeaderButton variant="navy" tone="form" onClick={() => setFormOpen(true)}>
            매물등록 양식
          </DetailHeaderButton>
        }
      />
  );

  return (
    <main>
      {USE_STEP_REGISTRATION ? (
        <PropertyRegistrationFlow
          header={header}
          property={property}
          onChange={setProperty}
          onRegister={registerFromSteps}
          onExit={() => {
            const fromHome = new URLSearchParams(window.location.search).get("from") === "home";
            leaveRegistration(router, fromHome ? "/" : "/properties");
          }}
          cancelRequestNonce={cancelNonce}
          onMethodVisibilityChange={setMethodVisible}
          saving={saving}
          structuredAddress
          autoStart={prefilled}
        />
      ) : (
        <RegLook page>
      {header}
      <form
        id="property-create-form"
        noValidate
        onSubmit={handleSubmit}
        className="space-y-3 pb-2"
      >
        <PropertyEditor
          index={0}
          property={property}
          onChange={setProperty}
          noDeposit={noDeposit}
          onNoDepositChange={setNoDeposit}
          showTitle={false}
          showArriveTime={false}
          showTeamShare={false}
          enableIntake
          validationActive={validationActive}
          focusField={focusField}
          structuredAddress
          registrationSurface
          requireSize
        />
      </form>

      <StickyActionBar aiFloor>
        <Button type="submit" form="property-create-form" fullWidth size="lg">
          매물등록하기
        </Button>
      </StickyActionBar>
        </RegLook>
      )}

      <RegLook>
      <BlankFormModal
        open={formOpen}
        kind="property"
        agent={agent}
        onClose={() => setFormOpen(false)}
      />
      <DuplicatePropertyModal
        open={dupOpen}
        onCancel={() => setDupOpen(false)}
        onConfirm={() => {
          setDupOpen(false);
          proceedToSave();
        }}
      />
      <NetworkShareConfirmModal
        open={shareSnapshot !== null}
        hasTeam={hasTeam}
        saving={saving}
        onClose={() => setShareSnapshot(null)}
        onConfirm={(choice) => void saveProperty(choice)}
      />
      <RequiredFieldWarnModal
        open={warnOpen}
        message={warnMessage}
        onClose={() => setWarnOpen(false)}
      />
      <SaveCompleteModal
        open={savedOpen}
        message="등록이 완료되었습니다"
        onClose={() => {
          setSavedOpen(false);
          leaveRegistration(router, savedHref); // 저장된 공유 상태에 맞는 탭으로 이동
        }}
      />
      </RegLook>
    </main>
  );
}
