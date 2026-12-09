"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { PhoneInput } from "@/components/PhoneInput";
import { StickyActionBar } from "@/components/StickyActionBar";
import { getCurrentUser, updateProfile } from "@/lib/auth";
import type { User } from "@/lib/types";
import { formatPhoneInput } from "@/lib/format";
import { useAuthUserId } from "@/hooks/useAuthUserId";
import {
  digitsOf,
  loadPublicContact,
  savePublicContactConsent,
  savePublicContactPhone,
  type OwnPublicContact,
} from "@/lib/publicContactClient";

export default function AccountEditPage() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [shopName, setShopName] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [passwordHint, setPasswordHint] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // 협력업체 공개 업무 연락처 — 프로필 폼과 독립된 저장(기본 OFF, 로그인 전화번호를 복사하지 않는다)
  const [contact, setContact] = useState<OwnPublicContact | null>(null);
  const [contactPhone, setContactPhone] = useState("");
  const [contactBusy, setContactBusy] = useState(false);
  const [contactError, setContactError] = useState("");
  const [contactNotice, setContactNotice] = useState("");

  // 계정 전환·로그아웃 시 이전 계정의 번호·동의 상태와 늦게 도착한 응답을 버린다
  const authUserId = useAuthUserId();
  const sessionRef = useRef(0);

  const applyContact = (c: OwnPublicContact) => {
    setContact(c);
    setContactPhone(c.phone ? formatPhoneInput(c.phone) : "");
  };

  const reloadContact = async () => {
    const session = sessionRef.current;
    setContactError("");
    setContactBusy(true);
    try {
      const r = await loadPublicContact();
      if (sessionRef.current !== session) return;
      if (r.ok) applyContact(r.contact);
      else setContactError(`${r.message} 다시 불러온 뒤 저장할 수 있어요.`); // 이전 값을 최신처럼 보이지 않는다
    } finally {
      if (sessionRef.current === session) setContactBusy(false);
    }
  };

  useEffect(() => {
    const session = (sessionRef.current += 1);
    setContact(null);
    setContactPhone("");
    setContactError("");
    setContactNotice("");
    setContactBusy(false);
    if (!authUserId) return;
    void (async () => {
      const r = await loadPublicContact();
      if (sessionRef.current !== session) return;
      if (r.ok) applyContact(r.contact);
      else setContactError(`${r.message} 다시 불러온 뒤 저장할 수 있어요.`);
    })();
    return () => {
      sessionRef.current += 1;
    };
  }, [authUserId]);

  const savedDigits = contact?.phone ?? "";
  const inputDigits = digitsOf(contactPhone);
  const phoneDirty = inputDigits !== savedDigits;
  // 켜기: 저장된 번호를 화면에서 확인한 상태(입력값 = 저장값)일 때만. 끄기·삭제는 입력 중에도 가능.
  const canTurnOn = !!contact && !!savedDigits && !phoneDirty && !contactBusy && !contact.consent;
  const canTurnOff = !!contact && contact.consent && !contactBusy;

  const runContact = async (
    action: () => ReturnType<typeof savePublicContactPhone>,
    notice: (next: OwnPublicContact, prev: OwnPublicContact | null) => string
  ) => {
    const session = sessionRef.current;
    setContactError("");
    setContactNotice("");
    setContactBusy(true);
    try {
      const r = await action();
      if (sessionRef.current !== session) return;
      if (!r.ok) {
        // 저장 완료로 표시하지 않는다. 충돌이면 최신 상태로 맞추고 다시 확인하도록 안내한다.
        if (r.conflict && r.contact) applyContact(r.contact);
        setContactError(r.message);
        return;
      }
      const prev = contact;
      applyContact(r.contact);
      setContactNotice(notice(r.contact, prev));
    } finally {
      if (sessionRef.current === session) setContactBusy(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const u = await getCurrentUser();
      if (cancelled) return;
      if (!u) {
        router.replace("/login");
        return;
      }
      setUser(u);
      setShopName(u.shopName === "현장동선" ? "" : u.shopName);
      setName(u.name === u.username ? "" : u.name);
      setPhone(u.phone ?? "");
      setPasswordHint(u.passwordHint ?? "");
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const result = await updateProfile({
        shopName,
        name,
        phone,
        passwordHint,
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      router.replace("/account");
    } finally {
      setLoading(false);
    }
  };

  if (!user) {
    return (
      <main className="py-20 text-center text-gray-500">불러오는 중...</main>
    );
  }

  return (
    <main>
      <PageHeader title="내정보수정" backHref="/account" />

      <form id="account-edit-form" onSubmit={handleSubmit} className="pb-8">
        <Card className="space-y-2.5">
          <p className="rounded-xl bg-[#E8F3FF] px-3 py-2.5 text-[12px] font-medium leading-relaxed text-[#1B64DA]">
            업장명·이름·전화번호는 매물 공유 시 고객에게 안내되는 연락
            정보예요. 아이디는 변경할 수 없습니다.
          </p>
          <Input label="아이디" value={user.username} disabled />
          <Input
            label="업장명"
            value={shopName}
            onChange={(e) => setShopName(e.target.value)}
            placeholder="예: 천호동 (선택)"
            hint="「부동산」「공인중개사사무소」가 없으면 저장 시 공인중개사사무소가 붙습니다"
          />
          <Input
            label="이름"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="홍길동 (선택)"
          />
          <PhoneInput
            label="전화번호"
            value={phone}
            onChange={setPhone}
            hint="선택 입력 · 매물 공유 시 사용"
          />
          <Input
            label="비밀번호 힌트"
            required
            value={passwordHint}
            onChange={(e) => setPasswordHint(e.target.value)}
            placeholder="비밀번호를 떠올릴 힌트"
            autoComplete="off"
          />
          {error ? (
            <p className="text-[13px] font-semibold text-red-500">{error}</p>
          ) : null}
        </Card>
      </form>

      <Card className="mb-24 space-y-2.5" data-testid="public-contact-card">
        <p className="text-[14px] font-bold text-gray-900">협력업체 공개 연락처</p>
        <p className="rounded-xl bg-[#F2F4F6] px-3 py-2.5 text-[12px] font-medium leading-relaxed text-gray-600">
          다른 업체가 매칭 결과에서 전화로 연결할 수 있는 업무용 번호예요. 로그인·등록 전화번호와
          별개이며, 직접 입력하고 동의한 번호만 공개돼요. 기본은 공개하지 않아요. 번호를 바꾸면 공개
          동의가 해제되니 다시 동의해 주세요.
        </p>
        <PhoneInput
          label="업무용 전화번호"
          value={contactPhone}
          onChange={(v) => {
            setContactPhone(v);
            setContactNotice("");
          }}
          hint="공개를 원할 때만 입력하세요"
        />
        <div className="flex gap-2">
          <Button
            type="button"
            fullWidth
            variant="secondary"
            disabled={contactBusy || !contact || !phoneDirty || inputDigits === ""}
            onClick={() =>
              void runContact(
                () => savePublicContactPhone(contactPhone, contact?.version ?? 0),
                (next, prev) =>
                  prev?.consent
                    ? "번호가 바뀌어 공개 동의가 해제됐어요. 다시 동의해 주세요."
                    : next.phone
                      ? "번호를 저장했어요. 공개하려면 아래에서 동의해 주세요."
                      : ""
              )
            }
          >
            번호 저장
          </Button>
          <Button
            type="button"
            fullWidth
            variant="secondary"
            disabled={contactBusy || (!!contact && !savedDigits)}
            onClick={() =>
              void runContact(
                () => savePublicContactPhone(""),
                () => "번호를 삭제했어요. 더 이상 공개되지 않아요."
              )
            }
          >
            번호 삭제
          </Button>
        </div>
        <label className="flex items-center justify-between gap-3 rounded-xl border border-gray-100 px-3 py-3">
          <span className="min-w-0 text-[13px] font-semibold text-gray-800">
            협력업체에 이 번호 공개
            <span className="mt-0.5 block text-[11px] font-medium text-gray-500">
              {!contact
                ? "설정을 불러오지 못했어요"
                : contact.consent
                  ? "공개 중 · 끄면 바로 비공개돼요"
                  : !savedDigits
                    ? "번호를 먼저 저장해 주세요"
                    : phoneDirty
                      ? "변경한 번호를 저장한 뒤 동의할 수 있어요"
                      : "비공개"}
            </span>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={contact?.consent === true}
            aria-label="협력업체에 업무용 번호 공개"
            disabled={!(canTurnOn || canTurnOff)}
            onClick={() =>
              void runContact(
                () =>
                  contact?.consent
                    ? savePublicContactConsent(false)
                    : savePublicContactConsent(true, { phone: savedDigits, version: contact?.version ?? 0 }),
                (next) => (next.consent ? "공개하도록 저장했어요." : "비공개로 바꿨어요.")
              )
            }
            className={[
              "relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-40",
              contact?.consent ? "bg-[#3182F6]" : "bg-gray-300",
            ].join(" ")}
          >
            <span
              className={[
                "absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all",
                contact?.consent ? "left-[22px]" : "left-0.5",
              ].join(" ")}
            />
          </button>
        </label>
        {!contact && !contactBusy && contactError ? (
          <div className="flex gap-2">
            <Button type="button" fullWidth variant="secondary" onClick={() => void reloadContact()}>
              다시 불러오기
            </Button>
            <Button
              type="button"
              fullWidth
              variant="secondary"
              onClick={() =>
                void runContact(
                  () => savePublicContactConsent(false),
                  () => "공개를 중단했어요."
                )
              }
            >
              공개 중단
            </Button>
          </div>
        ) : null}
        {contactError ? (
          <p role="alert" className="text-[13px] font-semibold text-red-500">
            {contactError}
          </p>
        ) : null}
        {contactNotice ? (
          <p role="status" className="text-[12px] font-semibold text-[#1B64DA]">
            {contactNotice}
          </p>
        ) : null}
      </Card>

      <StickyActionBar>
        <Button
          type="submit"
          form="account-edit-form"
          fullWidth
          size="lg"
          disabled={loading}
        >
          {loading ? "저장 중…" : "변경사항 저장"}
        </Button>
      </StickyActionBar>
    </main>
  );
}
