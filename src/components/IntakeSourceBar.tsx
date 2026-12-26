"use client";

import { useState } from "react";
import { DeviceConsentModal } from "@/components/DeviceConsentModal";
import { RegIcon, type RegIconName } from "@/components/RegIcons";
import { useRegLook } from "@/lib/regLookContext";
import {
  consentKindForIntake,
  grantDeviceConsent,
  hasValidDeviceConsent,
} from "@/lib/deviceConsent";

export type IntakeMethod = "message" | "talk" | "photo";

function MessageIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v7A2.5 2.5 0 0 1 16.5 16H9l-4 3.2V6.5Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function TalkIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect
        x="9"
        y="3.5"
        width="6"
        height="10"
        rx="3"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <path
        d="M7 11a5 5 0 0 0 10 0M12 16v3.2M8.5 20.5h7"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function PhotoIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect
        x="3.5"
        y="6"
        width="17"
        height="13"
        rx="2.2"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <circle cx="9" cy="11" r="1.6" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M8 19 12.2 13.5a1.2 1.2 0 0 1 1.9 0L20.5 19"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const ITEMS = [
  {
    id: "message" as const,
    label: "메시지로 입력하기",
    hint: "(내용을 작성 / 붙여넣기)",
    Icon: MessageIcon,
  },
  {
    id: "talk" as const,
    label: "마이크로 입력하기",
    hint: "(마이크로 입력)",
    Icon: TalkIcon,
  },
  {
    id: "photo" as const,
    label: "사진으로 입력하기",
    hint: "(사진에서 추출)",
    Icon: PhotoIcon,
  },
];

/** 단계형 등록 첫 화면의 세로 버튼 공통 스타일 (직접 입력 버튼과 같은 너비·높이) */
export const INTAKE_STACK_BUTTON_CLASS =
  "flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl border border-gray-200 bg-white px-5 text-[17px] font-bold text-gray-800 shadow-sm active:scale-95 transition-all duration-150";

/** 고객 등록 첫 화면의 2×2 카드 */
export function IntakeMethodCard({ label, icon, primary = false, tint = "", onClick }: {
  label: string;
  icon: RegIconName;
  primary?: boolean;
  /** 그림 칸 색 */
  tint?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative flex min-h-[122px] min-w-0 flex-col items-start justify-between rounded-[19px] border p-[17px] text-left text-[17px] font-bold tracking-[-0.03em] outline-none transition-transform duration-150 focus-visible:ring-2 focus-visible:ring-[#284C91] focus-visible:ring-offset-2 active:scale-[0.98] max-[345px]:p-3.5 max-[345px]:text-[16px] ${
        primary ? "border-[#214DAD] bg-[#214DAD] text-white" : "border-[#D7E3F0] bg-white text-[#142D49]"
      }`}
    >
      <span className={`flex h-10 w-10 items-center justify-center rounded-[11px] ${primary ? "bg-white/15" : tint}`}>
        <RegIcon name={icon} className="h-[23px] w-[23px]" />
      </span>
      <RegIcon name="chevron" strokeWidth={2.2} className={`absolute right-3 top-[17px] h-4 w-4 ${primary ? "text-white/70" : "text-[#8496AC]"}`} />
      {label}
    </button>
  );
}

const CARD_LOOK: Record<IntakeMethod, { icon: RegIconName; tint: string }> = {
  talk: { icon: "mic", tint: "bg-[#EEEBFF] text-[#6846B4]" },
  message: { icon: "message", tint: "bg-[#EBF2FF] text-[#2354B9]" },
  photo: { icon: "photo", tint: "bg-[#E1F6F2] text-[#097C74]" },
};

const STACK_LABELS: Record<IntakeMethod, string> = {
  message: "메시지로 입력",
  talk: "대화로 입력",
  photo: "사진으로 입력",
};

export function IntakeSourceBar({
  onSelect,
  layout = "grid",
  order,
}: {
  onSelect: (method: IntakeMethod) => void;
  /** stack: 위에서 아래로 같은 크기 버튼 (단계형 등록 첫 화면) */
  layout?: "grid" | "stack";
  /** stack 버튼 표시 순서(미지정 시 기본 순서). 신규 고객 등록: 대화 → 메시지 → 사진 */
  order?: IntakeMethod[];
}) {
  const navy = useRegLook();
  const items =
    layout === "stack" && order
      ? order
          .map((id) => ITEMS.find((item) => item.id === id))
          .filter((item): item is (typeof ITEMS)[number] => Boolean(item))
      : ITEMS;
  const [consentKind, setConsentKind] = useState<
    ReturnType<typeof consentKindForIntake> | null
  >(null);
  const [pendingMethod, setPendingMethod] = useState<"talk" | "photo" | null>(
    null
  );

  const selectAfterConsent = (method: IntakeMethod) => {
    onSelect(method);
  };

  const requestMethod = (method: IntakeMethod) => {
    if (method === "message") {
      selectAfterConsent(method);
      return;
    }
    const kind = consentKindForIntake(method);
    if (hasValidDeviceConsent(kind)) {
      selectAfterConsent(method);
      return;
    }
    setPendingMethod(method);
    setConsentKind(kind);
  };

  return (
    <>
      <div
        className={layout === "stack" ? (navy ? "contents" : "flex flex-col gap-2") : "grid grid-cols-3 gap-2"}
      >
        {items.map((item) =>
          layout === "stack" && navy ? (
            <IntakeMethodCard key={item.id} label={STACK_LABELS[item.id]} {...CARD_LOOK[item.id]} onClick={() => requestMethod(item.id)} />
          ) : layout === "stack" ? (
            <button
              key={item.id}
              type="button"
              onClick={() => requestMethod(item.id)}
              className={INTAKE_STACK_BUTTON_CLASS}
            >
              <item.Icon className="h-[24px] w-[24px] shrink-0 text-[#3182F6]" />
              {STACK_LABELS[item.id]}
            </button>
          ) : (
          <button
            key={item.id}
            type="button"
            onClick={() => requestMethod(item.id)}
            className={`${navy ? "!border-[#CCDBEE] !text-[#142D49] !shadow-none " : ""}flex flex-col items-center rounded-2xl border border-gray-200 bg-white px-1.5 py-2.5 text-[16px] font-bold leading-tight text-gray-800 shadow-sm active:scale-95 transition-all duration-150`}
          >
            {navy ? (
              <span className={`flex h-9 w-9 items-center justify-center rounded-[11px] ${CARD_LOOK[item.id].tint}`}>
                <RegIcon name={CARD_LOOK[item.id].icon} className="h-[21px] w-[21px]" />
              </span>
            ) : (
              <item.Icon className="h-[28px] w-[28px] shrink-0 text-[#3182F6]" />
            )}
            <span className={`mt-1 text-center ${navy ? "text-[15px] tracking-[-0.03em] [text-wrap:balance] [word-break:keep-all]" : ""}`}>{item.label}</span>
            <span className={`mt-0.5 text-center text-[10px] font-medium leading-snug ${navy ? "!text-[11px] tracking-[-0.04em] text-[#52647C]" : "text-gray-400"}`}>
              {item.hint}
            </span>
          </button>
          )
        )}
      </div>
      <DeviceConsentModal
        kind={consentKind}
        onDeny={() => {
          setConsentKind(null);
          setPendingMethod(null);
        }}
        onAllow={() => {
          if (!consentKind || !pendingMethod) return;
          grantDeviceConsent(consentKind);
          const method = pendingMethod;
          setConsentKind(null);
          setPendingMethod(null);
          selectAfterConsent(method);
        }}
      />
    </>
  );
}
