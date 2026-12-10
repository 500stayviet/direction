"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { RequiredFieldWarnModal } from "@/components/RequiredFieldWarnModal";
import { clearSignupDraft } from "@/lib/signupDraft";
import {
  allSignupConsent,
  canProceedSignupConsent,
  issueSignupHandoff,
  resetSignupConsentFlow,
  stashSignupConsentForTerms,
  takeSignupConsentRoundTrip,
  type SignupConsent,
} from "@/lib/signupConsentFlow";

/** 회원가입 1단계: 서비스 이용 동의만 받는다. 입력은 /signup/input 에서 받는다. */
export default function SignupConsentPage() {
  const router = useRouter();
  const [termsAgreed, setTermsAgreed] = useState(false);
  const [privacyAgreed, setPrivacyAgreed] = useState(false);
  /** 선택 동의(기본 OFF) — 가입 시 입력하는 등록 전화번호를 협업 상대에게 공개하는 명시적 1회 동의 */
  const [contactIntent, setContactIntent] = useState(false);
  const [agreementDetails, setAgreementDetails] = useState<"terms" | "contact" | null>(null);
  const [warnOpen, setWarnOpen] = useState(false);
  const [navigating, setNavigating] = useState(false);
  const navigatingRef = useRef(false);

  const consent: SignupConsent = {
    terms: termsAgreed,
    privacy: privacyAgreed,
    contactIntent,
  };
  const allAgreed = allSignupConsent(consent);

  useEffect(() => {
    clearSignupDraft();
    // 약관 보기 왕복에서 돌아온 경우에만 체크 상태를 1회 복원한다(그 외에는 모두 OFF)
    const back = takeSignupConsentRoundTrip();
    if (back) {
      setTermsAgreed(back.terms);
      setPrivacyAgreed(back.privacy);
      setContactIntent(back.contactIntent);
    }
    const onPageShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      resetSignupConsentFlow();
      setTermsAgreed(false);
      setPrivacyAgreed(false);
      setContactIntent(false);
      setAgreementDetails(null);
      setWarnOpen(false);
      setNavigating(false);
      navigatingRef.current = false;
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  const rememberForTerms = () => stashSignupConsentForTerms(consent);

  const goNext = () => {
    if (navigatingRef.current) return;
    if (!canProceedSignupConsent(consent)) {
      setWarnOpen(true);
      return;
    }
    if (!issueSignupHandoff(consent)) return;
    navigatingRef.current = true;
    setNavigating(true);
    router.push("/signup/input");
  };

  const linkProps = { onClick: rememberForTerms };

  return (
    <main className="py-6">
      <div className="mb-1.5 px-1">
        <p className="text-[13px] font-bold text-[#3182F6]">현장동선</p>
        <h1 className="mt-2 text-[28px] font-bold tracking-tight text-gray-900">
          회원가입
        </h1>
        <p className="mt-1 text-[13px] text-gray-500">먼저 서비스 이용 동의를 확인해 주세요.</p>
      </div>

      <Card className="!p-3">
        <div className="space-y-1">
          <h2 className="text-sm font-bold text-gray-900">서비스 이용 동의</h2>
          <label className="flex min-h-9 cursor-pointer items-center gap-2 border-b border-gray-200 text-sm font-bold text-gray-900">
            <input
              type="checkbox"
              checked={allAgreed}
              onChange={(e) => {
                const checked = e.target.checked;
                setTermsAgreed(checked);
                setPrivacyAgreed(checked);
                setContactIntent(checked);
              }}
              className="h-4 w-4 shrink-0 accent-[#3182F6]"
            />
            전체 동의
          </label>
          <div>
            <div className="flex min-h-8 items-center justify-between gap-1">
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-[12px] font-medium leading-snug text-gray-800">
                <input type="checkbox" checked={termsAgreed} onChange={(e) => setTermsAgreed(e.target.checked)} className="h-4 w-4 shrink-0 accent-[#3182F6]" />
                (필수) 이용약관 · 광고 · 면책 안내 동의
              </label>
              <button type="button" aria-expanded={agreementDetails === "terms"} onClick={() => setAgreementDetails(agreementDetails === "terms" ? null : "terms")} className="shrink-0 py-2 text-[12px] font-semibold text-[#3182F6]" aria-label="이용약관 · 광고 · 면책 안내 보기">보기</button>
            </div>
            {agreementDetails === "terms" && (
              <div className="flex flex-wrap gap-x-3 gap-y-1 pb-2 pl-6 text-[12px] font-semibold text-[#3182F6]">
                <Link href="/terms?from=signup&tab=service" {...linkProps}>이용약관 보기</Link>
                <Link href="/terms?from=signup&tab=ads" {...linkProps}>광고 안내 보기</Link>
                <Link href="/terms?from=signup&tab=disclaimer" {...linkProps}>면책 안내 보기</Link>
              </div>
            )}
          </div>
          <div className="flex min-h-8 items-center justify-between gap-1">
            <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-[12px] font-medium leading-snug text-gray-800">
              <input type="checkbox" checked={privacyAgreed} onChange={(e) => setPrivacyAgreed(e.target.checked)} className="h-4 w-4 shrink-0 accent-[#3182F6]" />
              (필수) 개인정보 수집 및 이용 동의
            </label>
            <Link href="/terms?from=signup&tab=privacy" aria-label="개인정보 안내 보기" className="shrink-0 py-2 text-[12px] font-semibold text-[#3182F6]" {...linkProps}>보기</Link>
          </div>
          <div>
            <div className="flex min-h-8 items-center justify-between gap-1">
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-[12px] font-medium leading-snug text-gray-800">
                <input type="checkbox" checked={contactIntent} onChange={(e) => setContactIntent(e.target.checked)} className="h-4 w-4 shrink-0 accent-[#3182F6]" />
                (선택) 협업 상대에게 전화번호 공개
              </label>
              <button type="button" aria-expanded={agreementDetails === "contact"} onClick={() => setAgreementDetails(agreementDetails === "contact" ? null : "contact")} aria-label="전화번호 공개 안내 보기" className="shrink-0 py-2 text-[12px] font-semibold text-[#3182F6]">보기</button>
            </div>
            <p className="pl-6 text-[11px] leading-snug text-gray-500">다음 화면에서 입력하는 가입 전화번호에 적용돼요. 번호를 입력하지 않으면 공개되지 않아요.</p>
            {agreementDetails === "contact" && (
              <div className="space-y-1 pb-2 pl-6 text-[12px] leading-relaxed text-gray-600">
                <p><strong>목적·대상:</strong> 실제 외부 협업 매칭 결과에 나타난 업체와 문의 채팅 상대 업체가 전화 연결(협업 연락)을 위해 사용해요 (매칭마다 다시 묻지 않아요).</p>
                <p><strong>제공 항목:</strong> 계정에 등록한 전화번호 하나예요. 고객·임대인 연락처, 이름, 상세 주소는 제공하지 않아요.</p>
                <p><strong>기간·철회:</strong> 동의한 동안 제공되며, 내정보수정에서 언제든 중단·재개할 수 있어요. 가입 후 번호를 바꾸거나 삭제하면 동의가 해제돼요.</p>
                <p><strong>거부해도 괜찮아요:</strong> 동의하지 않아도 가입·채팅 등 다른 기능은 그대로 쓸 수 있고 전화 연결만 제한돼요. 이미 상대가 확인한 번호를 운영자가 회수하는 것은 보장할 수 없어요.</p>
                <Link href="/terms?from=signup&tab=privacy" className="font-semibold text-[#3182F6]" {...linkProps}>제3자 제공 안내 보기</Link>
              </div>
            )}
          </div>
        </div>
      </Card>

      <div className="mt-3">
        <Button type="button" fullWidth size="lg" disabled={navigating} onClick={goNext}>
          다음
        </Button>
      </div>

      <RequiredFieldWarnModal
        open={warnOpen}
        message="필수 약관(이용약관·개인정보 수집)에 동의해 주세요."
        onClose={() => setWarnOpen(false)}
      />
    </main>
  );
}
