"use client";

import { useState } from "react";
import { Field, Input } from "@/components/ui/Input";
import { formatManReadable } from "@/lib/format";
import { controlStatusClass } from "@/lib/uiInvalid";

/** 매매가·보증금 — 입력 후 파란 칸에 억·만원으로 표시 */
export function ManAmountInput({
  label,
  value,
  onChange,
  required,
  invalid,
  placeholder,
  hint,
  unitHint,
  zeroMode,
}: {
  label: string;
  value: number;
  /** 두 번째 인자: 월세 보증금 전용(zeroMode)에서 사용자가 숫자 0을 직접 입력했는지. 공란이면 false */
  onChange: (value: number, explicitZero: boolean) => void;
  required?: boolean;
  invalid?: boolean;
  placeholder?: string;
  hint?: string;
  unitHint?: string;
  /**
   * 월세 보증금 전용 — 공란과 명시적 0을 구별한다. active가 true이고 값이 0이면 `0원`으로 표시하며,
   * 다시 눌러 수정할 수 있다.
   */
  zeroMode?: { active: boolean };
}) {
  const [focused, setFocused] = useState(false);
  const explicitZero = zeroMode?.active === true && value === 0;
  const showChip = (value > 0 || explicitZero) && !focused && !invalid;

  if (showChip) {
    return (
      <Field
        label={label}
        required={required}
        invalid={invalid}
        hint={hint}
        unitHint={unitHint}
      >
        <button
          type="button"
          onClick={() => setFocused(true)}
          data-testid={explicitZero ? "deposit-zero-chip" : undefined}
          className={[
            "flex h-[36px] min-h-[36px] w-full items-center justify-center rounded-xl px-3.5 text-[16px]",
            controlStatusClass({ filled: true }),
            "active:scale-95 transition-all duration-150",
          ].join(" ")}
        >
          {explicitZero ? "0원" : formatManReadable(value)}
        </button>
      </Field>
    );
  }

  return (
    <Input
      label={label}
      required={required}
      invalid={invalid}
      hint={hint}
      unitHint={unitHint}
      type="text"
      inputMode="numeric"
      autoFocus={focused}
      value={explicitZero ? "0" : value || ""}
      placeholder={placeholder}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onChange={(e) => {
        const raw = e.target.value.replace(/[^\d]/g, "");
        if (raw === "") {
          onChange(0, false);
          return;
        }
        const n = Number(raw) || 0;
        onChange(n, zeroMode !== undefined && n === 0);
      }}
    />
  );
}
