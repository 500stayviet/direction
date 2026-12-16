/**
 * 신규 매칭 표시와 매칭 제외 — 계정별 조회 설정(userUiPrefs)에 저장하는 순수 로직.
 * 푸시(알림) 판정과는 독립이다.
 */
import {
  compareMatchOrder,
  isFilterActive,
  type MatchAmountFilter,
} from "@/lib/matchAmountFilter";

// ─────────────────────────────────────────────
// 신규 매칭
// ─────────────────────────────────────────────

/** 상세(고객/매물+ID)별 기록. sig는 조회 조건(기본 또는 저장된 조정 범위)의 식별자 */
export type MatchSeenEntry = {
  sig: string;
  /** 이 조건에서 이미 결과에 들어 있던(또는 한 번 신규로 올라온) 상대 ID */
  known: string[];
  /** 신규 매칭 그룹에 표시 중인, 아직 열어 보지 않은 ID */
  unseen: string[];
  updatedAt: number;
};
export type MatchSeenPrefs = Record<string, MatchSeenEntry>;

/** 조회 조건 식별자 — 기본 자동 결과는 "auto" */
export function filterSignature(filter: MatchAmountFilter | null | undefined): string {
  if (!isFilterActive(filter)) return "auto";
  const b = (x?: { min?: number; max?: number }) => (x ? [x.min ?? null, x.max ?? null] : null);
  return JSON.stringify({ d: b(filter.deposit), r: b(filter.monthlyRent) });
}

const uniqSorted = (ids: Iterable<string>) => [...new Set(ids)].sort();

/**
 * 현재 결과 ID를 기록과 대조한다.
 * - 기록이 없거나 조건이 바뀌었으면 현재 결과를 기준(baseline)으로 삼고 신규는 없다.
 * - 같은 조건에서 처음 보는 ID만 신규로 올린다. 같은 응답을 다시 받아도 변하지 않는다.
 */
export function reconcileSeen(
  entry: MatchSeenEntry | undefined,
  sig: string,
  currentIds: string[],
  now: number,
  /** 지금 제외된 쌍의 상대 ID — 신규 표시에서 빼서, 실행 취소로 돌아와도 신규가 되지 않게 한다 */
  suppressIds: string[] = []
): { entry: MatchSeenEntry; changed: boolean } {
  if (!entry || entry.sig !== sig) {
    return {
      entry: { sig, known: uniqSorted(currentIds), unseen: [], updatedAt: now },
      changed: true,
    };
  }
  const known = new Set(entry.known);
  const suppress = new Set(suppressIds);
  const fresh = uniqSorted(currentIds.filter((id) => !known.has(id)));
  const nextUnseen = uniqSorted(
    [...entry.unseen, ...fresh].filter((id) => !suppress.has(id))
  );
  const unseenSame =
    nextUnseen.length === entry.unseen.length &&
    nextUnseen.every((id, i) => id === entry.unseen[i]);
  if (fresh.length === 0 && unseenSame) return { entry, changed: false };
  return {
    entry: {
      sig,
      known: uniqSorted([...entry.known, ...fresh]),
      unseen: nextUnseen,
      updatedAt: now,
    },
    changed: true,
  };
}

/**
 * 알림으로 들어온 대상 — 저장한 수동 필터 때문에 화면 목록에 없어도 자동(기본) 결과에 있으면
 * 확인할 수 있게 돌려준다. 제외한 쌍은 기본 결과에서 이미 빠져 있어 되살아나지 않는다.
 */
export function pickAlertEntryItem<T extends { id: string }>(
  defaults: { own: T[]; partner: T[] },
  displayedIds: ReadonlySet<string>,
  targetId: string | null
): { item: T; partner: boolean } | null {
  if (!targetId || displayedIds.has(targetId)) return null;
  const own = defaults.own.find((i) => i.id === targetId);
  if (own) return { item: own, partner: false };
  const partner = defaults.partner.find((i) => i.id === targetId);
  return partner ? { item: partner, partner: true } : null;
}

/** 카드를 열어 확인하면 신규 그룹에서 빠진다(기존 목록으로 이동). */
export function markSeenEntry(
  entry: MatchSeenEntry | undefined,
  id: string,
  now: number
): { entry: MatchSeenEntry | undefined; changed: boolean } {
  if (!entry || !entry.unseen.includes(id)) return { entry, changed: false };
  return {
    entry: { ...entry, unseen: entry.unseen.filter((x) => x !== id), updatedAt: now },
    changed: true,
  };
}

/**
 * 본인 소유 쌍의 반대쪽 상세 기록에도 확인을 반영한다. 기록이 없으면 첫 방문 기준선에 포함되므로 그대로 두고,
 * 기록에 아직 없는 ID 는 known 에만 넣어 나중에 재방문해도 신규로 다시 올라오지 않게 한다.
 */
export function markSeenMirrorEntry(
  entry: MatchSeenEntry | undefined,
  id: string,
  now: number
): { entry: MatchSeenEntry | undefined; changed: boolean } {
  if (!entry) return { entry, changed: false };
  if (entry.known.includes(id)) return markSeenEntry(entry, id, now);
  return {
    entry: { ...entry, known: uniqSorted([...entry.known, id]), updatedAt: now },
    changed: true,
  };
}

export type SplitNewMatches<T> = {
  fresh: T[];
  own: T[];
  partner: T[];
  /** fresh 안에서 사이트내 공유(상대) 쪽이던 ID */
  partnerIds: Set<string>;
};

/**
 * 상세의 두 목록에서 신규 항목을 골라 하나의 그룹으로 올린다(중복 제거, 일반 목록에서는 빠짐).
 * 그룹 안은 금액 적합도 → 최초 등록일 최신 → ID 순.
 */
export function splitNewMatches<T extends { id: string; createdAt?: string }>(
  own: T[],
  partner: T[],
  entry: MatchSeenEntry | undefined,
  sig: string,
  fitness: (item: T) => number
): SplitNewMatches<T> {
  const unseen = entry && entry.sig === sig ? new Set(entry.unseen) : new Set<string>();
  if (unseen.size === 0) return { fresh: [], own, partner, partnerIds: new Set() };
  const partnerIds = new Set<string>();
  const seen = new Set<string>();
  const fresh: T[] = [];
  for (const item of own) {
    if (unseen.has(item.id) && !seen.has(item.id)) {
      seen.add(item.id);
      fresh.push(item);
    }
  }
  for (const item of partner) {
    if (unseen.has(item.id) && !seen.has(item.id)) {
      seen.add(item.id);
      partnerIds.add(item.id);
      fresh.push(item);
    }
  }
  fresh.sort((a, b) =>
    compareMatchOrder(
      { fitness: fitness(a), createdAt: a.createdAt, id: a.id },
      { fitness: fitness(b), createdAt: b.createdAt, id: b.id }
    )
  );
  return {
    fresh,
    own: own.filter((i) => !seen.has(i.id)),
    partner: partner.filter((i) => !seen.has(i.id)),
    partnerIds,
  };
}

export function sanitizeSeenPrefs(raw: unknown): MatchSeenPrefs {
  const out: MatchSeenPrefs = {};
  if (!raw || typeof raw !== "object") return out;
  const ids = (v: unknown) =>
    Array.isArray(v) ? uniqSorted(v.filter((x): x is string => typeof x === "string" && x !== "")) : [];
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^(network-)?(customer|property):.+/.test(key) || !value || typeof value !== "object") continue;
    const e = value as Partial<MatchSeenEntry>;
    if (typeof e.sig !== "string" || typeof e.updatedAt !== "number" || !Number.isFinite(e.updatedAt)) continue;
    const known = ids(e.known);
    const unseen = ids(e.unseen).filter((id) => known.includes(id));
    out[key] = { sig: e.sig, known, unseen, updatedAt: e.updatedAt };
  }
  return out;
}

/**
 * 같은 조건이면 known은 합치고, 한쪽에서 확인한 항목은 확인된 채로 둔다.
 * 조건이 다르면 더 나중 기록이 이긴다.
 */
export function mergeSeenPrefs(local: MatchSeenPrefs, remote: MatchSeenPrefs): MatchSeenPrefs {
  const out: MatchSeenPrefs = { ...remote };
  for (const [key, l] of Object.entries(local)) {
    const r = remote[key];
    if (!r) {
      out[key] = l;
      continue;
    }
    if (l.sig !== r.sig) {
      out[key] = l.updatedAt >= r.updatedAt ? l : r;
      continue;
    }
    const known = uniqSorted([...l.known, ...r.known]);
    const seen = new Set<string>([
      ...l.known.filter((id) => !l.unseen.includes(id)),
      ...r.known.filter((id) => !r.unseen.includes(id)),
    ]);
    out[key] = {
      sig: l.sig,
      known,
      unseen: known.filter((id) => !seen.has(id)),
      updatedAt: Math.max(l.updatedAt, r.updatedAt),
    };
  }
  return out;
}

// ─────────────────────────────────────────────
// 매칭 제외 (고객·매물 쌍, 계정별)
// ─────────────────────────────────────────────

/** excluded=false 는 실행 취소 기록 — 다른 기기의 이전 제외가 되살아나지 않게 한다. */
export type MatchExcludeEntry = { excluded: boolean; updatedAt: number };
export type MatchExcludePrefs = Record<string, MatchExcludeEntry>;

export function sanitizeExcludePrefs(raw: unknown): MatchExcludePrefs {
  const out: MatchExcludePrefs = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^.+::.+$/.test(key) || !value || typeof value !== "object") continue;
    const e = value as Partial<MatchExcludeEntry>;
    if (typeof e.excluded !== "boolean" || typeof e.updatedAt !== "number" || !Number.isFinite(e.updatedAt)) continue;
    out[key] = { excluded: e.excluded, updatedAt: e.updatedAt };
  }
  return out;
}

/** 건별로 더 나중에 변경한 쪽이 이긴다(같으면 로컬). */
export function mergeExcludePrefs(local: MatchExcludePrefs, remote: MatchExcludePrefs): MatchExcludePrefs {
  const out: MatchExcludePrefs = { ...remote };
  for (const [key, entry] of Object.entries(local)) {
    const other = out[key];
    if (!other || entry.updatedAt >= other.updatedAt) out[key] = entry;
  }
  return out;
}

/** 현재 제외된 쌍 키(고객ID::매물ID) 집합 */
export function excludedPairSet(prefs: MatchExcludePrefs): Set<string> {
  const set = new Set<string>();
  for (const [key, e] of Object.entries(prefs)) if (e.excluded) set.add(key);
  return set;
}
