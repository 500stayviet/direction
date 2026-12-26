"use client";

import { useState } from "react";
import type { DealType } from "@/lib/types";
import { DEAL_TYPES } from "@/lib/constants";
import { reselectHint, reselectHintClass } from "@/lib/choiceHint";
import { useRegLook } from "@/lib/regLookContext";
import { DealGlyph, RegTick, dealTintName } from "@/components/RegIcons";
import {
  invalidControlClass,
  invalidHintClass,
  invalidLabelClass,
  requiredStarClass, idleChoiceClass,
} from "@/lib/uiInvalid";

interface DealTypeToggleProps {
  label?: string;
  required?: boolean;
  value?: DealType | "";
  onChange: (value: DealType | "") => void;
  invalid?: boolean;
  /** 라벨 옆 예) 안내 */
  hint?: string;
  types?: readonly DealType[];
  /** 신규 등록 전용 — 선택값을 다시 누르면 값을 지우지 않고 선택지만 펼친다 */
  keepOnReselect?: boolean;
}

export function DealTypeToggle({
  label = "거래종류",
  required,
  value,
  onChange,
  invalid,
  types = DEAL_TYPES,
  hint,
  keepOnReselect = false,
}: DealTypeToggleProps) {
  const navy = useRegLook();
  const allowed: DealType[] = types.filter((type) =>
    DEAL_TYPES.includes(type)
  );
  const selected: DealType | "" =
    value && allowed.includes(value) ? value : "";
  const canToggleOff = allowed.length > 1;
  // 신규 등록 전용: 선택된 값을 다시 누르면 지우지 않고 선택지만 펼친다(다른 값을 고를 때까지 보존).
  const [expanded, setExpanded] = useState(false);
  const collapsed = Boolean(selected) && canToggleOff && !(keepOnReselect && expanded);
  const shown: DealType[] =
    collapsed && selected ? [selected] : allowed;

  return (
    <div className={navy ? "space-y-1.5" : "space-y-1"} data-q data-done={selected || undefined} data-testid={`option-${label.replace(/\s+/g, "")}`}>
      <div className="flex items-baseline justify-between gap-2">
        <p
          data-q-label
          className={[
            "shrink-0 text-[13px] font-semibold",
            invalid ? invalidLabelClass : "text-gray-600",
          ].join(" ")}
        >
          {label}
          {required && (
            <span className={requiredStarClass}>
              *
            </span>
          )}
        </p>
          {hint && !collapsed ? (
          <p className="min-w-0 text-right text-[11px] font-medium leading-snug text-gray-400">
            {hint}
          </p>
        ) : collapsed ? (
          <p className={navy ? "min-w-0 flex-1 text-right text-[12px] font-medium leading-snug text-[#235AAB] [word-break:keep-all]" : reselectHintClass}>{reselectHint(label, selected)}</p>
        ) : null}
      </div>
      {invalid && <p className={`text-xs ${invalidHintClass}`}>미입력</p>}
      <div
        className={
          collapsed || shown.length === 1
            ? "flex"
            : navy ? "grid grid-cols-3 gap-2" : "grid grid-cols-3 gap-1.5"
        }
      >
        {shown.map((type: DealType) => {
          const active = selected === type;
          return (
            <button
              key={type}
              type="button"
              data-pick
              data-on={active || undefined}
              data-invalid={invalid || undefined}
              data-tile={collapsed || shown.length === 1 ? undefined : "deal"}
              data-tint={collapsed ? undefined : dealTintName(type)}
              onClick={() => {
                if (keepOnReselect) {
                  if (active && canToggleOff) {
                    setExpanded((open) => !open);
                    return;
                  }
                  setExpanded(false);
                  onChange(type);
                  return;
                }
                if (active && canToggleOff) onChange("");
                else onChange(type);
              }}
              className={[
                "relative z-[1] flex min-h-[36px] items-center justify-center rounded-xl text-[15px] font-bold",
                "pointer-events-auto active:scale-95 transition-all duration-150",
                collapsed || shown.length === 1 ? "w-full" : "",
                active
                  ? "border border-transparent bg-[#3182F6] text-white shadow-sm"
                  : invalid
                    ? invalidControlClass
                    : `${idleChoiceClass} text-gray-600`,
              ].join(" ")}
            >
              {navy ? <DealGlyph deal={type} /> : null}
              {type}
              {navy && active ? <RegTick /> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
