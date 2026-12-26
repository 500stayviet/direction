"use client";

import type { ReactNode } from "react";
import { reselectHint, reselectHintClass } from "@/lib/choiceHint";
import { useRegLook } from "@/lib/regLookContext";
import { RegIcon } from "@/components/RegIcons";
import {
  idleChoiceClass,
  invalidControlClass,
  invalidHintClass,
  invalidLabelClass,
  requiredStarClass,
} from "@/lib/uiInvalid";

interface OptionToggleProps<T extends string> {
  label: string;
  /** 라벨 옆 짧은 안내 */
  hint?: string;
  required?: boolean;
  value?: T | "";
  options: readonly T[] | T[];
  onChange: (value: T | "") => void;
  columns?: 1 | 2 | 3 | 4;
  /** true면 선택 후에도 옵션 위치를 유지 (한 줄만 남기지 않음) */
  keepLayout?: boolean;
  invalid?: boolean;
  disabled?: boolean;
  /** 항목명 앞 그림. 고객 등록·수정에서만 보인다 */
  labelIcon?: ReactNode;
}

export function OptionToggle<T extends string>({
  label,
  hint,
  required,
  value,
  options,
  onChange,
  columns = 3,
  keepLayout = false,
  invalid,
  disabled = false,
  labelIcon,
}: OptionToggleProps<T>) {
  const navy = useRegLook();
  const selected = (value || "") as T | "";
  const canToggleOff = options.length > 1;
  const collapsed = !keepLayout && Boolean(selected) && canToggleOff;
  const shown: T[] =
    collapsed && selected ? [selected] : [...options];

  const gridClass =
    collapsed || shown.length === 1
      ? "flex"
      : columns === 1
        ? "grid grid-cols-1 gap-1.5"
        : columns === 2
          ? "grid grid-cols-2 gap-1.5"
          : columns === 4
            ? "grid grid-cols-4 gap-1.5"
            : "grid grid-cols-3 gap-1.5";

  return (
    <div className="space-y-1" data-q data-done={selected || undefined} data-testid={`option-${label.replace(/\s+/g, "")}`}>
      <div className="flex items-baseline justify-between gap-2">
        <p
          data-q-label
          className={[
            "shrink-0 text-[13px] font-semibold",
            invalid ? invalidLabelClass : "text-gray-600",
          ].join(" ")}
        >
          {navy ? labelIcon : null}
          {label}
          {required && (
            <span className={requiredStarClass}>
              *
            </span>
          )}
        </p>
        {collapsed && selected ? (
          <p className={reselectHintClass}>{reselectHint(label, selected)}</p>
        ) : hint ? (
          <p className="text-[11px] font-medium leading-snug text-gray-400">
            {hint}
          </p>
        ) : null}
      </div>
      {invalid && <p className={`text-xs ${invalidHintClass}`}>미입력</p>}
      <div className={gridClass}>
        {shown.map((option) => {
          const active = selected === option;
          return (
            <button
              key={option}
              type="button"
              disabled={disabled}
              data-pick
              data-round="yesno"
              data-on={active || undefined}
              data-invalid={invalid || undefined}
              aria-pressed={navy ? active : undefined}
              onClick={() => {
                if (disabled) return;
                if (active && canToggleOff) onChange("");
                else onChange(option);
              }}
              className={[
                "relative z-[1] flex min-h-[36px] items-center justify-center rounded-xl text-[15px] font-bold",
                "pointer-events-auto transition-all duration-150",
                disabled
                  ? "cursor-not-allowed opacity-[var(--idle-disabled-opacity,0.5)]"
                  : "active:scale-95",
                collapsed || shown.length === 1 ? "w-full" : "",
                active
                  ? "border border-transparent bg-[#3182F6] text-white shadow-sm disabled:border-[color:var(--idle-disabled-border,transparent)] disabled:bg-[color:var(--idle-disabled-filled,#3182F6)] disabled:text-[color:var(--idle-disabled-text,#fff)]"
                  : invalid
                    ? `${invalidControlClass} disabled:border-[color:var(--idle-disabled-border,var(--color-red-400))] disabled:bg-[color:var(--idle-disabled,var(--color-red-50))]`
                    : `${idleChoiceClass} text-gray-600 disabled:bg-[color:var(--idle-disabled,var(--idle-surface,var(--color-gray-100)))]`,
              ].join(" ")}
            >
              {navy && active ? <RegIcon name={option === "무관" ? "minus" : "check"} strokeWidth={3} /> : null}
              {option}
            </button>
          );
        })}
      </div>
    </div>
  );
}
