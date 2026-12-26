/**
 * 신규 등록(고객·매물) 단계형 화면의 공통 순수 로직.
 * 확인 화면 행 상태, 단계 번호, 앞 항목 변경에 따른 `다시 선택 필요` 표시를 다룬다.
 */

import { isTalkPhoneComplete } from "@/lib/format";

export type ReviewStatus = "filled" | "required" | "optional" | "reselect" | "check";

export interface ReviewRowDef {
  key: string;
  label: string;
  /** 행을 눌렀을 때 이동할 입력 슬라이드 */
  stepId: string;
  /** 표시용 값. 비어 있으면 미입력 */
  value: string;
  /** `입력 필요`일 때도 보여 줄, 이미 채워진 부분 */
  partial?: string;
  /** 이 행의 필수 검증 키 (검증에서 빠진 키가 있으면 `입력 필요`) */
  fieldKeys: readonly string[];
  /** 매물 연락처: 새 확인 표가 역할과 번호를 나눠 보여 준다 */
  contacts?: readonly { role: string; phone: string }[];
  /** 협력 부동산 매물: 상호명·지역·번호를 나눠 보여 준다 */
  agency?: { name: string; dong: string; phone: string };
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

/* ───────── 한 페이지 단계 입력: 열린 질문 관리 ───────── */

/**
 * `currentId` 질문 다음 질문을 열린 목록에 한 번만 추가한다. 이미 열려 있으면 그대로 둔다.
 * 반환 순서는 항상 `stepIds` 순서를 따른다.
 */
export function revealNextStep(
  revealed: readonly string[],
  stepIds: readonly string[],
  currentId: string
): string[] {
  const i = stepIds.indexOf(currentId);
  const nextId = i >= 0 ? stepIds[i + 1] : undefined;
  const set = new Set(revealed);
  if (nextId) set.add(nextId);
  return stepIds.filter((id) => set.has(id));
}

/**
 * 질문 목록이 바뀐 뒤 열린 목록을 맞춘다.
 * - 더 이상 적용되지 않는 질문은 제거한다.
 * - 이미 열린 마지막 질문보다 앞에 새로 적용된 질문은 함께 열어 누락으로 보이게 한다.
 */
export function syncRevealedSteps(
  revealed: readonly string[],
  prevStepIds: readonly string[],
  nextStepIds: readonly string[]
): string[] {
  const kept = nextStepIds.filter((id) => revealed.includes(id));
  const lastIdx = Math.max(-1, ...kept.map((id) => nextStepIds.indexOf(id)));
  const added = nextStepIds.filter(
    (id, i) => !prevStepIds.includes(id) && i < lastIdx
  );
  const set = new Set([...kept, ...added]);
  return nextStepIds.filter((id) => set.has(id));
}

export type StepFlowState = "required" | "check" | "reselect" | "done";

/** 한 질문에 속한 확인 행들로 질문 카드의 상태를 정한다. */
export function stepFlowState(
  rows: readonly ReviewRow[],
  stepId: string
): StepFlowState {
  const own = rows.filter((r) => r.stepId === stepId);
  if (own.some((r) => r.status === "required")) return "required";
  if (own.some((r) => r.status === "check")) return "check";
  if (own.some((r) => r.status === "reselect")) return "reselect";
  return "done";
}

/* ───────── 매물 연락처: 역할 선택 → 첫 번호 → 다른 역할 ───────── */

export type ContactRole = "tenant" | "landlord";

/** 매매·토지·건물은 매도인, 그 외 임대 거래는 임대인으로 부른다. */
export function isSaleContact(
  dealType: string | undefined,
  roomType: string | undefined
): boolean {
  return dealType === "매매" || roomType === "토지" || roomType === "건물";
}

export function contactRoleLabel(role: ContactRole, sale: boolean): string {
  if (role === "tenant") return "임차인";
  return sale ? "매도인" : "임대인";
}

export function contactOtherRole(role: ContactRole): ContactRole {
  return role === "tenant" ? "landlord" : "tenant";
}

/** 형식이 완성된 전화번호. 대화 입력과 같은 정규화·완성 검사(010은 11자리)를 쓴다. */
export function isPhoneComplete(value: string | undefined): boolean {
  return isTalkPhoneComplete(value ?? "");
}

export interface ContactFlowState {
  first: ContactRole | null;
  secondOpen: boolean;
}

/** 이미 입력된 번호가 있으면(확인 화면 재수정 등) 해당 역할과 두 번째 칸을 복원한다. */
export function initialContactState(
  tenantPhone: string | undefined,
  landlordPhone: string | undefined
): ContactFlowState {
  const hasTenant = (tenantPhone ?? "").replace(/\D/g, "").length > 0;
  const hasLandlord = (landlordPhone ?? "").replace(/\D/g, "").length > 0;
  if (hasTenant && hasLandlord) return { first: "tenant", secondOpen: true };
  // 첫 번호만 완성돼 있으면(확인 화면 재수정) 다른 역할 칸도 바로 열어 둔다.
  if (hasTenant) return { first: "tenant", secondOpen: isPhoneComplete(tenantPhone) };
  if (hasLandlord) return { first: "landlord", secondOpen: isPhoneComplete(landlordPhone) };
  return { first: null, secondOpen: false };
}

/**
 * 연락처 질문에서 `다음`을 눌렀을 때 먼저 다른 역할 칸을 열어야 하는지 판정한다.
 * 첫 번호가 완성됐고 두 번째 칸이 아직 닫혀 있으면 칸만 열고 이동은 하지 않는다.
 */
export function advanceContactState(
  state: ContactFlowState,
  phones: Record<ContactRole, string | undefined>
): { consumed: boolean; state: ContactFlowState } {
  if (state.first && !state.secondOpen && isPhoneComplete(phones[state.first])) {
    return { consumed: true, state: { ...state, secondOpen: true } };
  }
  return { consumed: false, state };
}

/** 두 번째 역할 칸을 보일지. 값이 이미 있으면 항상 보인다. */
export function showSecondContact(
  state: ContactFlowState,
  phones: Record<ContactRole, string | undefined>
): boolean {
  if (!state.first) return false;
  const other = contactOtherRole(state.first);
  return state.secondOpen || (phones[other] ?? "").replace(/\D/g, "").length > 0;
}

/* ───────── 거래 변경에 따른 초안 정리 ───────── */

export type DealGroup = "sale" | "lease" | "";

export function dealGroupOf(dealType: string | undefined): DealGroup {
  if (dealType === "매매") return "sale";
  if (dealType === "전세" || dealType === "월세") return "lease";
  return "";
}

/** 매매 ↔ 전세·월세처럼 금액·역할의 의미가 바뀌는 거래 변경인지 */
export function crossesDealGroup(
  prev: string | undefined,
  next: string | undefined
): boolean {
  const a = dealGroupOf(prev);
  const b = dealGroupOf(next);
  return a !== "" && b !== "" && a !== b;
}

/**
 * 매물 초안의 거래가 매매 ↔ 전세·월세로 바뀌면 이전 금액과 임대인/매도인 번호를 비운다.
 * 임차인 번호·주소·추가내용 등 독립 값은 유지하고, 같은 그룹 안의 변경은 그대로 둔다.
 */
export function clearPropertyForDealCross<
  T extends {
    dealType?: string;
    deposit?: number;
    monthlyRent?: number;
    landlordPhone?: string;
  },
>(prevDealType: string | undefined, next: T): T {
  if (!crossesDealGroup(prevDealType, next.dealType)) return next;
  return { ...next, deposit: 0, monthlyRent: 0, landlordPhone: "" };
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
