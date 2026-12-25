import type { NetworkMatchItem } from "./networkMatchClient";

// v3: 대출·보증보험 공개 필드 추가 — 이전 버전 캐시는 읽지 않는다
const STORAGE_KEY = "direction.network-match-snapshots.v3";

/** 허용값("유"/"무")만 통과 — 그 밖의 값은 캐시에 남기지 않는다 */
const yesNoOrNull = (v: unknown): "유" | "무" | null | undefined =>
  v === undefined ? undefined : v === "유" || v === "무" ? v : null;
export const NETWORK_SNAPSHOT_MAX_AGE_MS = 5 * 60_000;
const MAX_ENTRIES = 20;
const MAX_STORAGE_CHARS = 250_000;
const SNAPSHOT_REWRITE_INTERVAL_MS = 60_000;

/** version: 이 목록을 받은 조회 버전. 없으면 다음 확인은 전체 조회다. */
type Snapshot = { key: string; savedAt: number; matches: NetworkMatchItem[]; version?: string };
type StorageAccess = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function networkMatchSnapshotKey(
  userId: string,
  kind: "customer" | "property",
  id: string,
  filter: string
): string {
  return JSON.stringify([userId, kind, id, filter]);
}

function load(storage: StorageAccess, now: number): Snapshot[] {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw || raw.length > MAX_STORAGE_CHARS) return [];
    const entries: unknown = JSON.parse(raw);
    if (!Array.isArray(entries)) return [];
    return entries.filter((entry): entry is Snapshot =>
      entry && typeof entry.key === "string" && Number.isFinite(entry.savedAt) &&
      entry.savedAt <= now && now - entry.savedAt < NETWORK_SNAPSHOT_MAX_AGE_MS &&
      Array.isArray(entry.matches)
    );
  } catch {
    return [];
  }
}

export function readNetworkMatchSnapshot(storage: StorageAccess, key: string, now = Date.now()): NetworkMatchItem[] | null {
  return load(storage, now).find((entry) => entry.key === key)?.matches ?? null;
}

export function readNetworkMatchSnapshotVersion(storage: StorageAccess, key: string, now = Date.now()): string | null {
  const version = load(storage, now).find((entry) => entry.key === key)?.version;
  return typeof version === "string" && version ? version : null;
}

function persist(storage: StorageAccess, entries: Snapshot[]) {
  try {
    if (!entries.length) {
      storage.removeItem(STORAGE_KEY);
      return;
    }
    const raw = JSON.stringify(entries);
    if (raw.length <= MAX_STORAGE_CHARS) storage.setItem(STORAGE_KEY, raw);
  } catch {
    // 브라우저 저장소 제한 상황에서도 조회 결과는 화면 상태로 표시한다.
  }
}

export function saveNetworkMatchSnapshot(
  storage: StorageAccess, key: string, matches: NetworkMatchItem[], now = Date.now(),
  version: string | null = null
) {
  const sanitized = matches.map((item): NetworkMatchItem => {
    const common = {
      publicId: item.publicId, roomType: item.roomType, buildingKind: item.buildingKind,
      dealType: item.dealType, areaBand: item.areaBand, roomCount: item.roomCount,
      bathroomCount: item.bathroomCount, moveInLabel: item.moveInLabel,
      agency: { name: item.agency.name, phone: null }, registeredDate: item.registeredDate,
      ...(item.teamPrivate === true ? { teamPrivate: true as const } : {}),
      ...(item.cachedPhoneAvailable || (item.agency.phone && /^[0-9]{8,11}$/.test(item.agency.phone))
        ? { cachedPhoneAvailable: true }
        : {}),
    };
    return "preferredRegions" in item ? {
      ...common,
      deposit: { from: item.deposit.from, to: item.deposit.to },
      monthlyRent: { from: item.monthlyRent.from, to: item.monthlyRent.to },
      preferredRegions: item.preferredRegions, wantsParking: item.wantsParking,
      wantsElevator: item.wantsElevator, hasPet: item.hasPet,
      wantsLoan: yesNoOrNull(item.wantsLoan), wantsInsurance: yesNoOrNull(item.wantsInsurance),
    } : {
      ...common,
      deposit: item.deposit, monthlyRent: item.monthlyRent, region: item.region,
      maintenanceFee: item.maintenanceFee, options: item.options,
      maintenanceIncludes: item.maintenanceIncludes, parking: item.parking,
      elevator: item.elevator, petAllowed: item.petAllowed,
      loan: yesNoOrNull(item.loan), insurance: yesNoOrNull(item.insurance),
    };
  });
  const entries = load(storage, now);
  const prior = entries.find((entry) => entry.key === key);
  if (prior && now - prior.savedAt < SNAPSHOT_REWRITE_INTERVAL_MS &&
    (prior.version ?? null) === version &&
    JSON.stringify(prior.matches) === JSON.stringify(sanitized)) return;
  const previous = entries.filter((entry) => entry.key !== key);
  const snapshot: Snapshot = { key, savedAt: now, matches: sanitized, ...(version ? { version } : {}) };
  if (JSON.stringify(snapshot).length + 2 > MAX_STORAGE_CHARS) {
    persist(storage, previous);
    return;
  }
  const next = [snapshot, ...previous].slice(0, MAX_ENTRIES);
  while (JSON.stringify(next).length > MAX_STORAGE_CHARS) next.pop();
  persist(storage, next);
}

export function removeNetworkMatchSnapshot(storage: StorageAccess, key: string, now = Date.now()) {
  persist(storage, load(storage, now).filter((entry) => entry.key !== key));
}

export function clearNetworkMatchSnapshots(storage: StorageAccess) {
  persist(storage, []);
  try { storage.removeItem("direction.network-match-snapshots.v2"); } catch { /* 저장소 제한은 무시 */ }
}

/** 순서와 값이 같은 카드에는 기존 참조를 유지한다. */
export function reconcileNetworkMatchSnapshot<T extends NetworkMatchItem>(previous: T[] | null, incoming: T[]): T[] {
  if (!previous) return incoming;
  const known = new Map(previous.map((item) => [item.publicId, item]));
  const next = incoming.map((item) => {
    const existing = known.get(item.publicId);
    return existing && JSON.stringify(existing) === JSON.stringify(item) ? existing : item;
  });
  return next.length === previous.length && next.every((item, index) => item === previous[index]) ? previous : next;
}
