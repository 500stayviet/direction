/**
 * 신규 등록(고객·매물) 단계형 화면의 공통 순수 로직.
 * 확인 화면 행 상태, 단계 번호, 앞 항목 변경에 따른 `다시 선택 필요` 표시를 다룬다.
 */

export type ReviewStatus = "filled" | "required" | "optional" | "reselect" | "check";

export interface ReviewRowDef {
  key: string;
  label: string;
  /** 행을 눌렀을 때 이동할 입력 슬라이드 */
  stepId: string;
  /** 표시용 값. 비어 있으면 미입력 */
  value: string;
  /** 이 행의 필수 검증 키 (검증에서 빠진 키가 있으면 `입력 필요`) */
  fieldKeys: readonly string[];
}

export interface ReviewRow extends ReviewRowDef {
  status: ReviewStatus;
}

/** 앞 항목(key)이 바뀌면 다시 확인해야 하는 뒤 항목(value) 목록 */
export type DependencyMap = Record<string, readonly string[]>;

export function buildReviewRows(
  defs: readonly ReviewRowDef[],
  missing: readonly string[],
  reselect: readonly string[],
  reviewKeys: readonly string[] = []
): ReviewRow[] {
  return defs.map((def) => {
    const hasValue = def.value.trim() !== "";
    let status: ReviewStatus;
    if (def.fieldKeys.some((k) => missing.includes(k))) status = "required";
    else if (reviewKeys.includes(def.key)) status = "check";
    else if (hasValue && reselect.includes(def.key)) status = "reselect";
    else status = hasValue ? "filled" : "optional";
    return { ...def, status };
  });
}

/** 필수 미입력 또는 다시 선택 필요 행이 있으면 등록할 수 없다. */
export function firstBlockedRow(rows: readonly ReviewRow[]): ReviewRow | null {
  return (
    rows.find((r) => r.status === "required") ??
    rows.find((r) => r.status === "check") ??
    rows.find((r) => r.status === "reselect") ??
    null
  );
}

export function canRegister(rows: readonly ReviewRow[]): boolean {
  return firstBlockedRow(rows) === null;
}

/** 입력 단계 번호. 입력 방법·확인 화면은 번호에서 제외하므로 null. */
export function stepCounter(
  stepIds: readonly string[],
  currentId: string
): { current: number; total: number } | null {
  const i = stepIds.indexOf(currentId);
  if (i < 0) return null;
  return { current: i + 1, total: stepIds.length };
}

/** 검증 키 → 해당 입력 슬라이드 id. 매핑이 없으면 null. */
export function stepOfField(
  field: string,
  stepFields: Record<string, readonly string[]>
): string | null {
  for (const [stepId, fields] of Object.entries(stepFields)) {
    if (fields.includes(field)) return stepId;
  }
  return null;
}

/** 현재 슬라이드에서 막히는 첫 필수 키. 없으면 null. */
export function firstMissingInStep(
  missing: readonly string[],
  stepFields: Record<string, readonly string[]>,
  stepId: string
): string | null {
  const own = stepFields[stepId] ?? [];
  return missing.find((k) => own.includes(k)) ?? null;
}

/**
 * 값이 바뀐 항목의 의존 항목에 `다시 선택 필요`를 표시한다.
 * - 값이 직접 바뀐 항목은 사용자가 다시 선택한 것이므로 이전 표시를 해제한다.
 *   단, 같은 변경으로 이전 값이 변형된 의존 항목은 다시 표시한다.
 * - 의존 항목이 비어 있으면 이미 입력 필요이므로 표시하지 않는다.
 */
export function nextReselectKeys(
  prevMarks: readonly string[],
  prevValues: Record<string, string>,
  nextValues: Record<string, string>,
  deps: DependencyMap
): string[] {
  const keys = Object.keys(nextValues);
  const changed = keys.filter((k) => (prevValues[k] ?? "") !== nextValues[k]);
  if (changed.length === 0) return [...prevMarks];
  const marks = new Set(prevMarks.filter((k) => !changed.includes(k)));
  for (const key of changed) {
    for (const dep of deps[key] ?? []) {
      if ((nextValues[dep] ?? "").trim() === "") continue;
      // 같은 변경에서 값이 새로 채워진 항목(이전 값 없음)은 사용자가 입력한 것으로 본다.
      // 이전 값이 있었다면 앞 항목 변경의 부수 효과이므로 다시 확인하게 한다.
      if (changed.includes(dep) && (prevValues[dep] ?? "").trim() === "") continue;
      marks.add(dep);
    }
  }
  return [...marks];
}

/** 사용자가 해당 슬라이드를 확인하고 넘어가면 그 슬라이드 행들의 표시를 해제한다. */
export function confirmReselect(
  marks: readonly string[],
  rows: readonly ReviewRowDef[],
  stepId: string
): string[] {
  const confirmed = rows.filter((r) => r.stepId === stepId).map((r) => r.key);
  return marks.filter((k) => !confirmed.includes(k));
}

export function reviewValuesOf(
  rows: readonly ReviewRowDef[]
): Record<string, string> {
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

/* ───────── 조건 장의 순차 표시 ───────── */

export type ConditionId = "loan" | "insurance" | "parking" | "elevator" | "options";

export interface ConditionSpec {
  id: ConditionId;
  /** 필수 항목은 값을 고른 뒤에야 다음 질문이 열린다. 선택 항목은 비워도 다음 질문을 연다. */
  required: boolean;
}

/**
 * 같은 장 안에서 현재 보여줄 질문. 첫 질문은 항상 보이고,
 * 앞선 필수 질문을 모두 마쳐야 다음 질문이 아래에 나타난다.
 * 이미 입력된 값은 유지되므로 filled인 질문은 계속 열려 있다.
 */
export function visibleConditions(
  specs: readonly ConditionSpec[],
  filled: Partial<Record<ConditionId, boolean>>
): ConditionId[] {
  const out: ConditionId[] = [];
  for (const spec of specs) {
    out.push(spec.id);
    if (spec.required && !filled[spec.id]) break;
  }
  return out;
}

/* ───────── 옵션 있음/없음 ───────── */

export type OptionsAnswer = "" | "있음" | "없음";

/**
 * 옵션은 목록(string[])만 저장하므로 `있음`은 선택된 옵션이 있으면 자동으로 켜지고,
 * 아직 칩을 고르지 않은 `있음`/`없음` 응답은 화면 안에서만 기억한다.
 */
export function optionsToggleState(
  options: readonly string[] | undefined,
  answer: OptionsAnswer
): { value: OptionsAnswer; showChips: boolean } {
  if ((options ?? []).length > 0) return { value: "있음", showChips: true };
  return { value: answer, showChips: answer === "있음" };
}

/**
 * 오류 표시 대상 판정. `validationStep`은 오류를 표시 중인 단계(없으면 null, "*"는 전체).
 * 이전 단계의 오류 경험이 새 장으로 이어지지 않도록 해당 단계의 필드에만 적용한다.
 */
export function isStepFieldInvalid(
  validationStep: string | null,
  stepFields: Readonly<Record<string, readonly string[]>>,
  missing: readonly string[],
  key: string
): boolean {
  if (validationStep === null || !missing.includes(key)) return false;
  return validationStep === "*" || (stepFields[validationStep]?.includes(key) ?? false);
}

/** 슬라이드가 바뀌면(검증한 단계가 아니면) 표시 중인 오류 단계를 정리한다. */
export function validationStepAfterChange(
  validationStep: string | null,
  currentStepId: string | null
): string | null {
  return validationStep !== null && validationStep !== currentStepId ? null : validationStep;
}
