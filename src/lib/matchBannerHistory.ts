/**
 * 상단 매칭 배너의 계정별 "표시 완료" 기록(U5) — 순수 함수.
 * - 키는 고객·매물 쌍(내부) 또는 협업 쌍(외부)의 안정된 식별자만. 발생 시각·종류·방향이 달라도 같은 키다.
 * - 값은 표시 시각(ms). ID·시각만 저장하고, 안전하게 파싱하며, 상한을 두고 안정된 순서로 직렬화한다.
 * - profiles.ui_prefs 안의 `matchBanner.shown` 과 revision(`metaRev`)으로 서버에 저장된다.
 */
import { parseMatchPairKey } from "@/lib/alertMessaging";

export type MatchBannerShown = Record<string, number>;

/** ui_prefs 안 revision 필드 — 모든 쓰기가 매번 새 값으로 갱신하고 이전 값을 조건으로 건다 */
export const UI_PREFS_REV_FIELD = "metaRev";
export const MATCH_BANNER_FIELD = "matchBanner";
export const MATCH_BANNER_MAX = 500;
const KEY_MAX_LEN = 300;

/** 내부 매칭: 종류(match/newMatch)·방향(고객/매물)·발생 시각과 무관하게 같은 쌍은 같은 키 */
export function internalBannerKey(pairKey: string): string | null {
  const parsed = parseMatchPairKey(pairKey);
  return parsed ? `pair:${parsed.customerId}::${parsed.propertyId}` : null;
}

/** 내부 배너 키(pair:고객::매물) → 쌍 키(고객::매물). 내부 키가 아니면 null (2-D1) */
export function pairKeyOfBannerKey(bannerKey: string | null | undefined): string | null {
  if (!bannerKey || !bannerKey.startsWith("pair:")) return null;
  const pair = bannerKey.slice(5);
  return parseMatchPairKey(pair) ? pair : null;
}

/**
 * 기기 표시 이력(deviceBannerHistory) 사건 키 — 고객·매물 쌍 하나가 한 건이다(2-D1).
 * 종류(match/newMatch)·방향·시각과 무관하게 `pair:고객UUID::매물UUID` 그대로 쓴다(같은 프로필의 두 탭이 서로 다른 종류로
 * 같은 쌍을 받아도 기기 이력은 1건). 계정(uid) 분리는 deviceBannerHistory 가 한다. 쌍 형식이 아니면 null.
 */
export function internalDeviceEventKey(bannerKey: string | null | undefined): string | null {
  return pairKeyOfBannerKey(bannerKey) ? (bannerKey as string) : null;
}

/** 외부 협업: externalPairKey(baseKind:baseId:publicId) 기준 */
export function externalBannerKey(pairKey: string): string | null {
  return pairKey ? `ext:${pairKey}` : null;
}

/** 기존(발생 시각 포함) 표시 이력 ID → 새 키. 매칭 종류가 아니면 null(채팅·공유는 변환하지 않는다) */
export function bannerKeyOfAlertId(id: string): string | null {
  const at = id.lastIndexOf("@");
  const body = at > 0 ? id.slice(0, at) : id;
  let m = /^(?:match|newMatch):(?:customer|property):(.+)$/.exec(body);
  if (m) return internalBannerKey(m[1]);
  m = /^ext:(.+)$/.exec(body);
  return m ? externalBannerKey(m[1]) : null;
}

export function legacyShownBannerKeys(history: Readonly<Record<string, number>>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [id, at] of Object.entries(history)) {
    const key = bannerKeyOfAlertId(id);
    if (!key || typeof at !== "number" || !Number.isFinite(at)) continue;
    if (out[key] === undefined || at < out[key]) out[key] = at;
  }
  return out;
}

function validKey(k: string): boolean {
  return k.length > 0 && k.length <= KEY_MAX_LEN && (k.startsWith("pair:") || k.startsWith("ext:"));
}

function sortEntries(entries: Map<string, number>): [string, number][] {
  return [...entries.entries()].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}

/** 시각 → 키 순으로 안정 정렬한 객체. 파싱·병합은 유효 ID 를 어떤 상한으로도 지우지 않는다. */
function normalize(entries: Map<string, number>): MatchBannerShown {
  return Object.fromEntries(sortEntries(entries));
}

/**
 * 저장 직전 정리 — 확인 완료 기록만 오래된 것부터 지워 상한(500)에 맞춘다.
 * 아직 미확인이거나 일시 누락된 쌍(protectedKeys)은 상한을 넘어도 지우지 않는다.
 */
export function pruneBannerShown(
  shown: Readonly<MatchBannerShown>,
  protectedKeys: ReadonlySet<string> = new Set()
): MatchBannerShown {
  const entries = Object.entries(shown);
  if (entries.length <= MATCH_BANNER_MAX) return { ...shown };
  const sorted = sortEntries(new Map(entries));
  let excess = sorted.length - MATCH_BANNER_MAX;
  const kept = sorted.filter(([k]) => {
    if (excess > 0 && !protectedKeys.has(k)) {
      excess -= 1;
      return false;
    }
    return true;
  });
  return Object.fromEntries(kept);
}

export function sanitizeBannerShown(raw: unknown): MatchBannerShown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const map = new Map<string, number>();
  for (const [k, t] of Object.entries(raw as Record<string, unknown>)) {
    if (!validKey(k) || typeof t !== "number" || !Number.isFinite(t) || t < 0) continue;
    map.set(k, t);
  }
  return normalize(map);
}

/** 합집합 — 같은 키는 더 이른(최초) 시각을 유지한다 */
export function mergeBannerShown(a: Readonly<MatchBannerShown>, b: Readonly<MatchBannerShown>): MatchBannerShown {
  const map = new Map<string, number>();
  for (const src of [a, b]) {
    for (const [k, t] of Object.entries(src)) {
      const prev = map.get(k);
      if (prev === undefined || t < prev) map.set(k, t);
    }
  }
  return normalize(map);
}

export function bannerShownHasExtra(local: Readonly<MatchBannerShown>, remote: Readonly<MatchBannerShown>): boolean {
  return Object.keys(local).some((k) => remote[k] === undefined);
}

export type UiPrefsMeta = { rev: string | null; shown: MatchBannerShown };

/** 서버 ui_prefs 원본에서 revision 과 표시 기록만 안전하게 읽는다 */
export function readUiPrefsMeta(raw: unknown): UiPrefsMeta {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { rev: null, shown: {} };
  const o = raw as Record<string, unknown>;
  const rev = typeof o[UI_PREFS_REV_FIELD] === "string" && o[UI_PREFS_REV_FIELD] ? (o[UI_PREFS_REV_FIELD] as string) : null;
  const banner = o[MATCH_BANNER_FIELD];
  const shown =
    banner && typeof banner === "object" && !Array.isArray(banner)
      ? sanitizeBannerShown((banner as Record<string, unknown>).shown)
      : {};
  return { rev, shown };
}

let revSeq = 0;
export function newPrefsRev(): string {
  revSeq += 1;
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2, 12);
  return `${Date.now().toString(36)}-${revSeq.toString(36)}-${rand}`;
}
