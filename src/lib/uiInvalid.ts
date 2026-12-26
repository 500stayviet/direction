/** 필수 미입력 — 입력칸 테두리 */
export const invalidInputClass =
  "border-red-400 bg-red-50/70 focus:border-red-400 focus:ring-red-100";
export const invalidLabelClass = "text-red-500";
export const invalidHintClass = "font-semibold text-red-400";
/** 필수 표시 * — 회원가입·고객·매물 등록 공통, 항상 붉은색 */
export const requiredStarClass = "ml-0.5 text-red-500";

/** `--pick`은 고객 등록·수정(reg-look.css)에서만 남색으로 설정된다. 그 외 화면은 기존 파랑·초록이다. */
/** 탭·포커스 — 검은 테두리 대신 파란 테두리 */
export const inputFocusClass =
  "outline-none focus:outline-none focus-visible:outline-none focus:!border-[color:var(--pick,#3182F6)] focus:!bg-white focus:!text-gray-900 focus:!caret-gray-900 focus:!ring-2 focus:!ring-[color:var(--pick-ring,rgba(49,130,246,0.2))]";

/** 값이 있는 일반 입력칸 — 선택 버튼과 같은 진한 파란, 가운데 */
export const filledInputClass =
  [
    "!border-[color:var(--pick,#3182F6)] !bg-[color:var(--pick,#3182F6)] text-center font-bold !text-white caret-white",
    // 실제 disabled — 같은 important 계층에서 :disabled 특이도로 우선한다(등록 스코프 변수가 있을 때만 회색, 기본은 기존 파랑)
    "disabled:!border-[color:var(--idle-disabled-border,#3182F6)] disabled:!bg-[color:var(--idle-disabled-filled,#3182F6)] disabled:!text-[color:var(--idle-disabled-text,#fff)]",
  ].join(" ");

/** 이름·전화 — 입력되면 파란 칸과 같이 짙은 초록, 가운데 */
export const filledIdentityInputClass =
  [
    "!border-[color:var(--pick,#03B26C)] !bg-[color:var(--pick,#03B26C)] text-center font-bold !text-white caret-white",
    "disabled:!border-[color:var(--idle-disabled-border,#03B26C)] disabled:!bg-[color:var(--idle-disabled-filled,#03B26C)] disabled:!text-[color:var(--idle-disabled-text,#fff)]",
  ].join(" ");

/** 값이 있는 버튼형 칸 (날짜·선택 결과) — 선택된 것처럼 */
export const filledControlClass =
  "border border-[color:var(--pick,#3182F6)] bg-[color:var(--pick,#3182F6)] text-white font-bold";

/**
 * 등록·편집 화면의 활성 미입력/미선택 칸 — 흰색 + 연한 회색 테두리.
 * 공통 컴포넌트는 등록 외 화면에서도 쓰므로 색을 CSS 변수로 열어 두고, 기본값은 기존 회색이다.
 * `registrationSurfaceClass` 를 단 등록 화면 하위에서만 변수가 설정되어 흰색이 된다.
 */
export const registrationSurfaceClass =
  [
    "[--idle-surface:#fff] [--idle-border:var(--color-gray-200)] [--idle-disabled:var(--color-gray-100)]",
    // 실제 disabled — 값이 있어도(파랑·초록 채움 포함) 회색 배경·진한 회색 글자로 명확히, 흐림(opacity) 없이
    "[--idle-disabled-filled:var(--color-gray-200)] [--idle-disabled-border:var(--color-gray-300)] [--idle-disabled-text:var(--color-gray-700)] [--idle-disabled-opacity:1]",
  ].join(" ");

/** 입력칸(Input·TextArea·Select) 미입력 배경 — 등록 하위에서는 흰색, 그 외는 기존 gray-50 */
export const idleSurfaceClass =
  "bg-[color:var(--idle-surface,var(--color-gray-50))] disabled:bg-[color:var(--idle-disabled,var(--color-gray-50))]";

/** 선택 버튼·칩 미선택 배경 + 테두리 — 등록 하위에서는 흰색 + 연한 회색 테두리, 그 외는 기존 gray-100(테두리 투명) */
export const idleChoiceClass =
  "border border-[color:var(--idle-border,transparent)] bg-[color:var(--idle-surface,var(--color-gray-100))]";

export const idleControlClass =
  "border border-gray-200 bg-[color:var(--idle-surface,var(--color-gray-100))] text-gray-700 font-bold";

export const invalidControlClass =
  "border border-red-400 bg-red-50 text-gray-900 font-bold";

export function controlStatusClass(opts: {
  invalid?: boolean;
  filled?: boolean;
}) {
  if (opts.invalid) return invalidControlClass;
  if (opts.filled) return filledControlClass;
  return idleControlClass;
}
