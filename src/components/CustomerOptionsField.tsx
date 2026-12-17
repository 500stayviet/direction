"use client";

import { useState } from "react";
import { OptionToggle } from "@/components/OptionToggle";
import { Button } from "@/components/ui/Button";
import { PROPERTY_OPTIONS } from "@/lib/constants";
import { CUSTOMER_NEED_TOGGLE } from "@/lib/format";

export function CustomerOptionsField({
  options,
  guided,
  notNeeded = false,
  onChange,
  onConfirm,
}: {
  options: string[];
  guided: boolean;
  notNeeded?: boolean;
  onChange?: (options: string[]) => void;
  onConfirm?: (options: string[]) => void;
}) {
  const [need, setNeed] = useState<(typeof CUSTOMER_NEED_TOGGLE)[number] | "">("");
  const [selected, setSelected] = useState(options);
  const values = onChange ? options : selected;
  const choice = need || (values.length ? "필요" : notNeeded ? "무관" : "");
  const update = (next: string[]) => {
    if (onChange) onChange(next);
    else setSelected(next);
  };

  return (
    <fieldset className="space-y-2">
      {guided ? (
        <OptionToggle
          label="희망 옵션"
          columns={2}
          keepLayout
          value={choice}
          options={CUSTOMER_NEED_TOGGLE}
          onChange={(value) => {
            setNeed(value);
            if (value === "무관") {
              update([]);
              onConfirm?.([]);
            }
          }}
        />
      ) : (
        <legend className="text-[13px] font-semibold text-gray-700">희망 옵션</legend>
      )}
      {!guided || choice === "필요" ? (
        <div className="flex flex-wrap gap-2">
          {PROPERTY_OPTIONS.map((option) => {
            const checked = values.includes(option);
            return (
              <button
                key={option}
                type="button"
                aria-pressed={checked}
                className={[
                  "min-h-11 rounded-xl border px-3 text-sm font-semibold",
                  checked ? "border-blue-500 bg-blue-50 text-blue-700" : "border-gray-200 bg-white text-gray-700",
                ].join(" ")}
                onClick={() => update(checked ? values.filter((value) => value !== option) : [...values, option])}
              >
                {option}
              </button>
            );
          })}
        </div>
      ) : null}
      {guided && choice === "필요" && onConfirm ? (
        <Button disabled={!values.length} onClick={() => onConfirm(values)}>
          옵션 선택 완료
        </Button>
      ) : null}
    </fieldset>
  );
}
