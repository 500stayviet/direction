"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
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
import { classifyShareTab, shareTabHref, type ShareTab } from "@/lib/networkShare";
import { getCurrentUser, peekCurrentUser } from "@/lib/auth";
import { touchRecentCustomer, upsertCustomer } from "@/lib/storage";
import type { Customer, User } from "@/lib/types";

export default function NewCustomerPage() {
  const router = useRouter();
  const [cancelNonce, setCancelNonce] = useState(0);
  const [savedOpen, setSavedOpen] = useState(false);
  const [savedTab, setSavedTab] = useState<ShareTab>("private");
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
    let actual: Customer = saved;
    try {
      const list = await upsertCustomer(saved);
      // 요청값이 아닌 실제 DB 반영 상태(반환 목록의 해당 ID)로 이동 탭을 정한다
      actual = list.find((c) => c.id === saved.id) ?? saved;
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
    setSavedTab(classifyShareTab(actual));
    setPending(null);
    setSaving(false);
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

  return (
    <main>
      <PageHeader
        title="고객 등록"
        onBack={goBack}
        subtitle="방문 일정과 같은 고객 정보로 등록해요"
        right={
          <DetailHeaderButton tone="form" onClick={() => setFormOpen(true)}>
            고객등록 양식
          </DetailHeaderButton>
        }
      />
      {USE_STEP_REGISTRATION ? (
        <CustomerRegistrationFlow
          onSubmit={handleSubmit}
          onExit={() => router.replace("/customers")}
          cancelRequestNonce={cancelNonce}
          submitLabel="고객등록하기"
          hideTeamShare
        />
      ) : (
        <CustomerForm
          onSubmit={handleSubmit}
          submitLabel="고객등록하기"
          hideTeamShare
        />
      )}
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
          router.replace(shareTabHref("/customers", savedTab));
        }}
      />
    </main>
  );
}
