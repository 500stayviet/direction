"use client";

import { customerShareViewHref, homeShareView } from "@/lib/networkShare";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { RegLook } from "@/components/RegLook";
import { PageHeader } from "@/components/ui/PageHeader";
import { DetailHeaderButton } from "@/components/DetailHeaderButton";
import { CustomerForm } from "@/components/CustomerForm";
import { USE_STEP_REGISTRATION } from "@/lib/registrationFlag";
import { CustomerRegistrationFlow } from "@/components/CustomerRegistrationFlow";
import { BlankFormModal } from "@/components/BlankFormModal";
import { SaveCompleteModal } from "@/components/SaveCompleteModal";
import { RequiredFieldWarnModal } from "@/components/RequiredFieldWarnModal";
import {
  NetworkShareConfirmModal,
  type ShareChoice,
} from "@/components/NetworkShareConfirmModal";
import { useHasTeam } from "@/hooks/useHasTeam";
import { useCustomersList } from "@/hooks/useEntityList";
import { findCustomerBySamePhone } from "@/lib/duplicateEntity";

import { getCurrentUser, peekCurrentUser } from "@/lib/auth";
import { touchRecentCustomer, upsertCustomer } from "@/lib/storage";
import type { Customer, User } from "@/lib/types";
import { leaveRegistration } from "@/lib/registrationHistory";

export default function NewCustomerPage() {
  const router = useRouter();
  const [cancelNonce, setCancelNonce] = useState(0);
  const [methodVisible, setMethodVisible] = useState(true);
  const [savedOpen, setSavedOpen] = useState(false);
  /** 저장된 공유 상태에 맞는 목록 탭 주소 */
  const [savedHref, setSavedHref] = useState("/customers");
  const [saving, setSaving] = useState(false);
  /** 검증을 마친 저장 대기 스냅샷 — 있으면 공유 범위 모달이 열린다. 취소하면 해제하고 초안은 그대로 둔다 */
  const [pending, setPending] = useState<Customer | null>(null);
  const [dupMessage, setDupMessage] = useState("");
  const hasTeam = useHasTeam();
  const { items: customers } = useCustomersList();
  const [formOpen, setFormOpen] = useState(false);
  const [agent, setAgent] = useState<User | null>(() => peekCurrentUser());

  useEffect(() => {
    let cancelled = false;
    void getCurrentUser().then((u) => {
      if (!cancelled) setAgent(u);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  /** 폼·단계형 모두 검증을 마친 고객을 넘긴다. 같은 전화번호면 안내하고 저장 단계로 가지 않는다 */
  const handleSubmit = (customer: Customer) => {
    if (saving || savedOpen || pending) return;
    if (findCustomerBySamePhone(customer.phone, customers, customer.id)) {
      setDupMessage("같은 전화번호로 이미 등록된 고객이 있습니다.");
      return;
    }
    setPending(customer);
  };

  const saveCustomer = async (choice: ShareChoice) => {
    if (saving || !pending) return;
    const saved: Customer = {
      ...pending,
      workspaceShared: hasTeam && choice.workspaceShared,
      networkShared: choice.networkShared,
    };
    setSaving(true);
    try {
      await upsertCustomer(saved); // 저장 뒤에는 저장된 공유 상태에 맞는 탭으로 이동한다
    } catch (e) {
      // 모달과 선택을 유지해 같은 입력으로 재시도할 수 있게 한다
      alert(e instanceof Error ? e.message : "고객 저장에 실패했습니다.");
      setSaving(false);
      return;
    }
    // 최근 고객 기록 실패는 등록 실패로 보지 않는다
    try {
      await touchRecentCustomer(saved.id);
    } catch {
      /* ignore */
    }
    setPending(null);
    setSaving(false);
    setSavedHref(
      customerShareViewHref(
        "/customers",
        homeShareView(saved) === "private" ? "private" : "all"
      )
    );
    setSavedOpen(true);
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
    router.replace("/customers");
  };

  const header = (
      <PageHeader
        title="고객 등록"
        variant="navy"
        onBack={!USE_STEP_REGISTRATION || methodVisible ? goBack : undefined}
        subtitle="방문 일정과 같은 고객 정보로 등록해요"
        right={
          <DetailHeaderButton variant="navy" tone="form" onClick={() => setFormOpen(true)}>
            고객등록 양식
          </DetailHeaderButton>
        }
      />
  );

  return (
    <main>
      {USE_STEP_REGISTRATION ? (
        <CustomerRegistrationFlow
          header={header}
          onSubmit={handleSubmit}
          onExit={() => {
            const fromHome = new URLSearchParams(window.location.search).get("from") === "home";
            leaveRegistration(router, fromHome ? "/" : "/customers");
          }}
          cancelRequestNonce={cancelNonce}
          onMethodVisibilityChange={setMethodVisible}
          submitLabel="고객등록하기"
          hideTeamShare
        />
      ) : (
        <RegLook page>
        {header}
        <CustomerForm
          onSubmit={handleSubmit}
          submitLabel="고객등록하기"
          hideTeamShare
        />
        </RegLook>
      )}
      <RegLook>
      <BlankFormModal
        open={formOpen}
        kind="customer"
        agent={agent}
        onClose={() => setFormOpen(false)}
      />
      <NetworkShareConfirmModal
        open={pending !== null}
        hasTeam={hasTeam}
        saving={saving}
        onClose={() => setPending(null)}
        onConfirm={(choice) => void saveCustomer(choice)}
      />
      <RequiredFieldWarnModal
        open={Boolean(dupMessage)}
        message={dupMessage}
        onClose={() => setDupMessage("")}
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
