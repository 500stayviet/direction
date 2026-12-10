"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { PhoneInput } from "@/components/PhoneInput";
import { RequiredFieldWarnModal } from "@/components/RequiredFieldWarnModal";
import { StickyActionBar } from "@/components/StickyActionBar";
import { registerUser } from "@/lib/auth";
import { clearSignupDraft } from "@/lib/signupDraft";
import { normalizeUsername } from "@/lib/supabase/email";
import {
  getMissingSignupFields,
  getSignupFieldMessage,
  type SignupFieldKey,
} from "@/lib/signupValidation";

type UsernameCheck =
  | { status: "idle" }
  | { status: "checking" }
  | { status: "ok"; username: string; message: string }
  | { status: "taken"; username: string; message: string }
  | { status: "error"; message: string };

/** false면 「이벤트」접기 헤더만 보이고 펼칠 수 없음 (준비 중) */
const SIGNUP_EVENT_SECTION_UNLOCKED = false;

export default function SignupPage() {
  const router = useRouter();
  const [shopName, setShopName] = useState("");
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [phone, setPhone] = useState("");
  const [passwordHint, setPasswordHint] = useState("");
  const [eventCode, setEventCode] = useState("");
  /** 이벤트 섹션: 기본 닫힘. 준비 중에는 펼침 잠금 */
  const [eventOpen, setEventOpen] = useState(false);
  const [termsAgreed, setTermsAgreed] = useState(false);
  const [privacyAgreed, setPrivacyAgreed] = useState(false);
  const agreed = termsAgreed && privacyAgreed;
  /** 선택 동의(기본 OFF) — 저장·복원하지 않고 매번 직접 선택한다 */
  const [publicContactConsent, setPublicContactConsent] = useState(false);
  /** 브라우저 history/BFCache가 되살린 폼 값을 버리기 위해 폼을 재마운트하는 키 */
  const [formKey, setFormKey] = useState(0);
  const [agreementDetails, setAgreementDetails] = useState<"terms" | "contact" | null>(null);
  const canSharePhone = phone.replace(/\D/g, "").length >= 8;
  const allAgreed = agreed && publicContactConsent;
  const [error, setError] = useState("");
  const [usernameCheck, setUsernameCheck] = useState<UsernameCheck>({
    status: "idle",
  });
  const [loading, setLoading] = useState(false);
  const [validationActive, setValidationActive] = useState(false);
  const [focusField, setFocusField] = useState<SignupFieldKey | null>(null);
  const [warnOpen, setWarnOpen] = useState(false);
  const [warnMessage, setWarnMessage] = useState("");
  const fieldRefs = useRef<
    Partial<Record<SignupFieldKey, HTMLElement | null>>
  >({});
  const warnTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** 폼 초기화(페이지 복귀) 세대 — 이전 세대의 비동기 응답이 초기화된 화면을 바꾸지 못하게 한다 */
  const formGen = useRef(0);

  const setFieldRef =
    (key: SignupFieldKey) => (node: HTMLElement | null) => {
      fieldRefs.current[key] = node;
    };

  const signupInput = {
    username,
    password,
    passwordConfirm,
    passwordHint,
    agreed,
  };
  const missingFields = validationActive
    ? getMissingSignupFields(signupInput)
    : [];
  const isInvalid = (key: SignupFieldKey) =>
    missingFields.includes(key) ||
    (key === "username" &&
      (usernameCheck.status === "taken" || usernameCheck.status === "error"));

  // 입력 초안은 저장·복원하지 않는다. 이전 버전이 남긴 잔존 키만 삭제한다.
  useEffect(() => {
    clearSignupDraft();
    const resetForm = () => {
      formGen.current += 1;
      if (warnTimer.current) clearTimeout(warnTimer.current);
      warnTimer.current = null;
      setLoading(false);
      setWarnMessage("");
      setShopName("");
      setName("");
      setUsername("");
      setPassword("");
      setPasswordConfirm("");
      setPhone("");
      setPasswordHint("");
      setEventCode("");
      setTermsAgreed(false);
      setPrivacyAgreed(false);
      setPublicContactConsent(false);
      setAgreementDetails(null);
      setUsernameCheck({ status: "idle" });
      setError("");
      setValidationActive(false);
      setFocusField(null);
      setWarnOpen(false);
      setFormKey((k) => k + 1);
    };
    // 마운트 직후: 브라우저 폼 복원이 DOM에 남긴 값을 새 DOM으로 교체
    const raf = requestAnimationFrame(() => setFormKey((k) => k + 1));
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        clearSignupDraft();
        resetForm();
      }
    };
    window.addEventListener("pageshow", onPageShow);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);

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

  const showFieldWarn = (field: SignupFieldKey, message: string) => {
    setValidationActive(true);
    setFocusField(field);
    setWarnMessage(message);
    if (warnTimer.current) clearTimeout(warnTimer.current);
    warnTimer.current = setTimeout(() => setWarnOpen(true), 350);
  };

  const onUsernameChange = (value: string) => {
    setUsername(value);
    setUsernameCheck({ status: "idle" });
  };

  const checkUsername = async (): Promise<boolean> => {
    const normalized = normalizeUsername(username);
    if (!normalized) {
      setUsernameCheck({
        status: "error",
        message: "아이디를 입력해 주세요.",
      });
      return false;
    }
    setUsernameCheck({ status: "checking" });
    const gen = formGen.current;
    try {
      const res = await fetch("/api/auth/check-username", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: normalized }),
      });
      const body = (await res.json().catch(() => null)) as {
        available?: boolean;
        username?: string;
        message?: string;
      } | null;
      if (gen !== formGen.current) return false;
      if (!res.ok || !body) {
        setUsernameCheck({
          status: "error",
          message: body?.message || "아이디 확인에 실패했습니다.",
        });
        return false;
      }
      if (body.available) {
        setUsernameCheck({
          status: "ok",
          username: body.username || normalized,
          message: body.message || "사용 가능한 아이디입니다.",
        });
        return true;
      }
      setUsernameCheck({
        status: "taken",
        username: body.username || normalized,
        message: body.message || "이미 사용 중인 아이디입니다.",
      });
      return false;
    } catch {
      if (gen !== formGen.current) return false;
      setUsernameCheck({
        status: "error",
        message: "아이디 확인 중 오류가 발생했습니다.",
      });
      return false;
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    const missing = getMissingSignupFields(signupInput);
    if (missing.length > 0) {
      const field = missing[0];
      showFieldWarn(field, getSignupFieldMessage(field, signupInput));
      return;
    }
    if (publicContactConsent && !canSharePhone) {
      setError("전화번호 공개에 동의하려면 전화번호를 입력하거나 공개 동의를 해제해 주세요.");
      return;
    }

    const normalized = normalizeUsername(username);
    const dupOk =
      usernameCheck.status === "ok" &&
      usernameCheck.username === normalized;
    if (!dupOk) {
      showFieldWarn(
        "username",
        usernameCheck.status === "taken" || usernameCheck.status === "error"
          ? usernameCheck.message
          : "아이디 중복 확인을 완료해 주세요."
      );
      return;
    }
    setValidationActive(false);
    setWarnOpen(false);

    setLoading(true);
    const gen = formGen.current;
    try {
      const wantsPublicContact =
        publicContactConsent && phone.replace(/\D/g, "").length >= 8;
      const result = await registerUser({
        shopName,
        name,
        username,
        password,
        passwordConfirm,
        phone,
        passwordHint,
        publicContactConsent: wantsPublicContact,
        eventCode: SIGNUP_EVENT_SECTION_UNLOCKED
          ? eventCode.trim() || undefined
          : undefined,
      });
      if (!result.ok) {
        if (gen !== formGen.current) return;
        setError(result.message);
        if (/이미 사용|사용할 수 없|삭제된 아이디/i.test(result.message)) {
          setUsernameCheck({
            status: "taken",
            username: normalized,
            message: result.message,
          });
        }
        setLoading(false);
        return;
      }
      clearSignupDraft();
      const params = new URLSearchParams({
        registered: "1",
        username: result.user.username,
      });
      // 선택한 공개 동의가 저장되지 않았으면 가입은 완료로 안내하되 비공개임을 알린다
      if (wantsPublicContact && !result.publicContactSaved) params.set("contact", "off");
      router.replace(`/login?${params.toString()}`);
    } catch {
      if (gen !== formGen.current) return;
      setError("회원가입 요청을 처리하지 못했습니다.");
      setLoading(false);
    }
  };

  const checkHint =
    usernameCheck.status === "ok"
      ? usernameCheck.message
      : usernameCheck.status === "taken" || usernameCheck.status === "error"
        ? usernameCheck.message
        : usernameCheck.status === "checking"
          ? "확인 중…"
          : "";

  const passwordConfirmInvalidRight =
    passwordConfirm && password !== passwordConfirm
      ? "비밀번호와 다릅니다"
      : "필수 입력";

  return (
    <main className="py-6">
      <div className="mb-1.5 px-1">
        <p className="text-[13px] font-bold text-[#3182F6]">현장동선</p>
        <h1 className="mt-2 text-[28px] font-bold tracking-tight text-gray-900">
          회원가입
        </h1>
      </div>

      <form
        key={formKey}
        id="signup-form"
        autoComplete="off"
        noValidate
        onSubmit={handleSubmit}
        className="space-y-3"
      >
        <Card className="space-y-2.5">
          <div ref={setFieldRef("username")} className="space-y-1.5">
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <Input
                  label="아이디"
                  required
                  value={username}
                  onChange={(e) => onUsernameChange(e.target.value)}
                  placeholder="영문·숫자 4자 이상"
                  autoComplete="username"
                  invalid={isInvalid("username")}
                  invalidHighlight="input"
                  invalidLabelRight={
                    missingFields.includes("username") ? "필수 입력" : null
                  }
                  filledVariant="plain"
                  hint=""
                />
              </div>
              <button
                type="button"
                className={[
                  "h-[36px] shrink-0 rounded-xl border border-gray-200 bg-gray-50 px-3",
                  "text-[13px] font-semibold text-gray-700 outline-none",
                  "transition-all duration-150 active:scale-95",
                  "hover:border-[#3182F6] hover:bg-white hover:text-[#3182F6]",
                  "disabled:pointer-events-none disabled:opacity-40",
                ].join(" ")}
                disabled={
                  usernameCheck.status === "checking" ||
                  !normalizeUsername(username)
                }
                onClick={() => void checkUsername()}
              >
                {usernameCheck.status === "checking" ? "확인 중" : "중복확인"}
              </button>
            </div>
            {checkHint ? (
              <p
                className={[
                  "px-0.5 text-xs font-semibold",
                  usernameCheck.status === "ok"
                    ? "text-emerald-600"
                    : usernameCheck.status === "taken" ||
                        usernameCheck.status === "error"
                      ? "text-red-500"
                      : "text-gray-400",
                ].join(" ")}
              >
                {checkHint}
              </p>
            ) : null}
          </div>
          <div ref={setFieldRef("password")}>
            <Input
              label="비밀번호"
              required
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="6자 이상"
              autoComplete="new-password"
              invalid={isInvalid("password")}
              invalidHighlight="input"
              filledVariant="plain"
            />
          </div>
          <div ref={setFieldRef("passwordConfirm")}>
            <Input
              label="비밀번호 확인"
              required
              type="password"
              value={passwordConfirm}
              onChange={(e) => setPasswordConfirm(e.target.value)}
              placeholder="비밀번호 다시 입력"
              autoComplete="new-password"
              invalid={isInvalid("passwordConfirm")}
              invalidHighlight="input"
              invalidLabelRight={passwordConfirmInvalidRight}
              filledVariant="plain"
            />
          </div>
          <div ref={setFieldRef("passwordHint")}>
            <Input
              label="비밀번호 힌트"
              required
              value={passwordHint}
              onChange={(e) => setPasswordHint(e.target.value)}
              placeholder="본인만 알아볼 수 있는 힌트"
              invalid={isInvalid("passwordHint")}
              invalidHighlight="input"
              filledVariant="plain"
              labelRight={
                <span className="text-[11px] font-semibold leading-tight">
                  비밀번호 변경에 사용됩니다 타인과 공유금지
                </span>
              }
            />
          </div>
          <Input
            label="업장명 (선택)"
            value={shopName}
            onChange={(e) => setShopName(e.target.value)}
            placeholder="예: 천호동"
            hint="「부동산」「공인중개사사무소」가 없으면 저장 시 공인중개사사무소가 붙습니다"
            filledVariant="plain"
          />
          <Input
            label="이름 (선택)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="홍길동"
            filledVariant="plain"
          />
          <PhoneInput
            label="전화번호 (선택)"
            value={phone}
            onChange={(v) => {
              // 동의는 체크 당시의 번호에만 해당한다 — 번호를 바꾸면 다시 선택하게 한다
              if (canSharePhone && v.replace(/\D/g, "") !== phone.replace(/\D/g, "")) setPublicContactConsent(false);
              setPhone(v);
            }}
            hint=""
            filledVariant="plain"
          />
          <div className="overflow-hidden rounded-xl border border-dashed border-gray-200 bg-gray-50/80">
            <button
              type="button"
              disabled={!SIGNUP_EVENT_SECTION_UNLOCKED}
              aria-expanded={eventOpen}
              onClick={() => {
                if (!SIGNUP_EVENT_SECTION_UNLOCKED) return;
                setEventOpen((v) => !v);
              }}
              className={[
                "flex w-full items-center justify-between gap-2 px-3 py-3 text-left",
                SIGNUP_EVENT_SECTION_UNLOCKED
                  ? "active:bg-gray-100/80"
                  : "cursor-default opacity-90",
              ].join(" ")}
            >
              <span className="text-[12px] font-bold text-gray-500">
                이벤트
              </span>
              <span className="text-[11px] font-semibold text-gray-400">
                {SIGNUP_EVENT_SECTION_UNLOCKED
                  ? eventOpen
                    ? "접기"
                    : "펼치기"
                  : "준비 중"}
              </span>
            </button>
            {SIGNUP_EVENT_SECTION_UNLOCKED && eventOpen ? (
              <div className="space-y-2 border-t border-dashed border-gray-200 px-3 py-3">
                <Input
                  label="추천인 아이디 · 프로모 코드"
                  value={eventCode}
                  onChange={(e) => setEventCode(e.target.value)}
                  placeholder="추천인 아이디 또는 프로모 코드"
                  hint="둘 중 하나만 입력하면 됩니다"
                  filledVariant="plain"
                />
              </div>
            ) : null}
          </div>
        </Card>
        <Card className="!p-3">
          <div ref={setFieldRef("agreed")} className="space-y-1">
            <h2 className="text-sm font-bold text-gray-900">서비스 이용 동의</h2>
            <label className="flex min-h-9 cursor-pointer items-center gap-2 border-b border-gray-200 text-sm font-bold text-gray-900">
              <input type="checkbox" checked={allAgreed} onChange={(e) => {
                const checked = e.target.checked;
                setTermsAgreed(checked);
                setPrivacyAgreed(checked);
                setPublicContactConsent(checked);
              }} className="h-4 w-4 shrink-0 accent-[#3182F6]" />
              전체 동의
            </label>
            <div className={isInvalid("agreed") && !termsAgreed ? "rounded-lg bg-red-50" : ""}>
              <div className="flex min-h-8 items-center justify-between gap-1">
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-[12px] font-medium leading-snug text-gray-800">
                <input type="checkbox" checked={termsAgreed} onChange={(e) => setTermsAgreed(e.target.checked)} className="h-4 w-4 shrink-0 accent-[#3182F6]" />
                (필수) 이용약관 · 광고 · 면책 안내 동의
              </label>
              <button type="button" aria-expanded={agreementDetails === "terms"} onClick={() => setAgreementDetails(agreementDetails === "terms" ? null : "terms")} className="shrink-0 py-2 text-[12px] font-semibold text-[#3182F6]" aria-label="이용약관 · 광고 · 면책 안내 보기">보기</button>
              </div>
              {agreementDetails === "terms" && <div className="flex flex-wrap gap-x-3 gap-y-1 pb-2 pl-6 text-[12px] font-semibold text-[#3182F6]">
                <Link href="/terms?from=signup&tab=service">이용약관 보기</Link>
                <Link href="/terms?from=signup&tab=ads">광고 안내 보기</Link>
                <Link href="/terms?from=signup&tab=disclaimer">면책 안내 보기</Link>
              </div>}
            </div>
            <div className={`flex min-h-8 items-center justify-between gap-1 ${isInvalid("agreed") && !privacyAgreed ? "rounded-lg bg-red-50" : ""}`}>
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-[12px] font-medium leading-snug text-gray-800">
                <input type="checkbox" checked={privacyAgreed} onChange={(e) => setPrivacyAgreed(e.target.checked)} className="h-4 w-4 shrink-0 accent-[#3182F6]" />
                (필수) 개인정보 수집 및 이용 동의
              </label>
              <Link href="/terms?from=signup&tab=privacy" aria-label="개인정보 안내 보기" className="shrink-0 py-2 text-[12px] font-semibold text-[#3182F6]">보기</Link>
            </div>
            <div>
              <div className="flex min-h-8 items-center justify-between gap-1">
              <label className="flex min-w-0 flex-1 items-center gap-2 text-[12px] font-medium leading-snug text-gray-800">
                <input type="checkbox" checked={publicContactConsent}
                  onChange={(e) => setPublicContactConsent(e.target.checked)} className="h-4 w-4 shrink-0 accent-[#3182F6]" />
                (선택) 협업 상대에게 전화번호 공개
              </label>
              <button type="button" aria-expanded={agreementDetails === "contact"} onClick={() => setAgreementDetails(agreementDetails === "contact" ? null : "contact")} aria-label="전화번호 공개 안내 보기" className="shrink-0 py-2 text-[12px] font-semibold text-[#3182F6]">보기</button>
              </div>
              {publicContactConsent && !canSharePhone && <p className="pl-6 text-[12px] text-gray-600">공개할 전화번호를 입력하거나 동의를 해제해 주세요.</p>}
              {agreementDetails === "contact" && <div className="space-y-1 pb-2 pl-6 text-[12px] leading-relaxed text-gray-600">
                <Link href="/terms?from=signup&tab=privacy" className="font-semibold text-[#3182F6]">제3자 제공 안내 보기</Link>
                <p>실제 협업 매칭 업체와 문의 채팅 상대가 등록 번호로 전화할 수 있어요 (매칭마다 다시 묻지 않아요). 공개하지 않아도 채팅은 쓸 수 있어요.</p>
                <p>기본은 공개하지 않아요. 공개 동의 시 번호 입력이 필요해요. 내정보수정에서 중단·재개할 수 있고, 등록할 번호를 변경하면 다시 선택해야 해요.</p>
              </div>}
            </div>
          </div>
        </Card>
        {error && (
          <p className="rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-600">
            {error}
          </p>
        )}
      </form>

      <StickyActionBar>
        <Button
          type="submit"
          form="signup-form"
          fullWidth
          size="lg"
          disabled={loading}
        >
          {loading ? "가입 중..." : "가입하고 시작하기"}
        </Button>
      </StickyActionBar>

      <RequiredFieldWarnModal
        open={warnOpen}
        message={warnMessage}
        onClose={() => setWarnOpen(false)}
      />
    </main>
  );
}
