/**
 * 자동 매칭 금액 범위 — 고객 상세·매물 상세·알림이 같은 규칙을 쓰도록 하는 순수 함수 모음.
 * 금액 단위는 앱 전체와 같은 만원(1,000만 원 = 1000).
 */

/** price: 매매가·전세 보증금·월세 보증금 / rent: 월세액 */
export type AmountKind = "price" | "rent";

export type AmountRange = { min: number; max: number };

/** 금액 조정 단계: 1=기본(자동 매칭과 같음), 2=넓게, 3=가장 넓게 */
export type AmountStage = 1 | 2 | 3;
export const AMOUNT_STAGES: readonly AmountStage[] = [1, 2, 3];
export const AMOUNT_STAGE_LABELS: Record<AmountStage, string> = {
  1: "기본",
  2: "넓게",
  3: "가장 넓게",
};

/** 보증금·매매가 반올림 단위: 기준 금액 1억 이하는 100만 원, 1억 초과는 1,000만 원 */
export const PRICE_SMALL_UNIT = 100;
export const PRICE_LARGE_UNIT = 1000;
export const PRICE_UNIT_LIMIT = 10000;

/** 단계·거래별 비율(%) — 정수로 계산해 부동소수 오차를 피한다. */
const RATIO_PCT: Record<AmountKind, Record<AmountStage, { low: number; high: number }>> = {
  price: {
    1: { low: 80, high: 120 },
    2: { low: 70, high: 130 },
    3: { low: 60, high: 140 },
  },
  rent: {
    1: { low: 95, high: 114 },
    2: { low: 90, high: 117 },
    3: { low: 85, high: 120 },
  },
};

function priceUnit(base: number): number {
  return base <= PRICE_UNIT_LIMIT ? PRICE_SMALL_UNIT : PRICE_LARGE_UNIT;
}

/** 매물 상세의 역산 범위를 등록 금액 기준 단위로 표시한다. 조회에는 원래 경계를 쓴다. */
export function roundWishPriceRangeForDisplay(range: AmountRange, propertyAmount: number): AmountRange {
  const unit = priceUnit(propertyAmount);
  return {
    min: Math.floor(range.min / unit) * unit,
    max: Math.ceil(range.max / unit) * unit,
  };
}

/**
 * 희망 금액(또는 희망 범위 min~max)에서 조회 범위를 계산한다. 경계는 포함.
 * - price: 하한은 내림, 상한은 올림. 기준 금액(하한은 희망 최솟값, 상한은 희망 최댓값)이
 *   1억 이하면 100만 원, 넘으면 1,000만 원 단위.
 * - rent: 하한은 내림, 상한은 올림하여 1만 원 단위 정수.
 * - 단계(기본 1): 보증금 80~120·70~130·60~140%, 월세 95~114·90~117·85~120%.
 * 하한은 항상 희망 이하, 상한은 항상 희망 이상이라 별도 예외 규칙이 필요 없다.
 */
export function autoAmountRange(
  wishMin: number,
  wishMax: number,
  kind: AmountKind,
  stage: AmountStage = 1
): AmountRange {
  const lo = Math.min(wishMin, wishMax);
  const hi = Math.max(wishMin, wishMax);
  const pct = RATIO_PCT[kind][stage];
  const unitLo = kind === "rent" ? 1 : priceUnit(lo);
  const unitHi = kind === "rent" ? 1 : priceUnit(hi);
  return {
    min: Math.floor((lo * pct.low) / (100 * unitLo)) * unitLo,
    max: Math.ceil((hi * pct.high) / (100 * unitHi)) * unitHi,
  };
}

/**
 * 매물 금액(amount)이 단계 범위 안에 들어오는 고객 희망 금액의 경계 — 매물 상세용.
 * 고객 희망 a~b 의 조회 범위는 [하한(a), 상한(b)] 이고 두 함수는 단조 증가라,
 * "하한(a) <= amount" 인 가장 큰 a 와 "상한(b) >= amount" 인 가장 작은 b 로 정확히 환산된다.
 * 희망이 이 범위와 겹치는 고객이 곧 해당 단계의 후보다.
 */
export function wishRangeForAmount(
  amount: number,
  kind: AmountKind,
  stage: AmountStage
): AmountRange {
  const target = Math.max(0, amount);
  const safeLimit = Number.MAX_SAFE_INTEGER;
  let lo = 0;
  let hi = Math.min(safeLimit, Math.ceil(target * 4) + PRICE_LARGE_UNIT * 2);
  while (lo < hi) {
    const mid = lo + Math.ceil((hi - lo) / 2);
    if (autoAmountRange(mid, mid, kind, stage).min <= target) lo = mid;
    else hi = mid - 1;
  }
  const maxWish = lo;
  let l2 = 0;
  let h2 = Math.min(safeLimit, Math.ceil(target));
  while (l2 < h2) {
    const mid = l2 + Math.floor((h2 - l2) / 2);
    if (autoAmountRange(mid, mid, kind, stage).max >= target) h2 = mid;
    else l2 = mid + 1;
  }
  return { min: l2, max: maxWish };
}

export function isAmountInRange(amount: number, range: AmountRange): boolean {
  return amount >= range.min && amount <= range.max;
}

/** 희망 범위까지의 거리(만원). 범위 안은 0. */
export function distanceToWish(
  amount: number,
  wishMin: number,
  wishMax: number
): number {
  if (amount < wishMin) return wishMin - amount;
  if (amount > wishMax) return amount - wishMax;
  return 0;
}

/** 희망 기준 대비 차이 비율. 범위 안은 0, 밖이면 가까운 경계 대비. */
export function ratioToWish(
  amount: number,
  wishMin: number,
  wishMax: number
): number {
  const diff = distanceToWish(amount, wishMin, wishMax);
  if (diff === 0) return 0;
  const ref = amount < wishMin ? wishMin : wishMax;
  return ref > 0 ? diff / ref : diff;
}

/**
 * 정렬 비교: 금액 적합도(작을수록 우선) → 최초 등록일 최신순 → ID.
 * Infinity 끼리의 비교도 안전하게 처리한다.
 */
export function compareMatchOrder(
  a: { fitness: number; createdAt?: string; id: string },
  b: { fitness: number; createdAt?: string; id: string }
): number {
  if (a.fitness !== b.fitness) return a.fitness < b.fitness ? -1 : 1;
  const ta = Date.parse(a.createdAt ?? "");
  const tb = Date.parse(b.createdAt ?? "");
  const na = Number.isFinite(ta) ? ta : 0;
  const nb = Number.isFinite(tb) ? tb : 0;
  if (na !== nb) return nb - na;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

// ─────────────────────────────────────────────
// 수동 금액 조정 (상세 화면 전용 조회 설정)
// ─────────────────────────────────────────────

/** 입력한 한쪽 또는 양쪽 경계(만원). 생략한 경계는 제한 없음. 0과 공란은 구분한다. */
export type AmountBound = { min?: number; max?: number };

/** deposit: 매매가·보증금 / monthlyRent: 월세액 */
export type MatchAmountFilter = {
  deposit?: AmountBound;
  monthlyRent?: AmountBound;
};

export type MatchFilterKind = "customer" | "property";

export type MatchAmountSelection = {
  stage: Exclude<AmountStage, 1>;
  basis: string;
};

/** filter가 null이면 "기본 금액으로 초기화"한 기록 — 다른 기기 병합에서 이전 값이 되살아나지 않게 한다. */
export type MatchFilterEntry = {
  filter: MatchAmountFilter | null;
  updatedAt: number;
  selection?: MatchAmountSelection;
};

export type MatchFilterPrefs = Record<string, MatchFilterEntry>;

export function matchFilterKey(kind: MatchFilterKind, id: string): string {
  return `${kind}:${id}`;
}

export function isBoundActive(bound: AmountBound | undefined): boolean {
  return !!bound && (bound.min !== undefined || bound.max !== undefined);
}

export function isFilterActive(
  filter: MatchAmountFilter | null | undefined
): filter is MatchAmountFilter {
  return (
    !!filter && (isBoundActive(filter.deposit) || isBoundActive(filter.monthlyRent))
  );
}

/** 경계를 포함해 범위 안인지 */
export function boundContains(amount: number, bound: AmountBound): boolean {
  if (bound.min !== undefined && amount < bound.min) return false;
  if (bound.max !== undefined && amount > bound.max) return false;
  return true;
}

/** 희망 범위(wishMin~wishMax)와 입력 범위가 겹치는지(경계 포함) */
export function boundOverlapsWish(
  wishMin: number,
  wishMax: number,
  bound: AmountBound
): boolean {
  if (bound.min !== undefined && wishMax < bound.min) return false;
  if (bound.max !== undefined && wishMin > bound.max) return false;
  return true;
}

export type ParsedAmountBound =
  | { ok: true; bound: AmountBound }
  | { ok: false; message: string };

function parseOne(text: string): number | undefined | null {
  const t = text.replace(/[,\s]/g, "");
  if (t === "") return undefined;
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return Number.isSafeInteger(n) ? n : null;
}

/** 입력 문자열 검증: 공란은 생략, 0은 값. 음수·소수·안전 범위 초과·하한>상한은 오류 */
export function parseAmountBound(
  minText: string,
  maxText: string
): ParsedAmountBound {
  const min = parseOne(minText);
  const max = parseOne(maxText);
  if (min === null || max === null) {
    return { ok: false, message: "0 이상의 정수만 입력할 수 있어요." };
  }
  if (min !== undefined && max !== undefined && min > max) {
    return { ok: false, message: "최소는 최대보다 클 수 없어요." };
  }
  const bound: AmountBound = {};
  if (min !== undefined) bound.min = min;
  if (max !== undefined) bound.max = max;
  return { ok: true, bound };
}

export function sameBound(a?: AmountBound, b?: AmountBound): boolean {
  return a?.min === b?.min && a?.max === b?.max;
}

export function sameMatchFilter(
  a: MatchAmountFilter | null | undefined,
  b: MatchAmountFilter | null | undefined
): boolean {
  return (
    sameBound(a?.deposit, b?.deposit) && sameBound(a?.monthlyRent, b?.monthlyRent)
  );
}

function sanitizeBound(raw: unknown): AmountBound | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as { min?: unknown; max?: unknown };
  const ok = (v: unknown): v is number =>
    typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
  const bound: AmountBound = {};
  if (ok(o.min)) bound.min = o.min;
  if (ok(o.max)) bound.max = o.max;
  if (bound.min !== undefined && bound.max !== undefined && bound.min > bound.max) {
    return undefined;
  }
  return isBoundActive(bound) ? bound : undefined;
}

function sanitizeSelection(raw: unknown): MatchAmountSelection | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const { stage, basis } = raw as { stage?: unknown; basis?: unknown };
  if ((stage !== 2 && stage !== 3) || typeof basis !== "string" || basis.length > 128) {
    return undefined;
  }
  return { stage, basis };
}

/** 저장소·원격에서 읽은 값을 안전하게 정리 */
export function sanitizeMatchFilterPrefs(raw: unknown): MatchFilterPrefs {
  const out: MatchFilterPrefs = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^(customer|property):.+/.test(key)) continue;
    if (!value || typeof value !== "object") continue;
    const e = value as { filter?: unknown; updatedAt?: unknown; selection?: unknown };
    if (typeof e.updatedAt !== "number" || !Number.isFinite(e.updatedAt)) continue;
    let filter: MatchAmountFilter | null = null;
    if (e.filter && typeof e.filter === "object") {
      const f = e.filter as { deposit?: unknown; monthlyRent?: unknown };
      const next: MatchAmountFilter = {};
      const d = sanitizeBound(f.deposit);
      const r = sanitizeBound(f.monthlyRent);
      if (d) next.deposit = d;
      if (r) next.monthlyRent = r;
      filter = isFilterActive(next) ? next : null;
    }
    const selection = filter ? sanitizeSelection(e.selection) : undefined;
    out[key] = { filter, updatedAt: e.updatedAt, ...(selection && { selection }) };
  }
  return out;
}

/** 건별로 더 나중에 변경한 쪽이 이긴다(초기화 기록 포함). 같으면 로컬 유지. */
export function mergeMatchFilterPrefs(
  local: MatchFilterPrefs,
  remote: MatchFilterPrefs
): MatchFilterPrefs {
  const out: MatchFilterPrefs = { ...remote };
  for (const [key, entry] of Object.entries(local)) {
    const other = out[key];
    if (!other || entry.updatedAt >= other.updatedAt) out[key] = entry;
  }
  return out;
}

// ─────────────────────────────────────────────
// 금액 조정 모달 — 단계 선택 (입력 없이 단계별 범위를 자동 표시)
// ─────────────────────────────────────────────

/** 기준금액(wish)과 단계별 조회 범위. 고객 상세는 매물 금액, 매물 상세는 고객 희망 금액 범위. */
export type StageFilterField = {
  wish: AmountRange;
  stages: Record<AmountStage, AmountRange>;
};

export type StageFilterBasis = {
  deposit: StageFilterField | null;
  /** 월세 거래일 때만 */
  monthlyRent: StageFilterField | null;
};

/** 1단계는 자동 매칭 그대로(null). 2·3단계는 단계 범위를 저장 형식으로 돌려준다. */
export function filterForStage(
  basis: StageFilterBasis,
  stage: AmountStage
): MatchAmountFilter | null {
  if (stage === 1) return null;
  const filter: MatchAmountFilter = {};
  if (basis.deposit) filter.deposit = { ...basis.deposit.stages[stage] };
  if (basis.monthlyRent) filter.monthlyRent = { ...basis.monthlyRent.stages[stage] };
  return isFilterActive(filter) ? filter : null;
}

/** 반올림 결과가 같은 단계도 복원하고, 기준금액이 바뀌면 기본을 표시할 수 있게 한다. */
export function selectionForStage(
  basis: StageFilterBasis,
  stage: AmountStage
): MatchAmountSelection | undefined {
  if (stage === 1) return undefined;
  return {
    stage,
    basis: JSON.stringify([basis.deposit?.wish ?? null, basis.monthlyRent?.wish ?? null]),
  };
}

/** 선택 정보가 없는 이전 저장값은 조회 범위로 단계를 복원한다. */
export function stageOfFilter(
  basis: StageFilterBasis,
  saved: MatchAmountFilter | null | undefined,
  selection?: MatchAmountSelection
): AmountStage {
  if (!isFilterActive(saved)) return 1;
  if (selection) {
    const { stage } = selection;
    return selection.basis === selectionForStage(basis, stage)?.basis &&
      sameMatchFilter(saved, filterForStage(basis, stage))
      ? stage
      : 1;
  }
  for (const stage of [3, 2] as const) {
    const want = filterForStage(basis, stage);
    if (want && sameMatchFilter(saved, want)) return stage;
  }
  return 1;
}

const NBSP = "\u00a0";

/** 만원 단위 금액을 "1억 2,000만"·"8,400만"·"50만"으로. 억과 만 사이는 줄바꿈하지 않는다. */
export function formatStageAmount(value: number): string {
  const n = Math.max(0, Math.round(value));
  if (n === 0) return "0";
  const eok = Math.floor(n / 10000);
  const man = n % 10000;
  if (eok === 0) return `${man.toLocaleString("ko-KR")}만`;
  return man ? `${eok}억${NBSP}${man.toLocaleString("ko-KR")}만` : `${eok}억`;
}

/**
 * 범위 표시 조각. 같은 값이면 "3,000만원" 한 조각, 아니면 "3,000만~"과 "4,000만원"으로 나눈다.
 * 한 줄에 안 들어갈 때는 "~" 뒤에서만 줄바꿈한다.
 */
export function stageRangeParts(range: AmountRange): { from: string; to: string | null } {
  if (range.min === range.max) return { from: `${formatStageAmount(range.min)}원`, to: null };
  return {
    from: `${formatStageAmount(range.min)}~`,
    to: `${formatStageAmount(range.max)}원`,
  };
}
