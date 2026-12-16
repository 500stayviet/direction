/** 선호지역 구·동 인코딩/표시 (UI 비의존) */

import { SEOUL_DONG_BY_GU, canonicalizeDongName } from "@/lib/seoulRegions";

const SEP = "|";

export function encodePreferredDong(gu: string, dong: string) {
  return `${gu}${SEP}${dong}`;
}

export function encodedDongsForGu(gu: string, dongs: string[]): string[] {
  return dongs.map((d) => encodePreferredDong(gu, d));
}

export { SEP as PREFERRED_DONG_SEP };

/**
 * 신규 폼 저장값 초기 — 고르기 전에는 결과에 넣지 않음.
 */
export function defaultPreferredLocation(): {
  preferredGus: string[];
  preferredDongs: string[];
} {
  return { preferredGus: [], preferredDongs: [] };
}

export function parsePreferredDong(
  raw: string
): { gu: string; dong: string } | null {
  const i = String(raw ?? "").indexOf(SEP);
  if (i <= 0) return null;
  const gu = raw.slice(0, i).trim();
  const dong = raw.slice(i + 1).trim();
  if (!gu || !dong) return null;
  return { gu, dong };
}

export function groupDongsByGu(encoded: string[]): Record<string, string[]> {
  const map: Record<string, string[]> = {};
  for (const raw of encoded) {
    const parsed = parsePreferredDong(raw);
    if (!parsed) continue;
    if (!map[parsed.gu]) map[parsed.gu] = [];
    if (!map[parsed.gu].includes(parsed.dong)) {
      map[parsed.gu].push(parsed.dong);
    }
  }
  return map;
}

/** 동이 있는 구만 (동만 있어도 구 복원) */
export function completedPreferredGus(
  preferredGus: string[],
  preferredDongs: string[]
): string[] {
  const grouped = groupDongsByGu(preferredDongs);
  const fromDongs = Object.keys(grouped);
  if (fromDongs.length === 0) return [];
  const ordered = preferredGus.filter((gu) => (grouped[gu]?.length ?? 0) > 0);
  for (const gu of fromDongs.sort()) {
    if (!ordered.includes(gu)) ordered.push(gu);
  }
  return ordered;
}

const preferredKeySetCache = new WeakMap<readonly string[], Set<string>>();

/** 선두 서울(서울시·서울특별시 포함) 생략 가능, 구 필수, 동 토큰은 공백/끝으로 끝나야 함 */
const MATCH_ADDRESS_RE =
  /^(?:서울(?:특별시|시)?\s+)?([가-힣]+구)\s+([가-힣0-9]+)(?:\s|$)/;

function preferredKeySet(preferredDongs: readonly string[]): Set<string> {
  let set = preferredKeySetCache.get(preferredDongs);
  if (set) return set;
  set = new Set<string>();
  for (const raw of preferredDongs) {
    if (typeof raw !== "string") continue;
    const parsed = parsePreferredDong(raw);
    if (parsed) set.add(encodePreferredDong(parsed.gu, parsed.dong));
  }
  preferredKeySetCache.set(preferredDongs, set);
  return set;
}

/** 매물 주소의 서울 "구|동" 키. 서울 외·구/동 확인 불가·누락은 null. */
function addressRegionKey(address: string | undefined): string | null {
  if (typeof address !== "string") return null;
  const m = MATCH_ADDRESS_RE.exec(address.trim());
  if (!m) return null;
  const gu = m[1];
  const dongsOfGu = SEOUL_DONG_BY_GU[gu];
  if (!dongsOfGu) return null;
  const token = m[2];
  // 목록에 독립적으로 등록된 상도1동 등은 그대로 비교한다.
  if (dongsOfGu.includes(token)) return encodePreferredDong(gu, token);
  const { dong } = canonicalizeDongName(token, gu);
  return dongsOfGu.includes(dong) ? encodePreferredDong(gu, dong) : null;
}

/**
 * 고객 희망 지역(구|동 배열) 중 하나와 매물 주소의 구·동이 일치하는지.
 * 희망 지역 또는 주소가 비었거나 해석 불가면 false(우회 없음).
 */
export function addressMatchesPreferredDongs(
  address: string | undefined,
  preferredDongs: readonly string[] | string | undefined
): boolean {
  if (!Array.isArray(preferredDongs) || preferredDongs.length === 0) return false;
  const key = addressRegionKey(address);
  if (!key) return false;
  return preferredKeySet(preferredDongs).has(key);
}

export interface PreferredLocationOptions {
  /** true면 한 구의 동을 모두 골랐을 때 동 나열 대신 '전체'로 표시(표시 전용) */
  collapseFullGu?: boolean;
}

/** 서울 기준 동 목록과 저장된 동 집합이 정확히 같을 때만 true */
function isWholeGu(gu: string, dongs: string[]): boolean {
  const all = SEOUL_DONG_BY_GU[gu];
  if (!all || all.length === 0) return false;
  const set = new Set(dongs);
  return set.size === all.length && all.every((d) => set.has(d));
}

export function preferredLocationRows(
  customer: {
    preferredGus?: string[];
    preferredDongs?: string[] | string;
  },
  options?: PreferredLocationOptions
): { gu: string; dongsLabel: string }[] {
  const raw = customer.preferredDongs;
  const dongs = Array.isArray(raw)
    ? raw.map((x) => String(x ?? "").trim()).filter(Boolean)
    : typeof raw === "string" && raw.trim()
      ? [raw.trim()]
      : [];
  if (dongs.length === 0) return [];

  const byGu = groupDongsByGu(dongs);
  const fromDongs = Object.keys(byGu);
  if (fromDongs.length === 0) return [];

  const preferredGus = Array.isArray(customer.preferredGus)
    ? customer.preferredGus.filter((gu) => byGu[gu]?.length)
    : [];
  const gus = preferredGus.length > 0 ? preferredGus : fromDongs.sort();

  return gus.map((gu) => ({
    gu,
    dongsLabel:
      options?.collapseFullGu && isWholeGu(gu, byGu[gu] ?? [])
        ? "전체"
        : (byGu[gu] ?? []).join(", "),
  }));
}

export function formatPreferredLocationLabel(
  customer: {
    preferredGus?: string[];
    preferredDongs?: string[] | string;
  },
  options?: PreferredLocationOptions
): string {
  return preferredLocationRows(customer, options)
    .map((row) =>
      row.dongsLabel ? `${row.gu}  ·  ${row.dongsLabel}` : row.gu
    )
    .join(" · ");
}
