"use client";

import { useState } from "react";
import { Field, Input } from "@/components/ui/Input";
import { formatManReadable } from "@/lib/format";
import { controlStatusClass, requiredStarClass } from "@/lib/uiInvalid";
import { useRegLook } from "@/lib/regLookContext";
import { RegTick } from "@/components/RegIcons";

/** 매매가·보증금 — 입력 후 파란 칸에 억·만원으로 표시 */
export function ManAmountInput({
  label: labelProp,
  value,
  onChange,
  required,
  invalid,
  placeholder,
  hint,
  unitHint,
  zeroMode,
  single = false,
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
  /** 매물의 한 가지 금액 — 새 디자인에서 항목명을 칸 위에 두고, 쓰는 동안 읽기 쉬운 금액을 옆에 보인다 */
  single?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  const explicitZero = zeroMode?.active === true && value === 0;
  const showChip = (value > 0 || explicitZero) && !focused && !invalid;

  // 고객 등록·수정의 범위 금액은 부터·까지를 칸 안에 넣는다. 화면 읽기는 label 감싸기로 같은 이름을 읽는다.
  const navy = useRegLook();
  const tileLabel = navy && !single ? labelProp : "";
  const label = navy && !single ? "" : labelProp;
  const wide = navy && single;
  const inTile = (control: React.ReactNode) =>
    tileLabel ? (
      <div data-amount-tile data-done={showChip || undefined}>
        <span data-amount-label>
          {tileLabel}
          {required ? <span className={requiredStarClass}>*</span> : null}
        </span>
        {control}
      </div>
    ) : (
      control
    );

  if (showChip) {
    return inTile(
      <Field
        label={label}
        required={required}
        invalid={invalid}
        hint={hint}
        unitHint={unitHint}
        done
      >
        <button
          type="button"
          onClick={() => setFocused(true)}
          data-pick
          data-on
          aria-label={tileLabel ? `${tileLabel} ${explicitZero ? "0원" : formatManReadable(value)}` : undefined}
          data-testid={explicitZero ? "deposit-zero-chip" : undefined}
          className={[
            "flex h-[36px] min-h-[36px] w-full items-center justify-center rounded-xl px-3.5 text-[16px]",
            controlStatusClass({ filled: true }),
            "active:scale-95 transition-all duration-150",
          ].join(" ")}
        >
          {explicitZero ? "0원" : formatManReadable(value)}
          {navy ? <RegTick /> : null}
        </button>
      </Field>
    );
  }

  return inTile(
    <Input
      label={label}
      aria-label={tileLabel || undefined}
      required={required}
      invalid={invalid}
      hint={hint}
      unitHint={unitHint}
      labelHint={wide && value > 0 ? formatManReadable(value) : undefined}
      suffix={wide ? "만원" : undefined}
      className={wide ? "!px-11" : undefined}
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
