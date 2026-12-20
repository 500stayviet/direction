/**
 * 채팅 미읽음(8-9) — 앱 전역 계정별 단일 상태, 알림 판정, 실제 읽음 큐.
 * 서버가 계산한 전체 집계(합계·방별)만 쓴다. 목록 페이지(더 보기)와 무관하다.
 * 이 모듈은 화면 표시 알림용 폴링 상태이며 OS 푸시·실시간 보장은 하지 않는다.
 */

import type { AckSync } from "@/lib/alertAcknowledgements";
import { parseChatEventKey, validateChatKeys } from "@/lib/chatAck";
import { clearCounterpartNames, removeChatCounterpartName } from "@/lib/counterpartNames";

export const UNREAD_POLL_MS = 5_000;
/** 서버가 한 번에 받는 읽음 ID 상한 */
export const READ_BATCH_MAX = 100;

export type UnreadRow = { threadId: string; unreadCount: number };
export type UnreadMatchLink = { baseKind: "customer" | "property"; baseId: string; targetPublicId: string };
/** 방의 마지막 유효 수신 미읽음 메시지 위치 — at 은 UTC 고정 폭 마이크로초 문자열(Date 로 바꾸면 정밀도를 잃는다) */
export type UnreadPosition = { at: string; messageId: string };
export type UnreadSnapshot = {
  total: number;
  byThread: Readonly<Record<string, number>>;
  matchByThread?: Readonly<Record<string, UnreadMatchLink>>;
  /** 선택(048) — 없으면 개수 증가만으로 감지한다(구 서버 호환) */
  positionByThread?: Readonly<Record<string, UnreadPosition>>;
  keysByThread?: Readonly<Record<string, readonly string[]>>;
};

const POSITION_AT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;
const POSITION_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 형식이 올바른 위치만(시각·ID 모두 엄격) — 아니면 null */
export function parseUnreadPosition(v: unknown): UnreadPosition | null {
  const p = v as { at?: unknown; messageId?: unknown } | null;
  if (!p || typeof p !== "object" || typeof p.at !== "string" || typeof p.messageId !== "string") return null;
  if (!POSITION_AT_RE.test(p.at) || !POSITION_ID_RE.test(p.messageId)) return null;
  return { at: p.at, messageId: p.messageId.toLowerCase() };
}

/** (시각, ID) 순서 비교 — 고정 폭 문자열이라 사전순이 곧 시간순(마이크로초까지), 같은 시각이면 ID 순 */
export function compareUnreadPosition(a: UnreadPosition, b: UnreadPosition): number {
  if (a.at !== b.at) return a.at < b.at ? -1 : 1;
  return a.messageId === b.messageId ? 0 : a.messageId < b.messageId ? -1 : 1;
}

export function unreadForMatch(snap: UnreadSnapshot | null, baseKind: UnreadMatchLink["baseKind"], baseId: string, targetPublicId: string): number {
  let count = 0;
  for (const [threadId, link] of Object.entries(snap?.matchByThread ?? {})) {
    if (link.baseKind === baseKind && link.baseId === baseId && link.targetPublicId === targetPublicId) count += snap?.byThread[threadId] ?? 0;
  }
  return count;
}

export const EMPTY_UNREAD: UnreadSnapshot = Object.freeze({ total: 0, byThread: Object.freeze({}) });

/** 0 이상 안전 정수 */
export function isCount(v: unknown): v is number {
  return typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
}

/** 서버 응답(total, threads)을 검증해 스냅샷으로 — 하나라도 이상하면 null(성공·0 으로 다루지 않는다). */
export function parseUnreadResponse(json: unknown): UnreadSnapshot | null {
  const o = json as { exact?: unknown; total?: unknown; threads?: unknown } | null;
  if (!o || typeof o !== "object" || !isCount(o.total) || !Array.isArray(o.threads)) return null;
  const keysByThread: Record<string, string[]> = {};
  const by: Record<string, number> = {};
  const matchByThread: Record<string, UnreadMatchLink> = {};
  const positionByThread: Record<string, UnreadPosition> = {};
  let sum = 0;
  for (const r of o.threads as { threadId?: unknown; unreadCount?: unknown; match?: unknown; notificationKeys?: unknown; lastUnread?: unknown }[]) {
    if (!r || typeof r.threadId !== "string" || r.threadId === "" || !isCount(r.unreadCount) || r.unreadCount < 1) {
      return null;
    }
    if (Object.prototype.hasOwnProperty.call(by, r.threadId)) return null; // 중복 방
    by[r.threadId] = r.unreadCount;
    if (r.match && typeof r.match === "object") {
      const m = r.match as Partial<UnreadMatchLink>;
      if ((m.baseKind === "customer" || m.baseKind === "property") && typeof m.baseId === "string" && m.baseId && typeof m.targetPublicId === "string" &&
          (m.baseKind === "customer" ? /^nm_p_[A-Za-z0-9_-]{32}$/ : /^nm_c_[A-Za-z0-9_-]{32}$/).test(m.targetPublicId)) {
        matchByThread[r.threadId] = { baseKind: m.baseKind, baseId: m.baseId, targetPublicId: m.targetPublicId };
      }
    }
    // 위치는 선택 — 누락·형식 오류는 위치만 생략하고 집계는 그대로 받는다
    const pos = parseUnreadPosition(r.lastUnread);
    if (pos) positionByThread[r.threadId] = pos;
    if (o.exact === true) {
      if (!validateChatKeys(r.threadId, r.notificationKeys, r.unreadCount, pos ?? undefined)) return null;
      keysByThread[r.threadId] = r.notificationKeys;
    }
    sum += r.unreadCount;
    if (!Number.isSafeInteger(sum)) return null;
  }
  if (sum !== o.total) return null;
  return {
    total: o.total,
    byThread: by,
    ...(o.exact === true ? { keysByThread } : {}),
    ...(Object.keys(matchByThread).length ? { matchByThread } : {}),
    ...(Object.keys(positionByThread).length ? { positionByThread } : {}),
  };
}

/** 99 초과는 "99+" */
export function unreadBadgeText(n: number): string {
  return n > 99 ? "99+" : String(n);
}

/** 방별 새 미읽음 증가 사건 — 알림 카드 큐가 소비한다 */
export type UnreadEvent = { id: string; threadId: string; added: number; at: number; position?: UnreadPosition; groupKey?: string };

/**
 * 이전·새 스냅샷 비교 — 알림은 "다른 방"의 미읽음이 늘었거나 마지막 수신 메시지 위치가 전진했을 때만, 방마다 한 건씩.
 * - 첫 스냅샷(prev=null)은 배지만, 동일·감소는 알림 없음.
 * - 지금 열린 방(openThreadId)의 증가는 알리지 않는다(그 방 화면이 직접 보여준다).
 * - 개수가 같아도(다른 기기 읽음 1건 + 새 수신 1건) 이전·새 위치가 모두 있고 위치가 전진하면 새 수신이다.
 *   위치가 한쪽에 없으면(구 서버·조회 실패) 위치로는 판단하지 않는다.
 */
export function diffUnreadByThread(
  prev: UnreadSnapshot | null,
  next: UnreadSnapshot,
  openThreadId: string | null
): { threadId: string; added: number; position?: UnreadPosition }[] {
  if (!prev) return [];
  const grown: { threadId: string; added: number; position?: UnreadPosition }[] = [];
  for (const [id, n] of Object.entries(next.byThread)) {
    if (id === openThreadId) continue;
    const before = prev.byThread[id] ?? 0;
    const np = next.positionByThread?.[id];
    const pp = prev.positionByThread?.[id];
    if (next.keysByThread && prev.keysByThread) {
      const known = new Set(prev.keysByThread[id]);
      const added = next.keysByThread[id].filter(k => !known.has(k)).length;
      if (added) grown.push({ threadId: id, added, position: np });
      continue;
    }
    const countUp = n > before;
    const posUp = Boolean(np && pp && compareUnreadPosition(np, pp) > 0);
    if (countUp || posUp) grown.push({ threadId: id, added: countUp ? n - before : 1, ...(np ? { position: np } : {}) });
  }
  return grown;
}

function sameSnapshot(a: UnreadSnapshot | null, b: UnreadSnapshot): boolean {
  if (!a || a.total !== b.total) return false;
  const ka = Object.keys(a.byThread);
  if (ka.length !== Object.keys(b.byThread).length) return false;
  return ka.every(
    (k) =>
      a.byThread[k] === b.byThread[k] &&
      JSON.stringify(a.keysByThread?.[k]) === JSON.stringify(b.keysByThread?.[k]) &&
      JSON.stringify(a.matchByThread?.[k]) === JSON.stringify(b.matchByThread?.[k]) &&
      JSON.stringify(a.positionByThread?.[k]) === JSON.stringify(b.positionByThread?.[k])
  );
}

// ---------------------------------------------------------------------------
// 계정별 단일 저장소
// ---------------------------------------------------------------------------
const EMPTY_EVENTS: readonly UnreadEvent[] = Object.freeze([]);

type Listener = () => void;
const listeners = new Set<Listener>();
let owner: string | null = null;
let snap: UnreadSnapshot | null = null;
let events: readonly UnreadEvent[] = EMPTY_EVENTS;
let eventSeq = 0;
/** 발생 시각+세션 내 순번 — 새로고침으로 순번이 다시 시작해도 겹치지 않는다 */
function nextEventId(at: number): string {
  return `${at.toString(36)}-${(++eventSeq).toString(36)}`;
}
const EVENTS_MAX = 50;
let refreshHandler: (() => void) | null = null;

function emit() {
  listeners.forEach((fn) => fn());
}

export function subscribeUnread(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** 계정이 바뀌면 이전 계정의 상태·알림을 모두 버린다 */
export function ensureUnreadOwner(uid: string | null | undefined) {
  const next = uid ?? null;
  if (next === owner) return;
  owner = next;
  resetChatEvents();
  snap = null;
  events = EMPTY_EVENTS;
  clearCounterpartNames("chat"); // 표시 전용 상대 업체명도 계정과 함께 비운다
  emit();
}

/** 현재 계정의 마지막 성공 스냅샷 — 모르면(첫 응답 전·실패만) null. 가짜 0 을 만들지 않는다. */
export function getUnreadSnapshot(uid: string | null | undefined): UnreadSnapshot | null {
  return uid && uid === owner ? snap : null;
}

/** 아직 카드로 소비되지 않은 방별 증가 사건 — 참조는 바뀔 때만 달라진다 */
export function getUnreadEvents(uid: string | null | undefined): readonly UnreadEvent[] {
  return uid && uid === owner ? events : EMPTY_EVENTS;
}

/** 성공한 집계 적용 — 다른 계정의 응답은 무시한다. 적용했으면 true. */
export function applyUnreadSnapshot(
  uid: string,
  next: UnreadSnapshot,
  opts: { openThreadId?: string | null } = {}
): boolean {
  if (uid !== owner) return false;
  // 링크는 방의 고정 쌍이다. 부가 조회 일시 실패 시 같은 미읽음 방의 확인된 링크를 유지한다.
  if (snap?.matchByThread) {
    const links = { ...next.matchByThread };
    for (const id of Object.keys(next.byThread)) {
      if (!links[id] && snap.matchByThread[id]) links[id] = snap.matchByThread[id];
    }
    if (Object.keys(links).length) next = { ...next, matchByThread: links };
  }
  if (next.keysByThread) {
    applyChatSnapshot(uid, next, opts.openThreadId ?? null);
    return true;
  }
  // 사건은 이번 응답이 직접 준 위치로만 판단·기록한다(유지된 옛 위치로 선점하면 새 메시지 배너가 막힐 수 있다)
  const found = diffUnreadByThread(snap, next, opts.openThreadId ?? null);
  // 위치 필드가 일시 누락된 방은 직전 확인값을 저장 상태에 유지한다(다음 응답과 비교하는 기준)
  if (snap?.positionByThread) {
    const positions = { ...next.positionByThread };
    for (const id of Object.keys(next.byThread)) {
      if (!positions[id] && snap.positionByThread[id]) positions[id] = snap.positionByThread[id];
    }
    if (Object.keys(positions).length) next = { ...next, positionByThread: positions };
  }
  const changed = !sameSnapshot(snap, next);
  if (changed) snap = next;
  // 지금 열린 방의 대기 사건은 의미가 없다(그 방 화면이 직접 보여준다)
  let nextEvents = opts.openThreadId ? events.filter((e) => e.threadId !== opts.openThreadId) : events;
  if (found.length > 0) {
    const at = Date.now();
    nextEvents = [
      ...nextEvents,
      ...found.map((f) => ({
        id: nextEventId(at),
        threadId: f.threadId,
        added: f.added,
        at,
        ...(f.position ? { position: f.position } : {}),
      })),
    ].slice(-EVENTS_MAX);
  }
  const eventsChanged = nextEvents !== events && (nextEvents.length !== events.length || found.length > 0);
  if (eventsChanged) events = nextEvents;
  if (changed || eventsChanged) emit();
  return true;
}

/**
 * 조회를 시작할 때의 세대(epoch)와 함께 응답을 적용한다 — 그 사이 숨기기·인증 만료·방 정리로 세대가 바뀌었으면
 * 응답을 적용하지 않는다("stale"). 계정이 다르면 "ignored". 지운 집계·알림 사건을 늦은 응답이 되살리지 못하게 한다.
 */
export function applyUnreadSnapshotAtEpoch(
  uid: string,
  next: UnreadSnapshot,
  epochAtRequest: number,
  opts: { openThreadId?: string | null } = {}
): "applied" | "stale" | "ignored" {
  if (epochAtRequest !== unreadEpoch) return "stale";
  return applyUnreadSnapshot(uid, next, opts) ? "applied" : "ignored";
}

/** 한 방의 미읽음을 즉시 맞춘다(숨기기 성공 직후 배지) — 합계도 함께 조정. 스냅샷이 없거나 계정이 다르면 무시. */
export function setThreadUnread(uid: string, threadId: string, count: number) {
  if (uid !== owner || snap === null || !isCount(count)) return;
  const prev = snap.byThread[threadId] ?? 0;
  if (prev === count) return;
  const byThread: Record<string, number> = { ...snap.byThread };
  if (count > 0) byThread[threadId] = count;
  else {
    delete byThread[threadId];
    removeChatCounterpartName(uid, threadId);
  }
  snap = { ...snap, total: Math.max(0, snap.total - prev + count), byThread };
  emit();
}

/**
 * 전역 집계 조회의 무효화 세대 — 숨기기 같은 로컬 확정이 있으면 올린다.
 * 조회를 시작할 때의 값과 응답 때의 값이 다르면 그 응답은(방 건수를 되살리거나 중복 알림을 만들 수 있어) 적용하지 않는다.
 */
let unreadEpoch = 0;
export function getUnreadEpoch(): number {
  return unreadEpoch;
}
/** 진행 중인 집계 응답을 무효화한다(상태는 바꾸지 않음) — 호출한 쪽이 이어서 즉시 재조회를 요청한다 */
export function invalidateUnreadFetches() {
  unreadEpoch += 1;
}

/**
 * 방이 내 목록에서 사라졌을 때(숨김 성공 hidden=true·404) — 그 방의 오래된 미읽음 배지와
 * 대기 중인 채팅 알림 사건을 정리하고 진행 중 집계 응답을 무효화한다. 다른 방은 건드리지 않는다.
 */
export function settleGoneThread(uid: string, threadId: string) {
  unreadEpoch += 1;
  if (uid !== owner) return;
  removeChatCounterpartName(uid, threadId);
  if (chatSource?.keysByThread) {
    const keysByThread = { ...chatSource.keysByThread };
    delete keysByThread[threadId];
    chatSource = { ...chatSource, keysByThread };
    projectChat();
    return;
  }
  let changed = false;
  if (snap !== null && (snap.byThread[threadId] ?? 0) > 0) {
    const prev = snap.byThread[threadId];
    const byThread: Record<string, number> = { ...snap.byThread };
    delete byThread[threadId];
    snap = { ...snap, total: Math.max(0, snap.total - prev), byThread };
    changed = true;
  }
  const rest = events.filter((e) => e.threadId !== threadId);
  if (rest.length !== events.length) {
    events = rest.length === 0 ? EMPTY_EVENTS : rest;
    changed = true;
  }
  if (changed) emit();
}

/** 인증 만료 등 — 상태·알림을 비운다 */
export function clearUnread(uid: string) {
  if (uid !== owner) return;
  // 인증 만료 전에 요청한 집계 응답이 뒤늦게 와서 지운 집계·업체명을 되살리지 못하게 진행 중 응답을 무효화한다
  unreadEpoch += 1;
  clearCounterpartNames("chat");
  resetChatEvents();
  if (snap === null && events.length === 0) return;
  snap = null;
  events = EMPTY_EVENTS;
  emit();
}

/** 카드를 끝낸 사건만 소비한다 — 같은 방에 그 뒤 생긴 새 사건은 남는다 */
export function consumeUnreadEvents(uid: string, ids: readonly string[]) {
  if (uid !== owner || ids.length === 0) return;
  const drop = new Set(ids);
  if (chatSource) for (const id of ids) consumedChat.add(id);
  const next = events.filter((e) => !drop.has(e.id));
  if (next.length === events.length) return;
  events = next.length === 0 ? EMPTY_EVENTS : next;
  emit();
}

// D4 — 서버 원본과 전송 대기를 분리하고 남은 집합을 다시 세어 읽음과 닫기의 중복 차감을 막는다.
let chatSource: UnreadSnapshot | null = null;
let chatOpen: string | null = null;
let baseline: Set<string> | null = null;
const consumedChat = new Set<string>();
let chatSync: { uid: string; sync: AckSync; current: () => boolean } | null = null;

function resetChatEvents() {
  chatSource = null;
  chatOpen = null;
  baseline = null;
  consumedChat.clear();
}

function applyChatSnapshot(uid: string, next: UnreadSnapshot, open: string | null) {
  chatSource = next;
  chatOpen = open;
  if (!baseline) {
    // 첫 설치 이전의 미읽음만 제외한다. 이후 미표시 대기는 서버 집합과 기기 이력으로 복원한다.
    const key = `realty_chat_initial_v1:${uid}`;
    const initial = Object.values(next.keysByThread!).flat();
    baseline = new Set(initial);
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
      if (Array.isArray(saved) && saved.every(k => parseChatEventKey(k))) baseline = new Set(saved);
      else localStorage.setItem(key, JSON.stringify(initial));
    } catch { /* 저장소 차단 시 현재 세션 기준만 유지 */ }
  }
  projectChat();
}

function projectChat() {
  if (!chatSource?.keysByThread || !baseline) return;
  const acked = new Set(chatSync && chatSync.uid === owner && chatSync.current() ? chatSync.sync.ackedKeys("chat") : []);
  const keysByThread: Record<string, string[]> = {};
  const byThread: Record<string, number> = {};
  const positionByThread: Record<string, UnreadPosition> = {};
  const live = new Set<string>();
  for (const [id, raw] of Object.entries(chatSource.keysByThread)) {
    const keys = raw.filter(k => !acked.has(k));
    if (!keys.length) continue;
    keysByThread[id] = keys;
    byThread[id] = keys.length;
    const { at, messageId } = parseChatEventKey(keys[keys.length - 1])!;
    positionByThread[id] = { at, messageId };
    for (const key of keys) live.add(key);
  }
  const next = { ...chatSource, keysByThread, byThread, positionByThread, total: live.size };
  const kept = events.filter(e => live.has(e.id) && e.threadId !== chatOpen && !consumedChat.has(e.id));
  const known = new Set(kept.map(e => e.id));
  const time = Date.now();
  for (const [threadId, keys] of Object.entries(keysByThread)) {
    if (threadId === chatOpen) continue;
    const fresh = keys.filter(k => !baseline!.has(k) && !known.has(k) && !consumedChat.has(k));
    // 같은 응답에서 들어온 건만 묶는다. 다음 수신은 앞 카드에 합치지 않는다.
    for (let i = 0; i < fresh.length; i += READ_BATCH_MAX) {
      const batch = fresh.slice(i, i + READ_BATCH_MAX);
      const groupKey = batch[batch.length - 1];
      for (const id of batch) kept.push({ id, threadId, groupKey, at: time, added: 1 });
    }
  }
  const changed = !sameSnapshot(snap, next);
  const eventsChanged = kept.length !== events.length || kept.some((e, i) => e !== events[i]);
  if (changed) snap = next;
  if (eventsChanged) events = kept;
  if (changed || eventsChanged) emit();
}

export function attachChatAckSync(uid: string, sync: AckSync, current: () => boolean) {
  chatSync = { uid, sync, current };
  let previous: Set<string> | null = null;
  const update = () => {
    if (chatSync?.sync !== sync || uid !== owner || !current()) return;
    const keys = new Set(sync.ackedKeys("chat"));
    const removed = previous && [...previous].some(key => !keys.has(key));
    if (previous && !removed && previous.size === keys.size) return;
    previous = keys;
    if (removed) {
      // 다른 탭이 먼저 전송한 키나 거절·만료된 키는 최신 조회가 올 때까지 되살리지 않는다.
      if (chatSource && snap?.keysByThread) chatSource = snap;
      invalidateUnreadFetches();
      requestUnreadRefresh();
    } else projectChat();
  };
  const off = sync.onChange(update);
  update();
  return () => {
    off();
    if (chatSync?.sync === sync) chatSync = null;
  };
}

/** 전역 동기화에 즉시 갱신을 요청한다(읽음 저장 성공 뒤 등) */
export function setUnreadRefreshHandler(fn: (() => void) | null) {
  refreshHandler = fn;
}
export function requestUnreadRefresh() {
  refreshHandler?.();
}

// ---------------------------------------------------------------------------
// 실제 읽음 큐 — 화면에 보인 수신 메시지만 100개 단위로 저장
// ---------------------------------------------------------------------------

export type ReadSendResult = { ok: true } | { ok: false; status: number };

export type ReadQueueDeps = {
  send: (ids: string[]) => Promise<ReadSendResult>;
  /** 저장 성공 — 전역 미읽음 갱신 요청용 */
  onSaved: () => void;
  /** 인증 만료(401) — 이후 이 큐는 종료되어 더 보내지 않는다 */
  onAuthLost?: () => void;
  /** 방 없음/접근 불가(404) — 이후 이 큐는 종료되어 더 보내지 않는다 */
  onGone?: () => void;
};

/**
 * - see(ids): 실제로 보인 ID 를 기록(이미 저장했거나 요청 중인 ID 는 중복 없이 건너뜀)
 * - flush(): 진행 중이면 합류(끝난 뒤 새 ID 를 이어서), 아니면 최대 100개씩 순차 저장
 * - 일시 실패: ID 를 남겨 두고 다음 flush(폴링·재노출)에서 다시 보낸다.
 * - 401/404: 대기분을 비우고 큐를 종료한다 — 이후 see/flush 는 아무것도 하지 않는다(다시 보내지 않음).
 * - dispose(): 방·계정 변경 — 이후 응답·콜백은 무시한다
 */
export function createReadQueue(deps: ReadQueueDeps) {
  const done = new Set<string>();
  const wanted = new Set<string>();
  let running = false;
  let rerun = false;
  let closed = false; // dispose 또는 401/404 종료

  const flush = async (): Promise<void> => {
    if (closed) return;
    if (running) {
      rerun = true; // 요청 중 새로 보인 ID 는 끝난 뒤 이어서 합류
      return;
    }
    running = true;
    try {
      do {
        rerun = false;
        while (!closed && wanted.size > 0) {
          const batch = [...wanted].slice(0, READ_BATCH_MAX);
          const res = await deps.send(batch);
          if (closed) return; // 정리된 뒤의 늦은 응답은 반영하지 않는다
          if (!res.ok) {
            if (res.status === 401 || res.status === 404) {
              closed = true;
              wanted.clear();
              if (res.status === 401) deps.onAuthLost?.();
              else deps.onGone?.();
            }
            if (res.status === 400) {
              // 요청 자체가 거절된 묶음(예: 만료된 ID) — 그 ID 들을 버리고 나머지 정상 메시지를 계속 처리한다
              for (const id of batch) wanted.delete(id);
              continue;
            }
            // 일시 실패: ID 를 남겨 다음 flush 에서 재시도(여기서 즉시 반복하지 않는다)
            return;
          }
          for (const id of batch) {
            wanted.delete(id);
            done.add(id);
          }
          deps.onSaved();
        }
      } while (rerun && !closed);
    } finally {
      running = false;
    }
  };

  return {
    see(ids: Iterable<string>) {
      if (closed) return;
      for (const id of ids) if (!done.has(id)) wanted.add(id);
    },
    flush,
    pendingCount: () => wanted.size,
    isClosed: () => closed,
    dispose() {
      closed = true;
      wanted.clear();
    },
  };
}

/**
 * 말풍선이 "화면에서 읽을 수 있게" 보이는가.
 * 짧은 말풍선은 절반 이상, 화면(스크롤 영역)보다 큰 긴 말풍선은 영역 높이의 절반 이상이 보이면 된다.
 * (비율만 보면 영역보다 3배 큰 말풍선은 영원히 0.5 에 못 미친다)
 */
export function isBubbleReadable(m: { visibleHeight: number; targetHeight: number; rootHeight: number }): boolean {
  const { visibleHeight, targetHeight, rootHeight } = m;
  if (![visibleHeight, targetHeight, rootHeight].every((n) => Number.isFinite(n) && n >= 0)) return false;
  if (targetHeight === 0 || rootHeight === 0 || visibleHeight <= 0) return false;
  return visibleHeight >= Math.min(targetHeight, rootHeight) * 0.5;
}

/** 지금 읽음 처리할 수 있는 상태인가 — 화면이 보이고 창이 포커스를 가졌을 때만 */
export function canMarkRead(doc: { visibilityState?: string; hasFocus?: () => boolean } | null | undefined): boolean {
  if (!doc) return false;
  if (doc.visibilityState !== "visible") return false;
  return typeof doc.hasFocus === "function" ? doc.hasFocus() : true;
}
