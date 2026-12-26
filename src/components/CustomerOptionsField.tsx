"use client";

import { useState } from "react";
import { OptionToggle } from "@/components/OptionToggle";
import { PROPERTY_OPTIONS } from "@/lib/constants";
import { CUSTOMER_NEED_TOGGLE } from "@/lib/format";
import { useRegLook } from "@/lib/regLookContext";
import { RegIcon } from "@/components/RegIcons";

export function CustomerOptionsField({
  options,
  guided,
  none = false,
  onNoneChange,
  onChange,
  onConfirm,
}: {
  options: string[];
  guided: boolean;
  /** 부모가 기억하는 `무관` 답. 빈 옵션만으로는 미선택과 구분할 수 없다. */
  none?: boolean;
  onNoneChange?: (none: boolean) => void;
  onChange: (options: string[]) => void;
  /** 무관 선택 시 옵션 없이 바로 다음 질문으로 넘긴다. 필요일 때는 옵션을 고른 뒤 하단 `다음`으로 진행한다. */
  onConfirm?: (options: string[]) => void;
}) {
  const navy = useRegLook();
  const [need, setNeed] = useState<(typeof CUSTOMER_NEED_TOGGLE)[number] | "">("");
  const choice = options.length ? "필요" : need || (none ? "무관" : "");

  return (
    <fieldset className="space-y-2">
      {guided ? (
        <OptionToggle
          label="희망 옵션"
          labelIcon={<RegIcon name="options" />}
          columns={2}
          keepLayout
          value={choice}
          options={CUSTOMER_NEED_TOGGLE}
          onChange={(value) => {
            setNeed(value);
            onNoneChange?.(value === "무관");
            if (value === "무관") {
              onChange([]);
              onConfirm?.([]);
            }
          }}
        />
      ) : (
        <legend data-q-label className="text-[13px] font-semibold text-gray-700">{navy ? <RegIcon name="options" /> : null}희망 옵션</legend>
      )}
      {!guided || choice === "필요" ? (
        <div className={navy ? "flex flex-wrap gap-x-1.5 gap-y-[7px]" : "flex flex-wrap gap-2"}>
          {PROPERTY_OPTIONS.map((option) => {
            const checked = options.includes(option);
            return (
              <button
                key={option}
                type="button"
                aria-pressed={checked}
                data-pick
                data-round="option"
                data-on={checked || undefined}
                className={[
                  "min-h-11 rounded-xl border px-3 text-sm font-semibold",
                  checked ? "border-blue-500 bg-blue-50 text-blue-700" : "border-gray-200 bg-white text-gray-700",
                ].join(" ")}
                onClick={() => onChange(checked ? options.filter((value) => value !== option) : [...options, option])}
              >
                {navy && checked ? <RegIcon name="check" strokeWidth={3} /> : null}
                {option}
              </button>
            );
          })}
        </div>
      ) : null}
    </fieldset>
  );
}
