/**
 * 자동 매칭 금액 범위 — 고객 상세·매물 상세·알림이 같은 규칙을 쓰도록 하는 순수 함수 모음.
 * 금액 단위는 앱 전체와 같은 만원(1,000만 원 = 1000).
 */

/** price: 매매가·전세 보증금·월세 보증금 / rent: 월세액 */
export type AmountKind = "price" | "rent";

export type AmountRange = { min: number; max: number };

/** 반올림 단위 (1,000만 원) */
export const PRICE_ROUND_UNIT = 1000;

/** 거래별 비율(%) — 정수로 계산해 부동소수 오차를 피한다. */
const RATIO_PCT: Record<AmountKind, { low: number; high: number }> = {
  price: { low: 80, high: 120 },
  rent: { low: 80, high: 140 },
};

function roundToUnit(value: number): number {
  return Math.floor(value / PRICE_ROUND_UNIT + 0.5) * PRICE_ROUND_UNIT;
}

/**
 * 희망 금액(또는 희망 범위 min~max)에서 자동 조회 범위를 계산한다. 경계는 포함.
 * - price: 80~120%, 양쪽 경계를 각각 1,000만 원 단위로 반올림.
 *   반올림 범위가 희망 범위 전체를 포함하지 못하거나 양쪽 경계가 같아지면 반올림 전 경계를 쓴다.
 * - rent: 80~140%, 반올림 없음.
 */
export function autoAmountRange(
  wishMin: number,
  wishMax: number,
  kind: AmountKind
): AmountRange {
  const lo = Math.min(wishMin, wishMax);
  const hi = Math.max(wishMin, wishMax);
  const pct = RATIO_PCT[kind];
  const rawMin = (lo * pct.low) / 100;
  const rawMax = (hi * pct.high) / 100;
  if (kind === "rent") return { min: rawMin, max: rawMax };

  const min = roundToUnit(rawMin);
  const max = roundToUnit(rawMax);
  if (min > lo || max < hi || min === max) return { min: rawMin, max: rawMax };
  return { min, max };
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

/** filter가 null이면 "기본 금액으로 초기화"한 기록 — 다른 기기 병합에서 이전 값이 되살아나지 않게 한다. */
export type MatchFilterEntry = {
  filter: MatchAmountFilter | null;
  updatedAt: number;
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

export type WideningNotice = {
  side: "min" | "max";
  baseline: number;
  input: number;
  /** 기본 범위를 벗어난 금액(만원) */
  diff: number;
};

/** 기본 자동 범위보다 넓힌 쪽과 차액. 생략한 경계·기준 미입력은 확인 대상이 아니다. */
export function wideningNotices(
  bound: AmountBound | undefined,
  baseline: AmountRange | null
): WideningNotice[] {
  if (!bound || !baseline) return [];
  const out: WideningNotice[] = [];
  if (bound.min !== undefined && bound.min < baseline.min) {
    out.push({ side: "min", baseline: baseline.min, input: bound.min, diff: baseline.min - bound.min });
  }
  if (bound.max !== undefined && bound.max > baseline.max) {
    out.push({ side: "max", baseline: baseline.max, input: bound.max, diff: bound.max - baseline.max });
  }
  return out;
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

/** 저장소·원격에서 읽은 값을 안전하게 정리 */
export function sanitizeMatchFilterPrefs(raw: unknown): MatchFilterPrefs {
  const out: MatchFilterPrefs = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^(customer|property):.+/.test(key)) continue;
    if (!value || typeof value !== "object") continue;
    const e = value as { filter?: unknown; updatedAt?: unknown };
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
    out[key] = { filter, updatedAt: e.updatedAt };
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
