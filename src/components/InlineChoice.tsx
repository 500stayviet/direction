"use client";

import { useState, type ReactNode } from "react";
import { controlStatusClass, invalidHintClass, requiredStarClass, invalidLabelClass, idleChoiceClass } from "@/lib/uiInvalid";
import { reselectHint } from "@/lib/choiceHint";
import { useRegLook } from "@/lib/regLookContext";
import { RegTick } from "@/components/RegIcons";

/** 모달 없이 선택지를 카드 안에 바로 펼치는 단일 선택 (신규 슬라이드 등록용) */
export function InlineChoice<T extends string>({
  label,
  value,
  options,
  onChange,
  columns = 3,
  invalid,
  keepOnReselect = false,
  compactSelected = false,
  look,
  labelIcon,
  required = false,
  withReselectHint = false,
}: {
  label: string;
  value?: T | "";
  options: readonly T[] | T[];
  onChange: (value: T) => void;
  columns?: 1 | 2 | 3 | 4;
  invalid?: boolean;
  keepOnReselect?: boolean;
  compactSelected?: boolean;
  /** 고객 등록·수정에서 선택지를 그림 카드로 보여 준다. 다른 화면에서는 무시한다 */
  look?: { tile: "room" | "count"; glyph: (option: T) => ReactNode; tint?: (option: T) => string };
  labelIcon?: ReactNode;
  required?: boolean;
  /** 고른 값을 다시 눌러 바꾸는 방법을 항목명 옆에 적는다 */
  withReselectHint?: boolean;
}) {
  const navy = useRegLook();
  const [expanded, setExpanded] = useState(false);
  const selected = value && options.includes(value) ? value : undefined;
  const collapsed = keepOnReselect && selected !== undefined && !expanded;
  const shown = collapsed ? [selected] : options;
  const grid =
    columns === 1
      ? "grid-cols-1"
      : columns === 2
        ? "grid-cols-2"
        : columns === 4
          ? "grid-cols-4"
          : "grid-cols-3";
  const labelRow = (
      <p
        data-q-label
        className={[
          "text-[13px] font-semibold",
          invalid ? invalidLabelClass : "text-gray-600",
        ].join(" ")}
      >
        {navy ? labelIcon : null}
        {label}
        {required ? <span className={requiredStarClass}>*</span> : null}
        {invalid ? (
          <span className={`ml-1.5 text-xs ${invalidHintClass}`}>입력 필요</span>
        ) : null}
      </p>
  );
  return (
    <div
      className="space-y-1.5"
      role="group"
      aria-label={label}
      data-q
      data-done={selected || undefined}
      data-expanded-choices={compactSelected && !collapsed ? "true" : undefined}
    >
      {withReselectHint && collapsed && !invalid ? (
        <div className="flex items-baseline justify-between gap-2">
          {labelRow}
          <p className="min-w-0 flex-1 text-right text-[12px] font-medium leading-snug text-[#235AAB] [word-break:keep-all]">{reselectHint(label, selected)}</p>
        </div>
      ) : (
        labelRow
      )}
      <div
        className={`grid ${collapsed ? "grid-cols-1" : grid} ${navy && look ? (look.tile === "room" ? "gap-2" : "gap-1.5") : "gap-1.5"}`}
        data-room-grid={!collapsed && look?.tile === "room" ? shown.length : undefined}
      >
        {shown.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={value === option}
            data-pick
            data-on={value === option || undefined}
            data-invalid={invalid || undefined}
            data-tile={look && !collapsed ? look.tile : undefined}
            data-tint={look && !collapsed ? look.tint?.(option) : undefined}
            aria-expanded={keepOnReselect && selected === option ? expanded : undefined}
            onClick={() => {
              if (keepOnReselect && selected === option) {
                setExpanded((open) => !open);
                return;
              }
              setExpanded(false);
              onChange(option);
            }}
            className={[
              "min-h-[44px] rounded-xl px-2 text-[14px] font-bold",
              "active:scale-95 transition-all duration-150",
              collapsed && compactSelected
                ? controlStatusClass({ filled: true })
                : value === option
                ? "border border-transparent bg-[#3182F6] text-white shadow-sm"
                : `${idleChoiceClass} text-gray-700`,
            ].join(" ")}
          >
            {navy && look && (!collapsed || look.tile === "room") ? look.glyph(option) : null}
            {option}
            {navy && value === option ? <RegTick /> : null}
          </button>
        ))}
      </div>
    </div>
  );
}
