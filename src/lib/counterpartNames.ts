/**
 * 앱 안 알림 카드에만 쓰는 상대 업체명 — 표시 전용 메모리 저장소.
 * - 현재 계정의 최신 성공 스냅샷에서만 채우고, 계정이 바뀌면 비운다.
 * - localStorage·ui_prefs·알림 상태(known/read/unseen)에는 저장하지 않는다(상호 변경만으로 알림이 생기지 않는다).
 * - 협업은 externalAlert key(`customerId::propertyId` 형태), 채팅은 방 ID 로 찾는다.
 */
import { cleanAlertShopName } from "@/lib/alertMessaging";

export type CounterpartNamesSnapshot = {
  uid: string | null;
  external: ReadonlyMap<string, string>;
  chat: ReadonlyMap<string, string>;
};

const EMPTY: CounterpartNamesSnapshot = { uid: null, external: new Map(), chat: new Map() };
let snapshot: CounterpartNamesSnapshot = EMPTY;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function sameMap(a: ReadonlyMap<string, string>, b: ReadonlyMap<string, string>): boolean {
  if (a.size !== b.size) return false;
  for (const [k, v] of a) if (b.get(k) !== v) return false;
  return true;
}

function sanitize(input: ReadonlyMap<string, unknown>): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, v] of input) {
    const name = cleanAlertShopName(v);
    if (name) out.set(k, name);
  }
  return out;
}

/** 한 종류의 이름을 최신 성공 결과로 통째로 교체한다(없어진 항목은 사라진다). 다른 계정 값은 먼저 비운다. */
export function setCounterpartNames(uid: string | null, kind: "external" | "chat", names: ReadonlyMap<string, unknown>) {
  const base = snapshot.uid === uid ? snapshot : { ...EMPTY, uid };
  const next = sanitize(names);
  if (snapshot.uid === uid && sameMap(base[kind], next)) return;
  snapshot = { ...base, uid, [kind]: next };
  emit();
}

/** 종류를 주면 그 종류만(같은 계정의 다른 종류는 유지), 없으면 전부 비운다 */
export function clearCounterpartNames(kind?: "external" | "chat") {
  if (snapshot === EMPTY) return;
  if (!kind) {
    snapshot = EMPTY;
    emit();
    return;
  }
  if (snapshot[kind].size === 0) return;
  snapshot = { ...snapshot, [kind]: new Map<string, string>() };
  emit();
}

/** 채팅방 하나의 이름만 즉시 제거 — 방이 사라졌거나 미읽음이 0 이 되었을 때(inquiryUnread 의 방 정리 경로) */
export function removeChatCounterpartName(uid: string, threadId: string) {
  if (snapshot.uid !== uid || !snapshot.chat.has(threadId)) return;
  const next = new Map(snapshot.chat);
  next.delete(threadId);
  snapshot = { ...snapshot, chat: next };
  emit();
}

/** 현재 계정의 이름만 — 저장소가 다른 계정 것이면 빈 값 */
export function getCounterpartNames(uid: string | null): CounterpartNamesSnapshot {
  return uid && snapshot.uid === uid ? snapshot : EMPTY;
}

export function getCounterpartNamesRaw(): CounterpartNamesSnapshot {
  return snapshot;
}

export function subscribeCounterpartNames(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
