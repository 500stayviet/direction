"use client";

import { formatPhone, toTelHref } from "@/lib/format";

interface PhoneLinkProps {
  phone: string;
  className?: string;
  showIcon?: boolean;
  children?: React.ReactNode;
  onCall?: () => void;
}

export function PhoneLink({
  phone,
  className = "",
  showIcon = true,
  children,
  onCall,
}: PhoneLinkProps) {
  if (!phone) return <span className="text-gray-400">전화번호 미입력</span>;

  return (
    <a
      href={toTelHref(phone)}
      className={[
        "inline-flex items-center gap-1.5 font-semibold text-[#3182F6]",
        "active:scale-95 transition-all duration-150",
        className,
      ].join(" ")}
      onClick={(e) => { e.stopPropagation(); onCall?.(); }}
    >
      {children ?? (
        <>
          {showIcon ? <span aria-hidden>📞</span> : null}
          <span>{formatPhone(phone)}</span>
        </>
      )}
    </a>
  );
}

/** 리스트 카드용: 회색 박스 + 수화기 아이콘 */
export function PhoneHandsetIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="currentColor"
      className={["shrink-0", className].join(" ")}
      aria-hidden
    >
      <path
        fillRule="evenodd"
        d="M2 3.5A1.5 1.5 0 0 1 3.5 2h1.148c.718 0 1.345.438 1.599 1.094l.716 3.223a1.5 1.5 0 0 1-1.052 1.767l-.933.267c-.41.117-.643.555-.48.95a11.542 11.542 0 0 0 6.254 6.254c.395.163.833-.07.95-.48l.267-.933a1.5 1.5 0 0 1 1.767-1.052l3.223.716A1.5 1.5 0 0 1 18 15.352V16.5a1.5 1.5 0 0 1-1.5 1.5H15c-1.149 0-2.263-.15-3.326-.43A13.022 13.022 0 0 1 2.43 8.326 13.019 13.019 0 0 1 2 5V3.5Z"
        clipRule="evenodd"
      />
    </svg>
  );
}

export function PhoneChip({
  phone,
  done = false,
  className = "",
  emptyLabel = "전화번호 미입력",
  emptyClassName = "",
}: {
  phone?: string;
  done?: boolean;
  className?: string;
  emptyLabel?: string;
  emptyClassName?: string;
}) {
  const value = phone?.trim() ?? "";
  if (!value) {
    return (
      <span
        className={[
          "ml-auto shrink-0 text-[13px] font-medium text-gray-400",
          emptyClassName,
        ].join(" ")}
      >
        {emptyLabel}
      </span>
    );
  }

  return (
    <PhoneLink
      phone={value}
      showIcon={false}
      className={[
        "relative z-[1] ml-auto !shrink-0 !gap-0.5 rounded-md border border-gray-200 bg-gray-50 px-1 py-0.5",
        "!text-[18px] !font-bold !leading-none !tracking-[-0.08em] sm:!text-[16px]",
        done ? "!text-gray-400" : "!text-[#2F9E66]",
        className,
      ].join(" ")}
    >
      <PhoneHandsetIcon className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
      <span>{formatPhone(value)}</span>
    </PhoneLink>
  );
}
