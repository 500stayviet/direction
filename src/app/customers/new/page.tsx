"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { DetailHeaderButton } from "@/components/DetailHeaderButton";
import { CustomerForm } from "@/components/CustomerForm";
import { CustomerRegistrationFlow } from "@/components/CustomerRegistrationFlow";
import { BlankFormModal } from "@/components/BlankFormModal";
import { SaveCompleteModal } from "@/components/SaveCompleteModal";
import { getCurrentUser, peekCurrentUser } from "@/lib/auth";
import { touchRecentCustomer, upsertCustomer } from "@/lib/storage";
import type { Customer, User } from "@/lib/types";

/**
 * 단계형 등록 화면 사용 여부.
 * false로 바꾸면 기존 한 화면 폼(CustomerForm)으로 즉시 복구된다.
 */
const USE_STEP_REGISTRATION = true;

export default function NewCustomerPage() {
  const router = useRouter();
  const [cancelNonce, setCancelNonce] = useState(0);
  const [savedOpen, setSavedOpen] = useState(false);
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

  const handleSubmit = async (customer: Customer) => {
    try {
      await upsertCustomer(customer);
      await touchRecentCustomer(customer.id);
      setSavedOpen(true);
    } catch (e) {
      alert(e instanceof Error ? e.message : "고객 저장에 실패했습니다.");
    }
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
        />
      ) : (
        <CustomerForm onSubmit={handleSubmit} submitLabel="고객등록하기" />
      )}
      <BlankFormModal
        open={formOpen}
        kind="customer"
        agent={agent}
        onClose={() => setFormOpen(false)}
      />
      <SaveCompleteModal
        open={savedOpen}
        message="등록이 완료되었습니다"
        onClose={() => {
          setSavedOpen(false);
          router.replace("/customers");
        }}
      />
    </main>
  );
}
