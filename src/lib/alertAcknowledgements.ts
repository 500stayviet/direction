/**
 * 알림 확인(acknowledgement) 공통 기반 — 2-D0.
 * - 순수 함수(요청 검증·응답 해석·상태/전송 대기 계산)와 프레임워크 없는 동기화 컨트롤러를 담는다.
 *   서버 라우트·브라우저·단위 테스트가 같은 모듈을 쓴다(브라우저 전용 모듈을 정적으로 import 하지 않는다).
 * - D0 에서 실서비스 종류는 모두 꺼져 있다(ALERT_ACK_ENABLED_KINDS 가 비어 있다). 비활성이면 컨트롤러는
 *   구독·요청·저장을 하지 않는다. 합성 사건(synthetic)은 격리 테스트에서 컨트롤러에 직접 켜서만 쓴다.
 * - 본문·연락처·이름은 다루지 않는다. 사건은 종류 + 정규화 키만 갖는다.
 */

import { ALERT_TRIAL_BUILD, previewAuthorized } from "./alertPreviewClient";
import { parseChatEventKey, type ChatAckItem } from "@/lib/chatAck";
import { parseShareEventKey, parseShareSnapshot, type ShareAckItem, type ShareEvent } from "@/lib/shareAck";
import { parseExternalEventKey, type ExternalAckItem } from "@/lib/externalMatchAck";

export type AckKind = "synthetic" | "match" | "newMatch" | "external" | "share" | "chat";

/** 루프백(로컬) 호스트인지 — 대괄호 IPv6 표기도 같이 본다. 정확히 일치할 때만 참(localhost.evil.com 등은 거짓) */
export function isLoopbackHostname(host: string | null | undefined): boolean {
  if (!host) return false;
  const h = host.trim().toLowerCase().replace(/^\[|\]$/g, "");
  return h === "localhost" || h === "127.0.0.1" || h === "::1";
}

function supabaseUrlIsLoopback(url: string | undefined): boolean {
  try {
    return isLoopbackHostname(new URL((url ?? "").trim()).hostname);
  } catch {
    return false;
  }
}

export type AlertD1Env = { NEXT_PUBLIC_ALERT_D1_TEST_ENABLED?: string; NEXT_PUBLIC_SUPABASE_URL?: string };

/** 로컬로 제한한 기존 개발용 게이트. 서버 허용 목록과 별개다. */
export function isAlertD1BuildEnabled(env: AlertD1Env): boolean {
  return env.NEXT_PUBLIC_ALERT_D1_TEST_ENABLED === "1" && supabaseUrlIsLoopback(env.NEXT_PUBLIC_SUPABASE_URL);
}

/** 클라이언트 게이트 — 빌드 게이트 + 실제 접속 호스트도 로컬 */
export function isAlertD1ClientEnabled(env: AlertD1Env, hostname: string | null | undefined): boolean {
  return isAlertD1BuildEnabled(env) && isLoopbackHostname(hostname);
}

/** 서버 게이트 — 같은 플래그·로컬 Supabase + 요청 hostname(URL 과 Host 헤더) 이 모두 로컬. 호스트를 알 수 없으면 거짓 */
export function isAlertD1ServerEnabled(env: AlertD1Env, requestHostnames: ReadonlyArray<string | null | undefined>): boolean {
  if (!isAlertD1BuildEnabled(env)) return false;
  return requestHostnames.length > 0 && requestHostnames.every((h) => isLoopbackHostname(h));
}

/** NEXT_PUBLIC_* 는 빌드 때 문자열로 치환된다 — 리터럴 접근을 그대로 두고, process 가 없는 번들(esbuild 하네스)에서는 꺼진 것으로 본다 */
function readBuildEnv(): AlertD1Env {
  try {
    return {
      NEXT_PUBLIC_ALERT_D1_TEST_ENABLED: process.env.NEXT_PUBLIC_ALERT_D1_TEST_ENABLED,
      NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    };
  } catch {
    return {};
  }
}

export function inquirySyncAllowed(request: Request): boolean {
  return request.headers.get("x-alert-sync") === "2" && isAlertD1ServerRequestAllowed(request);
}

function localBuild() {
  try { return !process.env.NEXT_PUBLIC_ALERT_HOSTED && isAlertD1BuildEnabled(readBuildEnv()); }
  catch { return false; }
}
export const ALERT_D1_BUILD_ENABLED = localBuild() || ALERT_TRIAL_BUILD;

/** 이 브라우저에서 내부 매칭 D1 이 실제로 켜졌는지 — 로컬 시험 또는 서버가 허용한 계정 */
export function isAlertD1ActiveInBrowser(): boolean {
  if (ALERT_TRIAL_BUILD) return previewAuthorized();
  if (!ALERT_D1_BUILD_ENABLED || typeof window === "undefined") return false;
  try {
    return isLoopbackHostname(window.location.hostname);
  } catch {
    return false;
  }
}

/** 서버 라우트용 — 현재 프로세스 env + 요청 호스트로 D1 허용 여부 */
export function isAlertD1ServerRequestAllowed(request: Request): boolean {
  if (process.env.VERCEL || process.env.VERCEL_ENV || process.env.NEXT_PUBLIC_ALERT_HOSTED) return false;
  const hostnames: string[] = [];
  try {
    hostnames.push(new URL(request.url).hostname);
  } catch {
    return false;
  }
  const hostHeader = request.headers.get("host");
  if (hostHeader) {
    try {
      hostnames.push(new URL(`http://${hostHeader}`).hostname);
    } catch {
      return false;
    }
  }
  return isAlertD1ServerEnabled(readBuildEnv(), hostnames);
}

/** 로컬 시험 또는 서버가 현재 계정을 허용한 시험 배포에서만 동기화를 시작한다. */
export const ALERT_ACK_ENABLED_KINDS: readonly AckKind[] = ALERT_D1_BUILD_ENABLED ? ["match", "newMatch", "external", "share", "chat"] : [];

export const ACK_BODY_MAX_BYTES = 4 * 1024;
export const ACK_MAX_ITEMS = 20;
export const ACK_PAGE_LIMIT = 100;
export const ACK_OUTBOX_MAX = 100;
export const ACK_OUTBOX_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const ACK_STATE_MAX_KEYS = 2000;
export const ACK_URL = "/api/alerts/acknowledgements";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isAckUuid(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}

function isGeneration(v: unknown): v is number {
  return typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
}

/** 합성 사건의 정규화 키 — 서버(050)가 만드는 event_key 와 같은 형식. 세대가 다르면 다른 사건이다. */
export function syntheticEventKey(eventId: string, generation: number): string {
  return `syn:${eventId.toLowerCase()}:${generation}`;
}

/** 서버 테스트 게이트 — 명시 플래그와 localhost Supabase 일 때만 켠다. 운영 환경에서는 라우트가 404 를 돌려준다. */
export function isAlertD0TestEnabled(env: { ALERT_D0_TEST_ENABLED?: string; NEXT_PUBLIC_SUPABASE_URL?: string }): boolean {
  if (env.ALERT_D0_TEST_ENABLED !== "1") return false;
  try {
    const host = new URL((env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim()).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host === "::1";
  } catch {
    return false;
  }
}

export type SyntheticAckItem = { kind: "synthetic"; eventId: string; generation: number };

export type ParsedAckRequest =
  | { ok: true; items: SyntheticAckItem[] }
  | { ok: false; reason: "shape" | "count" | "item" | "kind" };

function hasOnlyKeys(o: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(o).every((k) => keys.includes(k));
}

/** 요청 본문 검증 — 알 수 없는 키(예: 다른 사용자 지정)는 거절한다. 같은 사건의 중복 항목은 하나로 합친다. */
export function parseAckRequest(raw: unknown): ParsedAckRequest {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, reason: "shape" };
  const top = raw as Record<string, unknown>;
  if (!hasOnlyKeys(top, ["acks"]) || !Array.isArray(top.acks)) return { ok: false, reason: "shape" };
  if (top.acks.length < 1 || top.acks.length > ACK_MAX_ITEMS) return { ok: false, reason: "count" };
  const seen = new Set<string>();
  const items: SyntheticAckItem[] = [];
  for (const entry of top.acks) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return { ok: false, reason: "item" };
    const o = entry as Record<string, unknown>;
    if (!hasOnlyKeys(o, ["kind", "eventId", "generation"])) return { ok: false, reason: "item" };
    if (o.kind !== "synthetic") return { ok: false, reason: "kind" };
    if (!isAckUuid(o.eventId) || !isGeneration(o.generation)) return { ok: false, reason: "item" };
    const key = syntheticEventKey(o.eventId, o.generation);
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ kind: "synthetic", eventId: o.eventId.toLowerCase(), generation: o.generation });
  }
  return { ok: true, items };
}

export type AckRecord = { kind: AckKind; key: string; seq: number; ackedAt: string };
export type AckPage = { acks: AckRecord[]; latest: number; hasMore: boolean; reset: boolean };

const KINDS: readonly AckKind[] = ["synthetic", "match", "newMatch", "external", "share", "chat"];

/** 조회 응답 해석 — 형식이 하나라도 다르면 null(적용하지 않는다). seq 는 오름차순·양의 정수여야 한다. */
export function parseAckPage(json: unknown): AckPage | null {
  if (!json || typeof json !== "object") return null;
  const o = json as Record<string, unknown>;
  if (o.ok !== true || !Array.isArray(o.acks)) return null;
  if (typeof o.latest !== "number" || !Number.isSafeInteger(o.latest) || o.latest < 0) return null;
  if (typeof o.hasMore !== "boolean" || typeof o.reset !== "boolean") return null;
  const acks: AckRecord[] = [];
  let prev = 0;
  for (const r of o.acks) {
    if (!r || typeof r !== "object") return null;
    const rec = r as Record<string, unknown>;
    if (!KINDS.includes(rec.kind as AckKind)) return null;
    if (typeof rec.key !== "string" || rec.key.length < 1 || rec.key.length > 300) return null;
    if (rec.kind === "chat" && !parseChatEventKey(rec.key)) return null;
    if (rec.kind === "share" && !parseShareEventKey(rec.key)) return null;
    if (rec.kind === "external" && !parseExternalEventKey(rec.key)) return null;
    if (typeof rec.seq !== "number" || !Number.isSafeInteger(rec.seq) || rec.seq <= prev) return null;
    if (typeof rec.ackedAt !== "string") return null;
    prev = rec.seq;
    acks.push({ kind: rec.kind as AckKind, key: rec.key, seq: rec.seq, ackedAt: rec.ackedAt });
  }
  return { acks, latest: o.latest, hasMore: o.hasMore, reset: o.reset };
}

/**
 * 페이지가 요청한 위치(after)에서 빠짐없이 이어지는지 검사한다. 순번은 수신자별로 공백이 없다(050).
 * 첫 순번 공백·페이지 내 공백·latest 에 못 미치는 마지막 페이지·잘못된 reset 은 모두 불완전 응답이다 → 적용하지 않는다.
 */
export function isConsistentAckPage(page: AckPage, after: number, limit: number): boolean {
  if (page.reset !== after > page.latest) return false;
  if (page.acks.length > limit) return false;
  let last = page.reset ? 0 : after;
  for (const r of page.acks) {
    if (r.seq !== last + 1) return false;
    last = r.seq;
  }
  if (last > page.latest) return false;
  return page.hasMore ? page.acks.length > 0 && last < page.latest : last === page.latest;
}

export type AckItemResult = { key: string; result: "acked" | "duplicate" | "rejected"; seq: number | null };

/**
 * 전송 응답 판정 — ok: 항목별 결과 / retry: 나중에 같은 항목을 다시 보낸다(인증·서버·네트워크·비활성) /
 * drop: 요청 형식 자체가 거절돼 다시 보내도 소용없다(전송 대기에서 제거)
 */
export type AckPostOutcome =
  | { type: "ok"; results: AckItemResult[] }
  | { type: "retry" }
  | { type: "drop" };

export function interpretAckPostResponse(status: number, json: unknown): AckPostOutcome {
  if (status === 200 && json && typeof json === "object") {
    const o = json as { ok?: unknown; results?: unknown };
    if (o.ok === true && Array.isArray(o.results)) {
      const results: AckItemResult[] = [];
      for (const r of o.results) {
        if (!r || typeof r !== "object") return { type: "retry" };
        const x = r as Record<string, unknown>;
        if (typeof x.key !== "string") return { type: "retry" };
        if (x.result !== "acked" && x.result !== "duplicate" && x.result !== "rejected") return { type: "retry" };
        const seq = typeof x.seq === "number" && Number.isSafeInteger(x.seq) ? x.seq : null;
        if (x.result !== "rejected" && seq === null) return { type: "retry" };
        results.push({ key: x.key, result: x.result, seq });
      }
      return { type: "ok", results };
    }
    return { type: "retry" };
  }
  if (status === 400 || status === 413 || status === 415) return { type: "drop" };
  return { type: "retry" };
}

/* ───────── 상태·전송 대기(순수) ───────── */

/** 확인된 사건 — `${kind}|${key}` → 서버 순번. cursor 는 마지막으로 연속 적용한 순번. */
export type AckState = { cursor: number; keys: Record<string, number> };
export const EMPTY_ACK_STATE: AckState = { cursor: 0, keys: {} };

export function ackStateKey(kind: AckKind, eventKey: string): string {
  return `${kind}|${eventKey}`;
}

/** 페이지를 적용한다. reset 이면 이전 상태를 버리고 서버 상태로 다시 시작한다. 중복·역순 항목은 무해하다. */
export function applyAckPage(state: AckState, page: AckPage): AckState {
  const base = page.reset ? EMPTY_ACK_STATE : state;
  let cursor = base.cursor;
  const keys = { ...base.keys };
  for (const r of page.acks) {
    keys[ackStateKey(r.kind, r.key)] = r.seq;
    if (r.seq > cursor) cursor = r.seq;
  }
  return { cursor, keys };
}

/** 서버가 확인해 준 단건(전송 응답)을 반영한다. cursor 는 올리지 않는다(중간 순번을 건너뛰지 않도록 조회로만 전진). */
export function applyAckResult(state: AckState, kind: AckKind, eventKey: string, seq: number): AckState {
  const k = ackStateKey(kind, eventKey);
  if (state.keys[k] === seq) return state;
  return { cursor: state.cursor, keys: { ...state.keys, [k]: seq } };
}

/**
 * 확인 키가 localStorage 캐시 상한을 넘었는지. 상한은 캐시 쓰기에만 적용한다(넘으면 저장하지 않고 기존 캐시를 지운다).
 * 메모리 상태는 동기화한 키를 모두 보존하고 오래된 키를 버리지 않는다(버리면 확인한 사건이 미확인으로 되살아난다).
 * 재시작하면 캐시 없이 서버에서 처음부터 연속 페이지로 다시 따라잡는다.
 */
export function ackStateOverflow(state: AckState): boolean {
  return Object.keys(state.keys).length > ACK_STATE_MAX_KEYS;
}

/** 내부 매칭(match/newMatch)의 정규화 사건 키 — 고객·매물 UUID 쌍. 종류·방향·발생 시각과 무관하게 같은 쌍은 같은 키(서버 050 과 같은 형식) */
export function pairEventKey(customerId: string, propertyId: string): string {
  return `pair:${customerId.toLowerCase()}::${propertyId.toLowerCase()}`;
}

export type InternalAckKind = "match" | "newMatch";

/** 직접 확인 입력 — 합성(D0), 내부 매칭(D1), 협업 매칭(D2), 팀 공유(D3), 채팅(D4) */
export type AckInput =
  | ChatAckItem
  | ShareAckItem
  | ExternalAckItem
  | { kind: "synthetic"; eventId: string; generation: number }
  | { kind: InternalAckKind; customerId: string; propertyId: string };

export type OutboxItem =
  | ((ChatAckItem | ExternalAckItem | ShareAckItem) & { queuedAt: number })
  | { key: string; kind: "synthetic"; eventId: string; generation: number; queuedAt: number }
  | { key: string; kind: InternalAckKind; customerId: string; propertyId: string; queuedAt: number };

/** 내부 매칭 전송 대기·응답 식별자 — 같은 쌍이라도 종류(match/newMatch)가 다르면 다른 항목 */
export function internalOutboxKey(kind: InternalAckKind, customerId: string, propertyId: string): string {
  return `${kind}|${pairEventKey(customerId, propertyId)}`;
}

/** 전송 대기 항목의 정규화 사건 키(확인 상태 조회용) — 합성은 key 그대로, 내부 매칭은 쌍 키 */
export function outboxEventKey(b: OutboxItem): string {
  return b.kind === "synthetic" || b.kind === "external" || b.kind === "share" || b.kind === "chat" ? b.key : pairEventKey(b.customerId, b.propertyId);
}

/** 서버 요청 항목(본문·연락처 없이 종류와 ID 만) */
function outboxRequestItem(b: OutboxItem): Record<string, unknown> {
  if (b.kind === "external" || b.kind === "share" || b.kind === "chat") return { kind: b.kind, key: b.key };
  return b.kind === "synthetic"
    ? { kind: b.kind, eventId: b.eventId, generation: b.generation }
    : { kind: b.kind, customerId: b.customerId, propertyId: b.propertyId };
}

function storedOutboxBody(b: OutboxItem): Record<string, unknown> {
  return { ...outboxRequestItem(b), queuedAt: b.queuedAt };
}

/** 전송 대기 추가 — 같은 사건은 하나만. 상한이면 null(오래된 미전송을 버리지 않고 새 항목을 거절한다). */
export function enqueueOutbox(list: readonly OutboxItem[], item: OutboxItem, now: number): OutboxItem[] | null {
  const live = pruneOutbox(list, now);
  if (live.some((x) => x.key === item.key)) return live;
  if (item.kind !== "chat" && live.filter(x => x.kind !== "chat").length >= ACK_OUTBOX_MAX) return null;
  return [...live, item];
}

export function pruneOutbox(list: readonly OutboxItem[], now: number): OutboxItem[] {
  const live = list.filter((x) => now - x.queuedAt <= ACK_OUTBOX_TTL_MS);
  return live.length === list.length ? (list as OutboxItem[]) : live;
}

/** 사건마다 별도 저장 키 — 같은 프로필의 탭들이 서로의 전송 대기를 덮어쓰지 않는다. */
const OUTBOX_PREFIX = "realty_alert_ack_outbox_v2:";
export function outboxStorageKey(userId: string, eventKey: string): string {
  return `${OUTBOX_PREFIX}${userId}:${eventKey}`;
}

export function parseStoredOutboxItem(raw: string | null): OutboxItem | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as Record<string, unknown> | null;
    if (!o || typeof o !== "object") return null;
    if (typeof o.queuedAt !== "number" || !Number.isFinite(o.queuedAt)) return null;
    if (o.kind === "chat") {
      return typeof o.key === "string" && parseChatEventKey(o.key)
        ? { kind: "chat", key: o.key, queuedAt: o.queuedAt } : null;
    }
    if (o.kind === "share") {
      return typeof o.key === "string" && parseShareEventKey(o.key)
        ? { kind: o.kind, key: o.key, queuedAt: o.queuedAt }
        : null;
    }
    if (o.kind === "external") {
      return typeof o.key === "string" && parseExternalEventKey(o.key)
        ? { kind: o.kind, key: o.key, queuedAt: o.queuedAt }
        : null;
    }
    if (o.kind === "match" || o.kind === "newMatch") {
      if (!isAckUuid(o.customerId) || !isAckUuid(o.propertyId)) return null;
      return {
        key: internalOutboxKey(o.kind, o.customerId, o.propertyId),
        kind: o.kind,
        customerId: o.customerId.toLowerCase(),
        propertyId: o.propertyId.toLowerCase(),
        queuedAt: o.queuedAt,
      };
    }
    if (o.kind !== "synthetic" || !isAckUuid(o.eventId) || !isGeneration(o.generation)) return null;
    return {
      key: syntheticEventKey(o.eventId, o.generation),
      kind: "synthetic",
      eventId: o.eventId.toLowerCase(),
      generation: o.generation,
      queuedAt: o.queuedAt,
    };
  } catch {
    return null;
  }
}

/**
 * 저장된 상태 복원 — 전부 맞을 때만 쓴다. 순번은 1..cursor 에 공백 없이 한 키씩이어야 한다.
 * 하나라도 손상되면 빈 상태로 돌아가 서버에서 처음부터 다시 읽는다(일부 키만 잃은 채 cursor 를 유지하지 않는다).
 */
export function parseStoredState(raw: string | null): AckState {
  if (!raw) return EMPTY_ACK_STATE;
  try {
    const v = JSON.parse(raw) as { cursor?: unknown; keys?: unknown } | null;
    if (!v || typeof v.cursor !== "number" || !Number.isSafeInteger(v.cursor) || v.cursor < 0) return EMPTY_ACK_STATE;
    if (!v.keys || typeof v.keys !== "object" || Array.isArray(v.keys)) return EMPTY_ACK_STATE;
    const entries = Object.entries(v.keys as Record<string, unknown>);
    if (entries.length !== v.cursor || entries.length > ACK_STATE_MAX_KEYS) return EMPTY_ACK_STATE;
    const seen = new Set<number>();
    const keys: Record<string, number> = {};
    for (const [k, seq] of entries) {
      if (typeof seq !== "number" || !Number.isSafeInteger(seq) || seq < 1 || seq > v.cursor || seen.has(seq)) return EMPTY_ACK_STATE;
      seen.add(seq);
      keys[k] = seq;
    }
    return { cursor: v.cursor, keys };
  } catch {
    return EMPTY_ACK_STATE;
  }
}

/* ───────── 카드 종료 사유(수동/자동) ───────── */

export type AlertEndReason = "tap" | "close" | "swipe" | "timeout";

/** tap·X·완료된 스와이프는 사용자의 직접 조작(수동), timeout 만 자동이다. 자동 종료는 확인을 만들지 않는다. */
export function isManualEndReason(reason: AlertEndReason): boolean {
  return reason !== "timeout";
}

export type AlertEndEvent = { alertId: string; reason: AlertEndReason; manual: boolean };
const endListeners = new Set<(e: AlertEndEvent) => void>();

export function subscribeAlertEnd(listener: (e: AlertEndEvent) => void): () => void {
  endListeners.add(listener);
  return () => endListeners.delete(listener);
}

/** 구독자가 없으면 아무 일도 하지 않는다(D0 기본). */
export function emitAlertEnd(alertId: string, reason: AlertEndReason): void {
  if (endListeners.size === 0) return;
  const event: AlertEndEvent = { alertId, reason, manual: isManualEndReason(reason) };
  for (const l of [...endListeners]) {
    try {
      l(event);
    } catch {
      /* 구독자 오류가 카드 종료를 막지 않는다 */
    }
  }
}

/* ───────── 동기화 컨트롤러(프레임워크 없음) ───────── */

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

export type AckSyncDeps = {
  userId: string;
  /** 켤 종류 — 비어 있으면 컨트롤러는 아무것도 하지 않는다(구독·요청·저장 0) */
  enabledKinds: readonly AckKind[];
  getToken: () => Promise<string | null>;
  /** 계정·인증 세대가 아직 같은지 — false 가 되면 진행 중 응답을 모두 버린다 */
  isCurrent: () => boolean;
  fetchImpl?: typeof fetch;
  url?: string;
  storage?: StorageLike | null;
  /** 본인 변경 신호 구독 — 신호는 "다시 조회" 요청일 뿐이며 순번·내용을 신뢰하지 않는다 */
  subscribe?: (onSignal: () => void) => Promise<() => void> | (() => void);
  /** 복귀(visible/online/pageshow) 통지 등록 */
  onResume?: (cb: () => void) => () => void;
  now?: () => number;
  /** 주기적 안전 조회(ms). 0 이면 끈다. 기본 60초 */
  safetyIntervalMs?: number;
  /** 맞추기에 실패했을 때 다시 시도하는 간격(ms). 모두 쓰면 주기 조회에 맡긴다. 주기 조회를 끄면 기본값도 쓰지 않는다. */
  retryDelaysMs?: readonly number[];
  pageLimit?: number;
  requestTimeoutMs?: number;
};

export type AckSync = ReturnType<typeof createAckSync>;

/** 잠깐의 실패는 5초 뒤 복구하고, 서버 장애가 길어지면 요청이 몰리지 않게 간격을 늘린다 */
export const ACK_RETRY_DELAYS_MS: readonly number[] = [5_000, 10_000, 20_000, 40_000];

export function createAckSync(deps: AckSyncDeps) {
  const active = deps.enabledKinds.length > 0;
  const now = deps.now ?? (() => Date.now());
  const url = deps.url ?? ACK_URL;
  const stateKey = `realty_alert_ack_state_v1:${deps.userId}`;
  const outboxPrefix = `${OUTBOX_PREFIX}${deps.userId}:`;

  let state: AckState = EMPTY_ACK_STATE;
  /** 이 기기에서 확인했지만 서버 확정 전인 사건 — 기기 정리는 먼저 하되 "다른 기기 정리 완료"로 표시하지 않는다. 대기열이 곧 pending 이다. */
  let outbox: OutboxItem[] = [];
  /** 저장소에 쓰지 못해 메모리에만 있는 항목 */
  const memOnly = new Set<string>();
  let started = false;
  let stopped = false;
  let ready = false;
  let shares: ShareEvent[] | null = null;
  let running: Promise<void> | null = null;
  let again = false;
  const retryDelays = deps.retryDelaysMs ?? (deps.safetyIntervalMs === 0 ? [] : ACK_RETRY_DELAYS_MS);
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let retries = 0;
  const cleanups: Array<() => void> = [];
  const changeListeners = new Set<() => void>();
  const rejectListeners = new Set<(kind: AckKind, eventKey: string) => void>();

  const alive = () => {
    if (stopped) return false;
    try { return deps.isCurrent(); } catch { return false; }
  };
  const notify = () => { for (const l of [...changeListeners]) { try { l(); } catch { /* ignore */ } } };

  /* 저장소 접근은 모두 예외를 삼킨다 — 접근 불가면 메모리 상태만 유지한다 */
  function saveState() {
    if (!deps.storage) return;
    try {
      if (ackStateOverflow(state)) { deps.storage.removeItem(stateKey); return; } // 넘친 상태는 저장하지 않는다
      const keys: Record<string, number> = {};
      for (const [k, seq] of Object.entries(state.keys)) if (seq <= state.cursor) keys[k] = seq;
      deps.storage.setItem(stateKey, JSON.stringify({ cursor: state.cursor, keys }));
    } catch { /* ignore */ }
  }
  function persistItem(item: OutboxItem) {
    try {
      if (!deps.storage) throw new Error("no storage");
      deps.storage.setItem(outboxStorageKey(deps.userId, item.key), JSON.stringify(storedOutboxBody(item)));
      memOnly.delete(item.key);
    } catch {
      memOnly.add(item.key);
    }
  }
  function dropItems(keys: ReadonlySet<string>) {
    outbox = outbox.filter((x) => !keys.has(x.key));
    for (const k of keys) {
      memOnly.delete(k);
      try { deps.storage?.removeItem(outboxStorageKey(deps.userId, k)); } catch { /* ignore */ }
    }
  }
  /** 같은 프로필의 다른 탭이 남긴 전송 대기까지 포함해 저장소에서 다시 읽는다. 만료·손상 항목은 지운다. */
  function loadOutbox() {
    const before = outbox.map((x) => x.key).join();
    const found = new Map<string, OutboxItem>();
    const dead: string[] = [];
    try {
      const st = deps.storage;
      if (st) {
        const names: string[] = [];
        for (let i = 0; i < st.length; i += 1) {
          const n = st.key(i);
          if (n && n.startsWith(outboxPrefix)) names.push(n);
        }
        for (const n of names) {
          const it = parseStoredOutboxItem(st.getItem(n));
          if (it && n === outboxPrefix + it.key) found.set(it.key, it);
          else dead.push(n);
        }
      } else {
        for (const x of outbox) found.set(x.key, x);
      }
    } catch {
      for (const x of outbox) found.set(x.key, x); // 읽기 실패 — 메모리 항목을 그대로 둔다
    }
    for (const x of outbox) if (memOnly.has(x.key)) found.set(x.key, x);
    const all = [...found.values()].sort((a, b) => a.queuedAt - b.queuedAt);
    const live = pruneOutbox(all, now());
    const expired = new Set(all.filter((x) => !live.includes(x)).map((x) => x.key));
    outbox = [...live];
    if (expired.size) dropItems(expired);
    for (const n of dead) { try { deps.storage?.removeItem(n); } catch { /* ignore */ } }
    if (outbox.map((x) => x.key).join() !== before) notify();
  }

  async function request(path: string, init: RequestInit): Promise<{ status: number; json: unknown } | null> {
    let token: string | null;
    try {
      token = await deps.getToken();
    } catch {
      return null; // 토큰 조회 실패 — 요청하지 않고 보류한다
    }
    if (!token || !alive()) return null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), deps.requestTimeoutMs ?? 8_000);
    try {
      const res = await (deps.fetchImpl ?? fetch)(path, {
        ...init,
        headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` },
        cache: "no-store",
        signal: controller.signal,
      });
      const json = await res.json().catch(() => null);
      if (!alive()) return null;
      return { status: res.status, json };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  /** 전송 대기를 서버로 보낸다. 모두 처리됐거나 영구 거절됐으면 true, 나중에 다시 보낼 것이 남으면 false */
  async function flush(): Promise<boolean> {
    for (;;) {
      loadOutbox();
      if (outbox.length === 0) return true;
      // API는 검증 경로를 섞지 않는다. 공유 ID의 UTF-8 인코딩·JSON 이스케이프도 4 KiB 안에 담는다.
      const group = (b: OutboxItem) => b.kind === "newMatch" ? "match" : b.kind;
      const first = group(outbox[0]);
      const batch = outbox.filter((b) => group(b) === first).slice(0, first === "share" ? 3 : first === "external" ? 16 : ACK_MAX_ITEMS);
      const res = await request(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acks: batch.map(outboxRequestItem) }),
      });
      if (!res) return false;
      const outcome = interpretAckPostResponse(res.status, res.json);
      if (outcome.type === "retry") return false;
      const done = new Set<string>(batch.map((b) => b.key));
      const rejected: OutboxItem[] = [];
      if (outcome.type === "ok") {
        // 응답에 없는 항목은 확정되지 않은 것 — 대기에 남긴다
        const byKey = new Map(outcome.results.map((r) => [r.key, r]));
        for (const b of batch) {
          const r = byKey.get(b.key);
          if (!r) { done.delete(b.key); continue; }
          if (r.result === "rejected") rejected.push(b);
          else if (r.seq !== null) state = applyAckResult(state, b.kind, outboxEventKey(b), r.seq);
        }
        if (done.size === 0) return false;
      }
      dropItems(done); // 형식 거절(drop)도 다시 보내지 않는다
      saveState();
      notify();
      for (const b of rejected) for (const l of [...rejectListeners]) { try { l(b.kind, outboxEventKey(b)); } catch { /* ignore */ } }
    }
  }

  /** 서버 확인을 순번대로 빠짐없이 따라잡는다. 불완전·비연속 응답은 적용하지 않고 false(다시 조회). */
  async function pull(): Promise<boolean> {
    const limit = deps.pageLimit ?? ACK_PAGE_LIMIT;
    for (let guard = 0; guard < 200; guard += 1) {
      const after = state.cursor;
      const res = await request(`${url}?after=${after}&limit=${limit}`, { method: "GET" });
      if (!res || res.status !== 200) return false;
      const page = parseAckPage(res.json);
      if (!page || !isConsistentAckPage(page, after, limit)) return false;
      state = applyAckPage(state, page);
      saveState();
      notify();
      if (!page.hasMore) return true;
    }
    return false;
  }

  async function runOnce(): Promise<void> {
    do {
      again = false;
      // 우선 확인: 이 기기의 직접 확인을 먼저 서버에 올린 뒤 다른 기기의 확인을 가져온다
      const flushed = await flush();
      if (!alive()) return;
      // 확인 페이지가 지연되어도 그 사이 발생한 새 공유를 최초 설치 기준으로 흡수하지 않는다.
      const shareRead = deps.enabledKinds.includes("share") ? request(`${url}?shares=1`, { method: "GET" }) : null;
      const pulled = await pull();
      if (shareRead) {
        const res = await shareRead;
        if (!alive()) return;
        const snapshot = res?.status === 200 ? parseShareSnapshot(res.json) : null;
        // 기준은 첫 성공부터 보존한다. 확인 조회가 지연되면 입장만 보류한다.
        shares = snapshot;
      }
      if (!alive()) return;
      // 복귀 신호가 조회 도중 도착하면 직전 응답만으로 입장을 허용하지 않는다.
      ready = flushed && pulled && !again;
      notify();
    } while (again && alive());
  }

  const isAcked = (kind: AckKind, eventKey: string): boolean =>
    state.keys[ackStateKey(kind, eventKey)] !== undefined || outbox.some((o) => o.kind === kind && outboxEventKey(o) === eventKey);

  function clearRetry() {
    if (retryTimer !== null) clearTimeout(retryTimer);
    retryTimer = null;
  }
  /** 끝난 조회의 결과로 재시도를 정한다. 공유 목록만 실패해도 공유 배너가 막히므로 실패로 본다. */
  function settleRetry() {
    clearRetry();
    if (!alive()) return;
    if (ready && (shares !== null || !deps.enabledKinds.includes("share"))) { retries = 0; return; }
    if (retries >= retryDelays.length) return;
    retryTimer = setTimeout(() => { retryTimer = null; retries += 1; void resync(); }, retryDelays[retries]);
  }

  function resync(): Promise<void> {
    if (!active || !started || !alive()) return Promise.resolve();
    if (running) { again = true; return running; }
    clearRetry(); // 지금 조회하므로 예약한 재시도는 필요 없다
    running = runOnce().finally(() => { running = null; settleRetry(); });
    return running;
  }

  return {
    /** 비활성 종류만 있으면 아무것도 하지 않는다. 시작 직후에는 서버와 맞추기 전이므로 canAdmit 이 false 다. */
    async start(): Promise<void> {
      if (!active || started || stopped) return;
      started = true;
      try { state = parseStoredState(deps.storage?.getItem(stateKey) ?? null); } catch { state = EMPTY_ACK_STATE; }
      loadOutbox();
      if (deps.onResume) {
        try { cleanups.push(deps.onResume(() => { ready = false; shares = null; notify(); void resync(); })); } catch { /* ignore */ }
      }
      const interval = deps.safetyIntervalMs ?? 60_000;
      if (interval > 0 && typeof setInterval !== "undefined") {
        const t = setInterval(() => { void resync(); }, interval);
        cleanups.push(() => clearInterval(t));
      }
      if (deps.subscribe) {
        try {
          const unsub = await deps.subscribe(() => { void resync(); });
          if (stopped) unsub(); else cleanups.push(unsub);
        } catch { /* 구독 실패 — 주기 조회·복귀 조회가 보완한다 */ }
      }
      // 구독 직후 한 번 조회해 구독 전 구간의 누락을 메운다
      await resync();
    },
    stop(): void {
      stopped = true;
      ready = false;
      clearRetry();
      for (const c of cleanups.splice(0)) { try { c(); } catch { /* ignore */ } }
      changeListeners.clear();
      rejectListeners.clear();
    },
    /** 이 기기의 직접 확인 — 기기 정리는 즉시, 서버 전송은 대기열로(오프라인이면 복구 후 재전송). 대기열이 가득 차면 거절한다. */
    acknowledge(item: AckInput): { accepted: boolean; key: string } {
      const key = item.kind === "external" || item.kind === "share" || item.kind === "chat" ? item.key
        : item.kind === "synthetic" ? syntheticEventKey(item.eventId, item.generation)
        : pairEventKey(item.customerId ?? "", item.propertyId ?? "");
      if (!active || !started || !alive() || !deps.enabledKinds.includes(item.kind)) return { accepted: false, key };
      let entry: OutboxItem;
      if (item.kind === "chat") {
        if (!parseChatEventKey(key)) return { accepted: false, key };
        entry = { kind: "chat", key, queuedAt: now() };
      } else if (item.kind === "share") {
        if (!parseShareEventKey(key)) return { accepted: false, key };
        entry = { kind: "share", key, queuedAt: now() };
      } else if (item.kind === "external") {
        if (!parseExternalEventKey(key)) return { accepted: false, key };
        entry = { kind: "external", key, queuedAt: now() };
      } else if (item.kind === "synthetic") {
        if (!isAckUuid(item.eventId) || !isGeneration(item.generation)) return { accepted: false, key };
        entry = { key, kind: "synthetic", eventId: item.eventId.toLowerCase(), generation: item.generation, queuedAt: now() };
      } else if (item.kind === "match" || item.kind === "newMatch") {
        if (!isAckUuid(item.customerId) || !isAckUuid(item.propertyId)) return { accepted: false, key };
        entry = {
          key: internalOutboxKey(item.kind, item.customerId, item.propertyId),
          kind: item.kind,
          customerId: item.customerId.toLowerCase(),
          propertyId: item.propertyId.toLowerCase(),
          queuedAt: now(),
        };
      } else {
        return { accepted: false, key };
      }
      loadOutbox(); // 먼저 만료된 전송 대기를 정리하고 다른 탭의 대기를 포함한 뒤 중복·상한을 판단한다(만료분으로 조기 true 금지)
      if (isAcked(item.kind, key)) return { accepted: true, key };
      const next = enqueueOutbox(outbox, entry, now());
      if (!next) return { accepted: false, key }; // 가득 참 — 오래된 미전송을 버리지 않는다
      outbox = next;
      persistItem(entry);
      notify();
      void resync();
      return { accepted: true, key };
    },
    /** 카드의 고정 집합을 한 번에 반영한다. 일반 대기열 상한 때문에 큰 묶음의 뒷부분을 버리지 않는다.
     * 저장은 기존 사건별 키, 전송은 flush의 20건 단위로 분할한다. */
    acknowledgeChat(keys: readonly string[]): boolean {
      if (!active || !started || !alive() || !deps.enabledKinds.includes("chat") ||
          !keys.length || keys.some(key => !parseChatEventKey(key))) return false;
      loadOutbox();
      const queued = new Set(outbox.map(o => o.key));
      const queuedAt = now();
      for (const key of new Set(keys)) {
        if (queued.has(key) || state.keys[ackStateKey("chat", key)] !== undefined) continue;
        const entry: OutboxItem = { kind: "chat", key, queuedAt };
        outbox.push(entry);
        persistItem(entry);
      }
      notify();
      void resync();
      return true;
    },
    /** 이 종류에서 확인된 사건 키 목록 — includePending=false 이면 서버가 확정한 것만 */
    ackedKeys(kind: AckKind, includePending = true): string[] {
      const prefix = `${kind}|`;
      const out = new Set<string>();
      for (const k of Object.keys(state.keys)) if (k.startsWith(prefix)) out.add(k.slice(prefix.length));
      if (includePending) for (const o of outbox) if (o.kind === kind) out.add(outboxEventKey(o));
      return [...out];
    },
    isAcknowledged: isAcked,
    /** 서버가 확정한 확인인지(전송 대기는 제외) */
    isServerAcknowledged(kind: AckKind, eventKey: string): boolean {
      return state.keys[ackStateKey(kind, eventKey)] !== undefined;
    },
    /** 서버와 맞춘 뒤(ready)이고, 켜진 종류이며, 확인되지 않은 사건만 배너 입장을 허용한다 */
    canAdmit(kind: AckKind, eventKey: string): boolean {
      if (kind === "share" && !shares?.some((e) => e.key === eventKey && !e.acked)) return false;
      return active && started && ready && alive() && deps.enabledKinds.includes(kind) && !isAcked(kind, eventKey);
    },
    shareSnapshot: () => shares,
    isReady: () => ready,
    resync,
    snapshot: () => ({ cursor: state.cursor, keys: { ...state.keys }, outbox: outbox.length }),
    onChange(l: () => void): () => void { changeListeners.add(l); return () => changeListeners.delete(l); },
    /** 서버가 사건을 거절했을 때(권한 소멸·세대 교체) — 호출부가 최신 상태로 복원한다 */
    onRejected(l: (kind: AckKind, eventKey: string) => void): () => void { rejectListeners.add(l); return () => rejectListeners.delete(l); },
  };
}
