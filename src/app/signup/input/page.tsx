"use client";

import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { PhoneInput } from "@/components/PhoneInput";
import { RequiredFieldWarnModal } from "@/components/RequiredFieldWarnModal";
import { registerUser } from "@/lib/auth";
import { clearSignupDraft } from "@/lib/signupDraft";
import { normalizePublicPhone } from "@/lib/publicContact";
import {
  canProceedSignupConsent,
  consumeSignupHandoff,
  resetSignupConsentFlow,
  type SignupConsent,
} from "@/lib/signupConsentFlow";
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

/** 포커스된 입력칸이 (키보드로 줄어든) 가용 화면 밖일 때만 필요한 만큼 스크롤한다 */
function ensureFieldVisible(el: Element | null) {
  if (!(el instanceof HTMLElement)) return;
  const vv = window.visualViewport;
  const top = (vv?.offsetTop ?? 0) + 64;
  const bottom = (vv?.offsetTop ?? 0) + (vv?.height ?? window.innerHeight) - 16;
  const rect = el.getBoundingClientRect();
  if (rect.bottom > bottom) window.scrollBy(0, rect.bottom - bottom);
  else if (rect.top < top) window.scrollBy(0, rect.top - top);
}

export default function SignupInputPage() {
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
  /** 동의 단계에서 인계된 동의(메모리). 없으면 입력 폼을 마운트하지 않고 동의 단계로 되돌린다 */
  const [consent, setConsent] = useState<SignupConsent | null>(null);
  const agreed = consent !== null && canProceedSignupConsent(consent);
  /** 선택 동의(기본 OFF) — 저장·복원하지 않고 매번 직접 선택한다 */
  /** 브라우저 history/BFCache가 되살린 폼 값을 버리기 위해 폼을 재마운트하는 키 */
  const [formKey, setFormKey] = useState(0);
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
  /** 이 마운트가 인계를 소비했음을 식별(Strict Mode effect 재실행에도 유지되는 ref) */
  const ownerId = useRef<string | null>(null);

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
    // 인계가 없으면(직접 URL·새로고침·새 탭) 동의 단계로 되돌린다. 읽기만 하므로 Strict Mode 재실행에도 안전
    if (!ownerId.current) ownerId.current = `signup-input-${Math.random().toString(36).slice(2)}`;
    const handed = consumeSignupHandoff(ownerId.current);
    if (handed && canProceedSignupConsent(handed)) setConsent(handed);
    else router.replace("/signup");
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
        resetSignupConsentFlow();
        setConsent(null);
        router.replace("/signup");
      }
    };
    const onPageHide = () => {
      // 문서를 떠나는 순간 진행 중이던 응답을 무효화하고 동의 상태를 폐기
      formGen.current += 1;
      resetSignupConsentFlow();
    };
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      // 입력 화면을 떠나면 진행 중이던 중복확인·가입 응답을 무효화한다
      formGen.current += 1;
      cancelAnimationFrame(raf);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [router]);

  // 입력칸 포커스·모바일 키보드(visualViewport) 변화 시 현재 칸이 가려지면 최소한만 스크롤
  const formMounted = consent !== null;
  useEffect(() => {
    if (!formMounted) return;
    const form = document.getElementById("signup-form");
    if (!form) return;
    let raf = 0;
    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const active = document.activeElement;
        if (active && form.contains(active) && active instanceof HTMLInputElement) {
          ensureFieldVisible(active);
        }
      });
    };
    const vv = window.visualViewport;
    form.addEventListener("focusin", schedule);
    vv?.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(raf);
      form.removeEventListener("focusin", schedule);
      vv?.removeEventListener("resize", schedule);
    };
  }, [formMounted, formKey]);

  /** Enter: 제출 없이 다음 보이는 입력칸으로 이동, 마지막 칸은 포커스 종료. IME 조합 중에는 가로채지 않는다 */
  const handleFormKeyDown = (e: KeyboardEvent<HTMLFormElement>) => {
    if (e.key !== "Enter") return;
    const target = e.target;
    if (!(target instanceof HTMLInputElement)) return;
    e.preventDefault(); // 입력 중 Enter 로 암묵적 가입 제출 금지
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    const inputs = Array.from(
      e.currentTarget.querySelectorAll<HTMLInputElement>("input")
    ).filter(
      (el) =>
        !el.disabled &&
        !el.readOnly &&
        el.type !== "hidden" &&
        el.offsetParent !== null
    );
    const next = inputs[inputs.indexOf(target) + 1];
    if (next) next.focus();
    else target.blur();
  };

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
      // 공개 동의는 1단계에서 한 번만 받는다. 최종 입력 번호가 유효할 때만 true 로 보낸다(번호가 없으면 비공개로 가입).
      const wantsPublicContact =
        consent?.contactIntent === true && normalizePublicPhone(phone) !== null;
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
      if (gen !== formGen.current) return; // 이미 떠난 흐름의 성공 응답은 화면 이동을 하지 않는다
      clearSignupDraft();
      resetSignupConsentFlow();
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

  // 인계 확인 전에는 입력 폼을 마운트하지 않는다
  if (!consent) return <main className="py-6" aria-busy="true" />;

  return (
    <main className="py-6">
      <div className="mb-1.5 px-1">
        <p className="text-[13px] font-bold text-[#3182F6]">현장동선</p>
        <h1 className="mt-2 text-[28px] font-bold tracking-tight text-gray-900">
          회원가입
        </h1>
        <Link href="/signup" className="mt-1 inline-block py-1 text-[12px] font-semibold text-[#3182F6]">
          동의 단계로 돌아가기 (입력한 내용은 저장되지 않아요)
        </Link>
      </div>

      <form
        key={formKey}
        id="signup-form"
        autoComplete="off"
        noValidate
        onSubmit={handleSubmit}
        onKeyDown={handleFormKeyDown}
        className="space-y-3"
      >
        <Card className="space-y-2.5">
          <div ref={setFieldRef("username")} className="space-y-1.5">
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <Input
                  label="아이디"
                    enterKeyHint="next"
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
                enterKeyHint="next"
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
                enterKeyHint="next"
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
                enterKeyHint="next"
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
              enterKeyHint="next"
            value={shopName}
            onChange={(e) => setShopName(e.target.value)}
            placeholder="예: 천호동"
            hint="「부동산」「공인중개사사무소」가 없으면 저장 시 공인중개사사무소가 붙습니다"
            filledVariant="plain"
          />
          <Input
            label="이름 (선택)"
              enterKeyHint="next"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="홍길동"
            filledVariant="plain"
          />
          <PhoneInput
            label="전화번호 (선택)"
            enterKeyHint={
              SIGNUP_EVENT_SECTION_UNLOCKED && eventOpen ? "next" : "done"
            }
            value={phone}
            onChange={(v) => {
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
                  enterKeyHint="done"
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
        {error && (
          <p className="rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-600">
            {error}
          </p>
        )}
        <Button type="submit" fullWidth size="lg" disabled={loading}>
          {loading ? "가입 중..." : "가입하고 시작하기"}
        </Button>
      </form>

      <RequiredFieldWarnModal
        open={warnOpen}
        message={warnMessage}
        onClose={() => setWarnOpen(false)}
      />
    </main>
  );
}
