"use client";

import { formatPhoneInput } from "@/lib/format";
import { Input } from "@/components/ui/Input";
import { useRegLook } from "@/lib/regLookContext";

interface PhoneInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  hint?: string;
  placeholder?: string;
  invalid?: boolean;
  /** 라벨 우측 안내 (예: 동일 고객 존재) */
  labelRight?: React.ReactNode;
  labelHint?: string;
  unitHint?: string;
  filledVariant?: "field" | "identity" | "plain";
  /** 모바일 키보드 엔터 키 표시(선택) */
  enterKeyHint?: React.InputHTMLAttributes<HTMLInputElement>["enterKeyHint"];
  labelIcon?: React.ReactNode;
}

export function PhoneInput({
  label,
  value,
  onChange,
  required,
  hint,
  placeholder = "010-1234-5678",
  invalid,
  labelRight,
  labelHint,
  unitHint,
  filledVariant = "identity",
  enterKeyHint,
  labelIcon,
}: PhoneInputProps) {
  const navy = useRegLook();
  return (
    <Input
      label={label}
      required={required}
      invalid={invalid}
      filledVariant={filledVariant}
      labelRight={labelRight}
      labelHint={labelHint}
      unitHint={unitHint}
      labelIcon={labelIcon}
      type="tel"
      enterKeyHint={enterKeyHint}
      inputMode="tel"
      // 공통 Input 은 그대로 두고 전화 칸만: 16px(iOS 확대 방지) 유지, 좁은 폭에서 번호 전체가 보이게 좌우 패딩·자간을 줄이고 터치 높이 확보
      className={navy ? "reg-pill tracking-tight" : "!h-[40px] !min-h-[40px] !px-2 tracking-tight"}
      autoComplete="off"
      autoCorrect="off"
      autoCapitalize="off"
      spellCheck={false}
      name="realty-phone"
      data-lpignore="true"
      data-1p-ignore="true"
      value={formatPhoneInput(value)}
      onChange={(e) => onChange(formatPhoneInput(e.target.value))}
      placeholder={placeholder}
      hint={invalid ? undefined : hint || undefined}
    />
  );
}
