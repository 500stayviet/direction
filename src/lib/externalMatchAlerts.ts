/**
 * 외부 협업 매칭 앱 내부 알림(8-8 연결) — 내부 매칭 알림(teamAlerts)과 분리된 상태.
 * - 키는 `기준종류:기준ID:공개ID` 로, 내부 쌍 키와 섞이지 않는다.
 * - 첫 성공 스냅샷은 기준으로만 기록(알림 없음) — 과거 매칭이 한꺼번에 알림이 되지 않게 한다.
 * - 이후에는 한 번도 본 적 없는 쌍만 미확인 알림이 된다. 본 적 있는 쌍(known)은 누적해 두어
 *   제외 해제·실행 취소·재로그인·재동기화에서 다시 알림이 되지 않는다.
 * - 서버 오류·미로드는 반영하지 않는다(호출 측이 성공 스냅샷만 넘긴다).
 * ui_prefs에는 계정 공통 상태만 보낸다. D2의 최초 기기 기준과 미전송 확인은 별도로 관리한다.
 */
import type { AckSync } from "@/lib/alertAcknowledgements";
import { parseExternalEventKey } from "@/lib/externalMatchAck";
import { externalBannerKey } from "@/lib/matchBannerHistory";

export type ExternalBaseKind = "customer" | "property";

export type ExternalAlertPair = { baseKind: ExternalBaseKind; baseId: string; publicId: string };

export type ExternalUnseen = ExternalAlertPair & { key: string; since: number };

export type ExternalAlertState = {
  baselineDone: boolean;
  /** 지금까지 본(알림 판정을 거친) 쌍 키 누적 — 오래된 것부터 정렬 */
  known: string[];
  /** 확인(카드 열기·제외)한 쌍 키 — 다른 기기에서 먼저 확인한 쌍이 이 기기에서 알림이 되지 않게 병합한다 */
  read: string[];
  unseen: ExternalUnseen[];
};

/**
 * 계정별 ui_prefs 로 동기화하는 부분. 미확인(unseen)은 공개 ID 와 발생 시각만 담으며(상대 원본 정보 없음),
 * 다른 기기가 먼저 받은 알림이 새 기기에서 누락되지 않게 함께 보존한다.
 * 표시하기 전에는 항상 성공한 현재 서버 스냅샷으로 유효성을 다시 확인한다.
 */
export type ExternalAlertPrefs = Pick<ExternalAlertState, "baselineDone" | "known" | "read" | "unseen">;

/** 동기화하는 미확인 기록 상한 — 응답 상한(2만 쌍)과 같다 */
export const EXTERNAL_UNSEEN_MAX = 20_000;

/** known/read 누적 상한 — 넘으면 현재 스냅샷에 없는 가장 오래된 기록부터 덜어낸다(전체 초기화 안 함). */
export const EXTERNAL_KNOWN_MAX = 60_000;

export const emptyExternalState = (): ExternalAlertState => ({
  baselineDone: false,
  known: [],
  read: [],
  unseen: [],
});

export function externalPairKey(baseKind: ExternalBaseKind, baseId: string, publicId: string): string {
  return `${baseKind}:${baseId}:${publicId}`;
}

/**
 * 앱 안 알림 제목용 상대 업체명 맵 — 키는 알림 카드(unseen.key)와 같은 externalPairKey.
 * 쌍 식별 필드와 분리된 표시 전용 값이다(저장되는 알림 상태에 넣지 않는다).
 */
export function externalNameMap(
  pairs: readonly (ExternalAlertPair & { counterpartShopName?: string })[]
): Map<string, string> {
  const out = new Map<string, string>();
  for (const p of pairs) {
    if (p.counterpartShopName) out.set(externalPairKey(p.baseKind, p.baseId, p.publicId), p.counterpartShopName);
  }
  return out;
}

function sameStrings(a: readonly string[], b: readonly string[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false;
  return true;
}

function sameUnseen(a: readonly ExternalUnseen[], b: readonly ExternalUnseen[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) if (a[i].key !== b[i].key || a[i].since !== b[i].since) return false;
  return true;
}

/** 내용이 같으면 이전 객체를 그대로 돌려준다(불필요한 저장·알림 방지). */
function stable(prev: ExternalAlertState, next: ExternalAlertState): ExternalAlertState {
  return prev.baselineDone === next.baselineDone &&
    sameStrings(prev.known, next.known) &&
    sameStrings(prev.read, next.read) &&
    sameUnseen(prev.unseen, next.unseen)
    ? prev
    : next;
}

/** 상한을 넘으면 현재 스냅샷에 없는 오래된 기록부터 덜어낸다. 현재 쌍·미확인 쌍은 항상 보존한다. */
function trimOldest(list: string[], keep: ReadonlySet<string>): string[] {
  if (list.length <= EXTERNAL_KNOWN_MAX) return list;
  let excess = list.length - EXTERNAL_KNOWN_MAX;
  const out: string[] = [];
  for (const k of list) {
    if (excess > 0 && !keep.has(k)) {
      excess -= 1;
      continue;
    }
    out.push(k);
  }
  return out;
}

/** 성공한 서버 스냅샷을 상태에 반영한다. isExcluded 인 쌍은 알림으로 만들지 않는다. */
export function reconcileExternalAlerts(
  prev: ExternalAlertState,
  pairs: readonly ExternalAlertPair[],
  opts: { isExcluded: (p: ExternalAlertPair) => boolean; now: number }
): ExternalAlertState {
  const present = new Map<string, ExternalAlertPair>();
  for (const p of pairs) present.set(externalPairKey(p.baseKind, p.baseId, p.publicId), p);

  if (!prev.baselineDone) {
    // 최초 기준 — 이미 서버에서 읽음 기록이 합쳐진 뒤에만 호출된다(호출 측이 서버 준비를 기다린다)
    const known = [...new Set([...prev.known, ...present.keys()])];
    return stable(prev, {
      baselineDone: true,
      known: trimOldest(known, new Set(present.keys())),
      read: prev.read,
      unseen: [],
    });
  }

  const knownSet = new Set(prev.known);
  const readSet = new Set(prev.read);
  // 사라졌거나 제외·읽음 처리된 쌍은 미확인에서 뺀다(known 은 유지)
  const unseen: ExternalUnseen[] = prev.unseen.filter((u) => {
    const p = present.get(u.key);
    return Boolean(p) && !opts.isExcluded(p!) && !readSet.has(u.key);
  });
  const unseenKeys = new Set(unseen.map((u) => u.key));
  const known = [...prev.known];
  for (const [key, p] of present) {
    if (knownSet.has(key)) continue;
    knownSet.add(key);
    known.push(key);
    if (opts.isExcluded(p) || readSet.has(key) || unseenKeys.has(key)) continue;
    unseen.push({ ...p, key, since: opts.now });
  }
  const keep = new Set<string>([...present.keys(), ...unseenKeys]);
  return stable(prev, {
    baselineDone: true,
    known: trimOldest(known, keep),
    read: trimOldest(prev.read, keep),
    unseen,
  });
}

/**
 * 다른 기기와 병합 — 기준은 OR, known·read 는 합집합, 미확인은 합집합(발생 시각은 더 이른 쪽)에서
 * 읽음 처리된 쌍을 뺀다(읽음 우선). 원격 미확인 쌍은 known 에도 넣어 다시 신규가 되지 않게 한다.
 */
export function mergeExternalAlertPrefs(
  local: ExternalAlertState,
  remote: ExternalAlertPrefs
): ExternalAlertState {
  const read = [...new Set([...local.read, ...remote.read])];
  const readSet = new Set(read);
  const byKey = new Map<string, ExternalUnseen>();
  for (const u of [...local.unseen, ...remote.unseen]) {
    if (readSet.has(u.key)) continue;
    const prev = byKey.get(u.key);
    if (!prev || u.since < prev.since) byKey.set(u.key, u);
  }
  const unseen = [...byKey.values()].sort((a, b) => a.since - b.since || (a.key < b.key ? -1 : 1));
  const known = [...new Set([...local.known, ...remote.known, ...byKey.keys()])];
  return stable(local, {
    baselineDone: local.baselineDone || remote.baselineDone,
    known,
    read,
    unseen,
  });
}

function addRead(read: string[], keys: string[]): string[] {
  const set = new Set(read);
  const add = keys.filter((k) => !set.has(k));
  return add.length ? [...read, ...add] : read;
}

/** 쌍 하나를 확인 처리(카드 열기·제외). known 은 그대로라 다시 알림이 되지 않고, 읽음 기록은 다른 기기와 병합된다. */
export function markExternalPairSeen(
  prev: ExternalAlertState,
  baseKind: ExternalBaseKind,
  baseId: string,
  publicId: string
): ExternalAlertState {
  const key = externalPairKey(baseKind, baseId, publicId);
  const read = addRead(prev.read, [key]);
  const unseen = prev.unseen.some((u) => u.key === key) ? prev.unseen.filter((u) => u.key !== key) : prev.unseen;
  // 아직 알림이 되기 전에 먼저 열어 본 쌍도 known 에 넣어 나중에 신규 알림이 되지 않게 한다
  const known = prev.known.includes(key) ? prev.known : [...prev.known, key];
  return stable(prev, { ...prev, known, read, unseen });
}

/** 기준 기록 하나의 외부 알림을 모두 확인 처리한다. */
export function markExternalBaseSeen(
  prev: ExternalAlertState,
  baseKind: ExternalBaseKind,
  baseId: string
): ExternalAlertState {
  const hit = prev.unseen.filter((u) => u.baseKind === baseKind && u.baseId === baseId);
  if (hit.length === 0) return prev;
  return stable(prev, {
    ...prev,
    read: addRead(prev.read, hit.map((u) => u.key)),
    unseen: prev.unseen.filter((u) => !(u.baseKind === baseKind && u.baseId === baseId)),
  });
}

/** 탭 배지·배너용 — 미확인 알림이 있는 기준 기록 수(고객/매물 각각). 내부 알림과 같은 "기록 단위"다. */
export function externalBadgeCounts(state: ExternalAlertState): { customers: number; properties: number } {
  const c = new Set<string>();
  const p = new Set<string>();
  for (const u of state.unseen) (u.baseKind === "customer" ? c : p).add(u.baseId);
  return { customers: c.size, properties: p.size };
}

/** 기록 단위 총 개수 — 배너 문구용(탭 배지와 같은 단위) */
export function externalUnseenTotal(state: ExternalAlertState): number {
  const c = externalBadgeCounts(state);
  return c.customers + c.properties;
}

/** 리스트 카드용 — 한 기준 기록의 미확인 쌍 수 */
export function externalUnseenCountFor(
  state: ExternalAlertState,
  baseKind: ExternalBaseKind,
  baseId: string
): number {
  return state.unseen.filter((u) => u.baseKind === baseKind && u.baseId === baseId).length;
}

/** 기준 기록 하나의 미확인 공개 ID 목록 */
export function externalUnseenFor(
  state: ExternalAlertState,
  baseKind: ExternalBaseKind,
  baseId: string
): string[] {
  return state.unseen.filter((u) => u.baseKind === baseKind && u.baseId === baseId).map((u) => u.publicId);
}

/**
 * 리스트·상세 공통 미확인 공개 ID — 전역 알림의 미확인에 상세 조회로 확인된 신규 ID(observed)를 더한다.
 * 같은 공개 ID는 한 번만 세고, 이미 확인(read)한 쌍은 거른다.
 */
export function selectExternalUnseenIds(
  state: ExternalAlertState,
  observed: readonly string[],
  baseKind: ExternalBaseKind,
  baseId: string
): string[] {
  const out = externalUnseenFor(state, baseKind, baseId);
  if (observed.length === 0) return out;
  const seen = new Set(out);
  const readSet = new Set(state.read);
  for (const id of observed) {
    if (seen.has(id) || readSet.has(externalPairKey(baseKind, baseId, id))) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/** 지정한 미확인 공개 ID 들의 가장 최근 발생 시각(읽기 전용) — 시각 기록이 없으면 0 */
export function externalUnseenSince(
  state: ExternalAlertState,
  baseKind: ExternalBaseKind,
  baseId: string,
  ids: readonly string[]
): number {
  const want = new Set(ids);
  let max = 0;
  for (const u of state.unseen) {
    if (u.baseKind === baseKind && u.baseId === baseId && want.has(u.publicId)) max = Math.max(max, u.since);
  }
  return max;
}

/** 가장 먼저 생긴 미확인 알림 */
export function firstExternalUnseen(state: ExternalAlertState): ExternalUnseen | null {
  if (state.unseen.length === 0) return null;
  return state.unseen.reduce((a, b) => (b.since < a.since ? b : a));
}

/** 외부 알림 링크 — 본인 기준 상세 + 알림 진입 표시 + 공개 대상 ID(상대 원본 ID 는 쓰지 않는다). */
export function externalAlertHref(item: Pick<ExternalAlertPair, "baseKind" | "baseId" | "publicId">): string {
  const section = item.baseKind === "customer" ? "customers" : "properties";
  return `/${section}/${encodeURIComponent(item.baseId)}?extAlert=1&extTarget=${encodeURIComponent(item.publicId)}`;
}

/** 배너 이동 — 가장 먼저 생긴 알림의 링크 */
export function externalBannerHref(state: ExternalAlertState): string | null {
  const first = firstExternalUnseen(state);
  return first ? externalAlertHref(first) : null;
}

/** 링크의 대상 공개 ID 검증 — `nm_p_`/`nm_c_` 형식만 인정한다. */
export function parseExternalTarget(raw: string | null | undefined, baseKind: ExternalBaseKind): string | null {
  if (!raw) return null;
  const m = /^nm_([cp])_[A-Za-z0-9_-]{32}$/.exec(raw);
  if (!m) return null;
  // 고객 기준이면 대상은 외부 매물(p), 매물 기준이면 외부 고객(c)
  return m[1] === (baseKind === "customer" ? "p" : "c") ? raw : null;
}

// ---------------------------------------------------------------------------
// 저장소(계정별 localStorage + ui_prefs 동기화 연결) + 구독
// ---------------------------------------------------------------------------

const STORAGE_PREFIX = "realty_ext_match_alerts_v1";
type Listener = () => void;
const listeners = new Set<Listener>();
let currentUser: string | null = null;
let state: ExternalAlertState = emptyExternalState();
/** 서버 ui_prefs 를 읽어 병합한 뒤에만 최초 기준을 잡는다 */
let serverReadyFor: string | null = null;
/** 성공한 현재 스냅샷으로 유효성을 확인했는가(계정별) */
let validatedFor: string | null = null;
let lastSnapshot: {
  uid: string;
  pairs: readonly ExternalAlertPair[];
  isExcluded: (p: ExternalAlertPair) => boolean;
} | null = null;
let pending: {
  uid: string;
  pairs: readonly ExternalAlertPair[];
  isExcluded: (p: ExternalAlertPair) => boolean;
} | null = null;
/**
 * 상세에서 정상 조회로 확인한 신규 공개 ID — 메모리 전용(저장·전송 안 함, 공개 ID만 보관).
 * 키는 기준 종류+기준 ID, 값은 그 조회의 금액 조건 서명과 신규 ID. 계정이 바뀌면 비운다.
 */
let detailObserved = new Map<string, { sig: string; authEpoch: number; ids: string[] }>();
let detailVersion = 0;
/**
 * 현재 검증된 서버 스냅샷의 유효 쌍(제외·중복 제거) — 기준 종류·ID별 공개 ID. 메모리 전용이며 읽음 상태는 담지 않는다
 * (읽음은 조회 시점의 현재 state.read 로 거른다). 계정이 바뀌면 비운다.
 */
let candidateIndex = new Map<string, string[]>();
let onLocalChange: (() => void) | null = null;
let onServerNeeded: ((uid: string) => void) | null = null;

// D2 전용. 원격 known은 이 기기가 실제로 관찰한 기준이 아니다.
type DeviceBaseline = { known: string[]; initial: string[] };
let baseline: DeviceBaseline | null = null;
let device: {
  uid: string;
  sync: AckSync;
  pendingKeys: string[];
  hydrated: boolean;
  confirmed: Set<string>;
  isCurrent: () => boolean;
} | null = null;
let refreshRequest: { uid: string; refresh: () => void } | null = null;

export function onExternalRefreshNeeded(uid: string, refresh: () => void) {
  const entry = { uid, refresh };
  refreshRequest = entry;
  return () => { if (refreshRequest === entry) refreshRequest = null; };
}

/** 새 설치의 첫 조회에 이미 있던 쌍은 배지만 복원한다. 기존 설치의 미표시 대기는 유지한다. */
export function externalBannerCandidates(uid: string, snapshot: ExternalAlertState): ExternalAlertState {
  if (device?.uid !== uid || !baseline?.initial.length) return snapshot;
  const initial = new Set(baseline.initial);
  return { ...snapshot, unseen: snapshot.unseen.filter((u) => !initial.has(u.key)) };
}

export function canAdmitExternalBanner(uid: string, eventKey: string): boolean {
  return device?.uid === uid && !!parseExternalEventKey(eventKey) && device.isCurrent() && device.sync.canAdmit("external", eventKey)
    && validatedFor === uid && !baseline?.initial.includes(eventKey.slice(4))
    && view.unseen.some((u) => externalBannerKey(u.key) === eventKey);
}

/** 복귀 때 현재 후보를 다시 조회할 때까지 이전 응답으로 입장시키지 않는다. */
export function invalidateExternalSnapshot(uid: string) {
  if (device?.uid !== uid || uid !== currentUser) return;
  validatedFor = null;
  lastSnapshot = null;
  pending = null;
  candidateIndex.clear();
  detailObserved.clear();
  detailVersion += 1;
  refreshView();
  listeners.forEach((fn) => fn());
  if (refreshRequest?.uid === uid) refreshRequest.refresh();
}

/** 활성 게이트 안에서만 연결한다. 서버 확인은 설정에 병합하고, 전송 대기는 화면에만 반영한다. */
export function attachExternalAckSync(uid: string, sync: AckSync, isCurrent: () => boolean) {
  ensureExternalAlertsUser(uid);
  const session: NonNullable<typeof device> = {
    uid, sync, pendingKeys: [], hydrated: false, confirmed: new Set(), isCurrent,
  };
  device = session;
  const live = () => device === session && currentUser === uid && isCurrent();
  const apply = () => {
    if (!live()) return;
    const confirmed: string[] = [];
    const nextPending: string[] = [];
    for (const eventKey of sync.ackedKeys("external")) {
      if (!parseExternalEventKey(eventKey)) continue;
      const target = sync.isServerAcknowledged("external", eventKey) ? confirmed : nextPending;
      target.push(eventKey.slice(4));
    }
    const fresh = confirmed.filter((k) => !session.confirmed.has(k));
    const firstReady = !session.hydrated && sync.isReady();
    if (firstReady) session.hydrated = true;
    const pendingChanged = !sameStrings(nextPending, session.pendingKeys);
    const push = fresh.some((k) => session.pendingKeys.includes(k));
    session.pendingKeys = nextPending;
    session.confirmed = new Set(confirmed);
    const next = fresh.length ? mergeExternalAlertPrefs(state, {
      ...emptyExternalState(), known: fresh, read: fresh,
    }) : state;
    if (next !== state) set(next, { syncRemote: push });
    else if (pendingChanged || firstReady) {
      detailVersion += 1;
      refreshView();
      listeners.forEach((fn) => fn());
    }
  };
  const off = sync.onChange(apply);
  const offRejected = sync.onRejected((kind, key) => {
    const pair = parseExternalEventKey(key);
    if (!live() || kind !== "external" || !pair) return;
    // 거절은 읽음이 아니다. 다른 공개 ID의 표시·타이머는 그대로 두고 해당 후보만 거둔다.
    dropObserved(pair.baseKind, pair.baseId, [pair.publicId]);
    const without = (p: ExternalAlertPair) => externalPairKey(p.baseKind, p.baseId, p.publicId) !== key.slice(4);
    if (pending) pending = { ...pending, pairs: pending.pairs.filter(without) };
    if (lastSnapshot) applyExternalSnapshot(uid, lastSnapshot.pairs.filter(without), lastSnapshot.isExcluded);
    if (refreshRequest?.uid === uid) refreshRequest.refresh();
  });
  apply();
  return () => {
    off();
    offRejected();
    if (device !== session) return;
    device = null;
    refreshView();
    listeners.forEach((fn) => fn());
  };
}

/** 서버 설정 준비 전에 스냅샷이 도착하면 알린다 — userUiPrefs 가 기존 백오프 재조회에 연결한다. */
export function setExternalServerNeededHandler(fn: ((uid: string) => void) | null) {
  onServerNeeded = fn;
}

/** userUiPrefs 가 등록 — 로컬 변경이 생기면 계정 설정 저장을 예약한다(순환 import 방지). */
export function setExternalAlertsChangeHandler(fn: (() => void) | null) {
  onLocalChange = fn;
}

function storageKey(uid: string) {
  return `${STORAGE_PREFIX}:${uid}`;
}

function strings(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((k): k is string => typeof k === "string") : [];
}

function sanitizeUnseen(v: unknown): ExternalUnseen[] {
  if (!Array.isArray(v)) return [];
  const out = new Map<string, ExternalUnseen>();
  for (const u of v as Partial<ExternalUnseen>[]) {
    if (
      !u ||
      (u.baseKind !== "customer" && u.baseKind !== "property") ||
      typeof u.baseId !== "string" ||
      !u.baseId ||
      typeof u.publicId !== "string" ||
      !u.publicId ||
      typeof u.since !== "number" ||
      !Number.isFinite(u.since)
    ) {
      continue;
    }
    // 키는 값에서 다시 만든다 — 저장된 키를 믿지 않는다
    const key = externalPairKey(u.baseKind, u.baseId, u.publicId);
    const prev = out.get(key);
    if (!prev || u.since < prev.since) out.set(key, { baseKind: u.baseKind, baseId: u.baseId, publicId: u.publicId, key, since: u.since });
    if (out.size >= EXTERNAL_UNSEEN_MAX) break;
  }
  return [...out.values()];
}

/** 원격·저장소 값 검증 */
export function sanitizeExternalPrefs(raw: unknown): ExternalAlertPrefs {
  const o = (raw && typeof raw === "object" ? raw : {}) as Partial<ExternalAlertPrefs>;
  return {
    baselineDone: o.baselineDone === true,
    known: [...new Set(strings(o.known))],
    read: [...new Set(strings(o.read))],
    unseen: sanitizeUnseen(o.unseen),
  };
}

function load(uid: string): ExternalAlertState {
  try {
    if (typeof window === "undefined" || !window.localStorage) return emptyExternalState();
    const raw = window.localStorage.getItem(storageKey(uid));
    if (!raw) return emptyExternalState();
    const parsed = JSON.parse(raw);
    const stored = sanitizeExternalPrefs(parsed);
    // 구 설치의 기준·미표시 대기는 승계한다. 새 설치의 원격 기준만 저장된 경우는 구별한다.
    if (parsed?.deviceBaseline) {
      baseline = { known: strings(parsed.deviceBaseline.known), initial: strings(parsed.deviceBaseline.initial) };
    } else if (stored.baselineDone && parsed?.deviceBaseline !== null) {
      baseline = { known: stored.known, initial: [] };
    }
    return stored;
  } catch {
    return emptyExternalState();
  }
}

function persist() {
  if (!currentUser) return;
  try {
    const saved = device ? { ...state, deviceBaseline: baseline } : state;
    window.localStorage.setItem(storageKey(currentUser), JSON.stringify(saved));
  } catch {
    /* 저장 불가 환경 — 메모리 상태만 유지 */
  }
}

/**
 * 화면에 보이는 상태 — 성공한 현재 서버 스냅샷으로 유효성을 확인하기 전에는 미확인을 보여주지 않는다
 * (병합으로 들어온 다른 기기의 미확인이 이미 사라진 쌍일 수 있다).
 */
let view: ExternalAlertState = state;
const EMPTY_VIEW: ExternalAlertState = emptyExternalState();

function refreshView() {
  view = isExternalAlertsReady(currentUser) ? state : state.unseen.length === 0 ? state : { ...state, unseen: [] };
  if (device && (device.pendingKeys.length || device.confirmed.size)) {
    // 오래된 설정이나 read 상한 정리가 확인을 되살리지 않게 한다.
    const read = new Set([...view.read, ...device.confirmed, ...device.pendingKeys]);
    if (read.size !== view.read.length) {
      view = { ...view, read: [...read], unseen: view.unseen.filter((u) => !read.has(u.key)) };
    }
  }
}

/** 내용이 바뀐 경우에만 저장·알림. syncRemote=true 면 계정 설정 저장을 예약한다. */
function set(next: ExternalAlertState, opts: { syncRemote: boolean }) {
  if (next === state) return;
  const prefsChanged =
    next.baselineDone !== state.baselineDone ||
    !sameStrings(next.known, state.known) ||
    !sameStrings(next.read, state.read) ||
    !sameUnseen(next.unseen, state.unseen);
  state = next;
  persist();
  refreshView();
  listeners.forEach((fn) => fn());
  if (opts.syncRemote && prefsChanged) onLocalChange?.();
}

/** 현재 계정의 외부 미확인 목록이 서버 성공 조회로 검증됐는가 — 저장값·기준(baseline)만으로는 준비로 보지 않는다 */
export function isExternalAlertsReady(uid: string | null | undefined): boolean {
  return !!uid && uid === currentUser && validatedFor === uid && (!device || device.hydrated);
}

export function subscribeExternalAlerts(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * 계정별 스냅샷 — 현재 저장소가 그 계정의 상태일 때만 돌려준다(계정 전환 직후 이전 계정 상태 차단).
 * uid 를 생략하면 현재 저장소 계정의 상태를 돌려준다.
 */
export function getExternalAlertsSnapshot(uid?: string | null): ExternalAlertState {
  if (uid !== undefined && (uid ?? null) !== currentUser) return EMPTY_VIEW;
  return view;
}

/** 계정 설정(ui_prefs)으로 보낼 부분 */
export function getExternalPrefsSnapshot(): ExternalAlertPrefs {
  return { baselineDone: state.baselineDone, known: state.known, read: state.read, unseen: state.unseen };
}

/** 계정이 바뀌면 이전 계정의 상태·대기 중 응답·서버 준비 표시를 버리고 새 계정의 저장 상태를 읽는다. */
export function ensureExternalAlertsUser(uid: string | null | undefined) {
  const next = uid ?? null;
  if (next === currentUser) return;
  currentUser = next;
  device = null;
  baseline = null;
  pending = null;
  lastSnapshot = null;
  validatedFor = null;
  serverReadyFor = null;
  detailObserved = new Map();
  candidateIndex = new Map();
  detailVersion += 1;
  state = next ? load(next) : emptyExternalState();
  refreshView();
  listeners.forEach((fn) => fn());
}

/** 금액 조건(sig)마다 따로 보관한다 — 기본 범위 보기·조건 전환이 다른 조건의 관측을 지우지 않게 */
function detailKey(baseKind: ExternalBaseKind, baseId: string, sig: string) {
  return `${baseKind}:${baseId}:${sig}`;
}

function detailKeysFor(baseKind: ExternalBaseKind, baseId: string): string[] {
  const prefix = `${baseKind}:${baseId}:`;
  return [...detailObserved.keys()].filter((k) => k.startsWith(prefix));
}

/** 상세 조회 결과 관측 — ids 가 비면 해당 기준의 관측을 지운다(정상 조회에서 신규가 없음). */
export function setExternalDetailObserved(
  uid: string | null | undefined,
  baseKind: ExternalBaseKind,
  baseId: string,
  sig: string,
  ids: readonly string[],
  authEpoch: number
) {
  if (!uid || uid !== currentUser) return;
  const key = detailKey(baseKind, baseId, sig);
  const prev = detailObserved.get(key);
  if (ids.length === 0) {
    if (!prev) return;
    detailObserved.delete(key);
  } else {
    if (prev && prev.sig === sig && prev.authEpoch === authEpoch && sameStrings(prev.ids, ids)) return;
    detailObserved.delete(key);
    detailObserved.set(key, { sig, authEpoch, ids: [...ids] });
    if (detailObserved.size > 100) {
      const oldest = detailObserved.keys().next().value;
      if (oldest !== undefined) detailObserved.delete(oldest);
    }
  }
  detailVersion += 1;
  listeners.forEach((fn) => fn());
}

/** 권한 철회·대상 없음 등 확인된 상태에서 지난 관측을 버린다. */
export function clearExternalDetailObserved(
  uid: string | null | undefined,
  baseKind: ExternalBaseKind,
  baseId: string
) {
  if (!uid || uid !== currentUser) return;
  const keys = detailKeysFor(baseKind, baseId);
  if (keys.length === 0) return;
  keys.forEach((k) => detailObserved.delete(k));
  detailVersion += 1;
  listeners.forEach((fn) => fn());
}

export function getExternalDetailVersion(): number {
  return detailVersion;
}

export function clearExternalDetailObservations(uid: string | null) {
  if (!uid || uid !== currentUser || detailObserved.size === 0) return;
  detailObserved.clear();
  detailVersion += 1;
  listeners.forEach((fn) => fn());
}

export function getExternalDetailObserved(
  uid: string | null, baseKind: ExternalBaseKind, baseId: string, sig: string, authEpoch: number
): readonly string[] {
  if (!uid || uid !== currentUser) return [];
  const observed = detailObserved.get(detailKey(baseKind, baseId, sig));
  return observed && observed.authEpoch === authEpoch ? observed.ids : [];
}

/** 원격 병합 결과 반영 — 서버로 되보내지 않는다. 성공한 스냅샷이 있으면 곧바로 유효성을 다시 확인한다. */
export function applyExternalPrefsFromRemote(merged: ExternalAlertPrefs) {
  const next = mergeExternalAlertPrefs(state, merged);
  const snap = lastSnapshot;
  if (snap && snap.uid === currentUser && serverReadyFor === currentUser) {
    // 병합으로 들어온 미확인 중 사라졌거나 제외된 쌍은 바로 정리한다
    set(reconcileExternalAlerts(next, snap.pairs, { isExcluded: snap.isExcluded, now: Date.now() }), { syncRemote: !device });
    return;
  }
  set(next, { syncRemote: false });
}

/** 현재 로컬과 원격 값을 병합한 계정 설정(순수) — userUiPrefs 병합에서 쓴다. */
export function mergeExternalPrefsValues(
  local: ExternalAlertPrefs,
  remote: ExternalAlertPrefs
): ExternalAlertPrefs {
  const m = mergeExternalAlertPrefs(local, remote);
  return { baselineDone: m.baselineDone, known: m.known, read: m.read, unseen: m.unseen };
}

/** 서버 설정 준비를 기다리는 첫 스냅샷이 있는가 — 읽기 실패 시 재시도 판단용 */
export function hasPendingExternalBaseline(uid: string): boolean {
  return pending !== null && pending.uid === uid && serverReadyFor !== uid;
}

/** 서버 설정을 읽어 병합한 뒤 호출 — 대기 중인 첫 스냅샷이 있으면 이제 기준으로 처리한다. */
export function markExternalServerReady(uid: string) {
  if (uid !== currentUser) return;
  serverReadyFor = uid;
  const p = pending;
  pending = null;
  if (p && p.uid === uid) applyExternalSnapshot(p.uid, p.pairs, p.isExcluded);
}

/** 현재 스냅샷으로 후보 인덱스를 교체한다. 내용이 바뀌었으면 true. */
function replaceCandidateIndex(
  pairs: readonly ExternalAlertPair[],
  isExcluded: (p: ExternalAlertPair) => boolean
): boolean {
  const next = new Map<string, string[]>();
  const seen = new Set<string>();
  for (const p of pairs) {
    const key = externalPairKey(p.baseKind, p.baseId, p.publicId);
    if (seen.has(key) || isExcluded(p)) continue;
    seen.add(key);
    const bk = `${p.baseKind}:${p.baseId}`;
    const list = next.get(bk);
    if (list) list.push(p.publicId);
    else next.set(bk, [p.publicId]);
  }
  let same = next.size === candidateIndex.size;
  if (same) {
    for (const [k, ids] of next) {
      const old = candidateIndex.get(k);
      if (!old || !sameStrings(old, ids)) {
        same = false;
        break;
      }
    }
  }
  if (same) return false;
  candidateIndex = next;
  return true;
}

/**
 * 카드·상세 공통 미확인 조회 — 현재 계정이 서버 스냅샷으로 검증된 경우에만 후보(최초 동기화 때 known 에만 남은 쌍 포함)를
 * 알림 미확인·상세 관측과 합친다. 읽음 우선·중복 제거는 selectExternalUnseenIds 가 맡는다.
 */
export function selectExternalCardUnseenIds(
  uid: string | null | undefined,
  baseKind: ExternalBaseKind,
  baseId: string,
  observed: readonly string[]
): string[] {
  if (!isExternalAlertsReady(uid)) return [];
  const candidates = candidateIndex.get(`${baseKind}:${baseId}`) ?? [];
  return selectExternalUnseenIds(view, candidates.length ? [...candidates, ...observed] : observed, baseKind, baseId);
}

/** 성공한 스냅샷 적용 — 현재 계정과 같은 계정의 응답만 받고, 서버 설정이 준비되기 전에는 보류한다. */
export function applyExternalSnapshot(
  uid: string,
  pairs: readonly ExternalAlertPair[],
  isExcluded: (p: ExternalAlertPair) => boolean,
  now: number = Date.now()
): boolean {
  if (uid !== currentUser) return false;
  // 설정 병합을 기다리는 동안 재시작해도 첫 성공 이후의 추가분을 잃지 않게 기기 기준만 보존한다.
  if (device && !baseline) {
    const initial = pairs.map((p) => externalPairKey(p.baseKind, p.baseId, p.publicId));
    baseline = { known: initial, initial };
    persist();
  }
  if (serverReadyFor !== uid) {
    pending = { uid, pairs, isExcluded }; // 서버 상태 준비 후 최초 기준을 잡는다
    onServerNeeded?.(uid);
    return false;
  }
  lastSnapshot = { uid, pairs, isExcluded };
  const wasValidated = validatedFor === uid;
  validatedFor = uid;
  const oldIndex = candidateIndex;
  const indexChanged = replaceCandidateIndex(pairs, isExcluded);
  if (device && indexChanged) {
    for (const [key, observed] of detailObserved) {
      const base = key.slice(0, key.indexOf(":", key.indexOf(":") + 1));
      const before = new Set(oldIndex.get(base));
      const after = new Set(candidateIndex.get(base));
      const ids = observed.ids.filter((id) => !before.has(id) || after.has(id));
      if (ids.length !== observed.ids.length) detailObserved.set(key, { ...observed, ids });
    }
  }
  if (indexChanged) detailVersion += 1;
  let next: ExternalAlertState;
  if (device && baseline) {
    const previousKnown = baseline.known;
    const local = reconcileExternalAlerts({ ...state, baselineDone: true, known: baseline.known }, pairs, { isExcluded, now });
    baseline.known = local.known;
    const known = [...new Set([...state.known, ...local.known])];
    next = stable(state, { ...local, known: trimOldest(known, new Set(local.known)) });
    if (next === state && !sameStrings(previousKnown, local.known)) persist();
  } else {
    next = reconcileExternalAlerts(state, pairs, { isExcluded, now });
  }
  if (next === state && indexChanged) listeners.forEach((fn) => fn());
  if (next !== state) {
    set(next, { syncRemote: true }); // 저장·화면 갱신·알림을 한 번에
  } else {
    // 내용은 같아도 유효성 확인 상태가 바뀌었을 수 있어 화면 상태만 다시 계산한다
    const prev = view;
    refreshView();
    // 내용이 같아도 첫 성공 검증(준비 상태 변경)은 구독자에게 알린다
    if (view !== prev || !wasValidated) listeners.forEach((fn) => fn());
  }
  return true;
}

/** uid 는 호출한 화면의 계정 — 현재 저장소 계정과 다르면(계정 전환 직후) 무시한다. */
export function markExternalPairSeenNow(
  uid: string | null | undefined,
  baseKind: ExternalBaseKind,
  baseId: string,
  publicId: string,
  manualRange = false
) {
  if (!uid || uid !== currentUser) return;
  const key = externalPairKey(baseKind, baseId, publicId);
  // 수동 금액 범위에만 있는 상세 항목은 자동 알림이 아니므로 기존 설정 경로로만 확인한다.
  if (device && (!manualRange || candidateIndex.get(`${baseKind}:${baseId}`)?.includes(publicId))) {
    const eventKey = externalBannerKey(key);
    if (!device.isCurrent() || !eventKey || !parseExternalEventKey(eventKey) || view.read.includes(key)) return;
    device.sync.acknowledge({ kind: "external", key: eventKey });
    return;
  }
  dropObserved(baseKind, baseId, [publicId]);
  set(markExternalPairSeen(state, baseKind, baseId, publicId), { syncRemote: true });
}

function dropObserved(baseKind: ExternalBaseKind, baseId: string, ids: readonly string[]) {
  let changed = false;
  for (const key of detailKeysFor(baseKind, baseId)) {
    const prev = detailObserved.get(key);
    if (!prev) continue;
    const rest = ids.length ? prev.ids.filter((x) => !ids.includes(x)) : [];
    if (rest.length === prev.ids.length) continue;
    if (rest.length) detailObserved.set(key, { ...prev, ids: rest });
    else detailObserved.delete(key);
    changed = true;
  }
  if (!changed) return;
  detailVersion += 1;
  listeners.forEach((fn) => fn());
}

export function markExternalBaseSeenNow(uid: string | null | undefined, baseKind: ExternalBaseKind, baseId: string) {
  if (!uid || uid !== currentUser) return;
  dropObserved(baseKind, baseId, []);
  set(markExternalBaseSeen(state, baseKind, baseId), { syncRemote: true });
}
