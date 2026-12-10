"use client";

import { invalidHintClass, invalidLabelClass, idleChoiceClass } from "@/lib/uiInvalid";

/** 모달 없이 선택지를 카드 안에 바로 펼치는 단일 선택 (신규 슬라이드 등록용) */
export function InlineChoice<T extends string>({
  label,
  value,
  options,
  onChange,
  columns = 3,
  invalid,
}: {
  label: string;
  value?: T | "";
  options: readonly T[] | T[];
  onChange: (value: T) => void;
  columns?: 1 | 2 | 3 | 4;
  invalid?: boolean;
}) {
  const grid =
    columns === 1
      ? "grid-cols-1"
      : columns === 2
        ? "grid-cols-2"
        : columns === 4
          ? "grid-cols-4"
          : "grid-cols-3";
  return (
    <div className="space-y-1.5" role="group" aria-label={label}>
      <p
        className={[
          "text-[13px] font-semibold",
          invalid ? invalidLabelClass : "text-gray-600",
        ].join(" ")}
      >
        {label}
        {invalid ? (
          <span className={`ml-1.5 text-xs ${invalidHintClass}`}>입력 필요</span>
        ) : null}
      </p>
      <div className={`grid ${grid} gap-1.5`}>
        {options.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={value === option}
            onClick={() => onChange(option)}
            className={[
              "min-h-[44px] rounded-xl px-2 text-[14px] font-bold",
              "active:scale-95 transition-all duration-150",
              value === option
                ? "border border-transparent bg-[#3182F6] text-white shadow-sm"
                : `${idleChoiceClass} text-gray-700`,
            ].join(" ")}
          >
            {option}
          </button>
        ))}
      </div>
    </div>
  );
}
