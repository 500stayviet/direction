/**
 * 문의 채팅(8-4) 클라이언트 — API 호출과 순수 헬퍼.
 * 서버가 돌려준 공개 값만 다룬다(원본 ID·상대 계정 ID는 받지 않는다).
 */
import { isOwnInquiryCard, type OwnInquiryCard } from "@/lib/inquiryOwnCard";
import { joinLatest, warmThread } from "@/lib/inquiryThreadCache";
import { isInquiryMatchCards, matchSummary, type InquiryMatchCards } from "@/lib/inquiryMatchCards";
import { isFilterActive, type MatchAmountFilter } from "@/lib/matchAmountFilter";
import { summarizeNetworkItem, type NetworkBaseKind, type NetworkItemSummary, type NetworkMatchItem } from "@/lib/networkMatchClient";

import { isAlertD1ActiveInBrowser } from "@/lib/alertAcknowledgements";
import { READ_BATCH_MAX, isCount, parseUnreadResponse, type UnreadSnapshot } from "@/lib/inquiryUnread";

import { endListSession, invalidateListCache, removeThreadFromListCache, requestListRefresh } from "@/lib/inquiryListCache";

export const INQUIRY_MESSAGE_MAX = 1000;
export const LIST_POLL_MS = 15_000;
export const THREAD_POLL_MS = 5_000;
/** 새 메시지 `after` 페이지를 끝까지 읽는 반복 상한(무한 루프 방지) */
export const AFTER_PAGE_LIMIT = 20;

/** clientRequestId 는 내가 보낸 메시지에만 서버가 돌려준다(임시 말풍선 병합용) */
export type InquiryMessage = { id: string; mine: boolean; body: string; createdAt: string; clientRequestId?: string };

export type InquiryThread = {
  threadId: string;
  role: "initiator" | "recipient";
  initiatorKind: NetworkBaseKind;
  summary: unknown;
  createdAt: string;
  lastMessageAt: string;
  lastMessage: InquiryMessage | null;
  counterpartName: string;
  /** 최신 공개 동의가 확인된 번호만 — 없으면 null */
  counterpartPhone: string | null;
  /** 목록 응답에만 있다 — 내가 받고 아직 확인하지 않은 메시지 수 */
  unreadCount?: number;
  /** 거래 종료(원본 고객·매물 중 하나가 계약완료·삭제) — 열람만 가능. 없으면 진행 중으로 본다 */
  closed?: boolean;
  ownRecord?: OwnInquiryCard | null;
  /** 서버가 매번 다시 검증한 양쪽 공개 카드 — 없으면(undefined) 보강 실패, 항목이 null 이면 공개 해제·권한 없음 */
  matchCards?: InquiryMatchCards;
};

export type ApiFail = {
  ok: false;
  status: number;
  message: string;
  retryAfterSeconds?: number;
};
export type ApiResult<T> = ({ ok: true } & T) | ApiFail;

const GENERIC_ERROR = "요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.";

async function call<T>(path: string, init?: { method?: "GET" | "POST"; body?: unknown }): Promise<ApiResult<T>> {
  try {
    const auth = await import("./auth");
    const token = await auth.getAccessToken();
    // 요청 시작 시점의 인증 세대 — 응답이 돌아왔을 때 계정이 바뀌었다면 전역 상태를 건드리지 않는다
    const epoch0 = auth.getAuthEpoch();
    const sameAuth = () => auth.getAuthEpoch() === epoch0;
    if (!token) {
      endListSession();
      return { ok: false, status: 401, message: "로그인이 필요합니다." };
    }
    const res = await fetch(path, {
      method: init?.method ?? "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(isAlertD1ActiveInBrowser() ? { "x-alert-sync": "2" } : {}),
        ...(init?.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
      credentials: "same-origin",
      cache: "no-store",
    });
    noteServerDate(res.headers?.get?.("date") ?? null);
    const json = (await res.json().catch(() => null)) as
      | (Record<string, unknown> & { ok?: boolean; message?: string; retryAfterSeconds?: number })
      | null;
    if (!res.ok || !json?.ok) {
      // 401 은 전역 정리, 방 단위 경로의 404 는 그 방만 캐시에서 제거(늦은 응답은 세대로 무효화)
      if (res.status === 401) {
        if (sameAuth()) endListSession();
      } else if (res.status === 404 && sameAuth()) {
        const m = /^\/api\/property-inquiries\/([^/?]+)/.exec(path);
        if (m && m[1] !== "prepare") removeThreadFromListCache(decodeURIComponent(m[1]));
      }
      return {
        ok: false,
        status: res.status,
        message: json?.message || GENERIC_ERROR,
        ...(typeof json?.retryAfterSeconds === "number" ? { retryAfterSeconds: json.retryAfterSeconds } : {}),
      };
    }
    // 전송·신규 문의·숨기기 같은 변경 성공은 목록 캐시를 무효화한다(읽음 저장은 목록 내용을 바꾸지 않음)
    if (init?.method === "POST" && sameAuth() && !/\/(?:read(?:-status)?|prepare)$/.test(path)) {
      invalidateListCache();
      // 숨김은 확정 응답을 받은 화면이 직접 처리한다 — 그 외 전송·신규 문의 성공은 열린 목록 갱신으로 연결
      if (!/\/hide$/.test(path)) requestListRefresh();
    }
    return json as unknown as ApiResult<T>;
  } catch {
    return { ok: false, status: 0, message: GENERIC_ERROR };
  }
}

// ---------------------------------------------------------------------------
// 서버 시각 보정 — 기기 시계 오차가 "30분 경과" 판단을 흔들지 않게 응답 Date 헤더로 보정한다
// ---------------------------------------------------------------------------

let serverOffsetMs: number | null = null;

/** 응답 Date 헤더(초 단위)와 기기 시각의 차이 — 읽을 수 없으면 null */
export function offsetFromDateHeader(header: string | null | undefined, deviceNowMs: number): number | null {
  if (!header) return null;
  const t = Date.parse(header);
  return Number.isFinite(t) ? t - deviceNowMs : null;
}

function noteServerDate(header: string | null) {
  const off = offsetFromDateHeader(header, Date.now());
  if (off !== null) serverOffsetMs = off;
}

/** 서버 기준 현재 시각(ms) — 아직 서버 시각을 받지 못했으면 기기 시각 */
export function serverNowMs(deviceNowMs: number = Date.now()): number {
  return deviceNowMs + (serverOffsetMs ?? 0);
}

export function newRequestId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  } catch {
    /* fall through */
  }
  return `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

const MALFORMED: ApiFail = { ok: false, status: 0, message: GENERIC_ERROR };

function isMessage(m: unknown): m is InquiryMessage {
  const o = m as InquiryMessage | null;
  return !!o && typeof o.id === "string" && o.id !== "" && typeof o.body === "string" && typeof o.createdAt === "string" && typeof o.mine === "boolean" && (o.clientRequestId === undefined || typeof o.clientRequestId === "string");
}
function isThread(t: unknown): t is InquiryThread {
  const o = t as InquiryThread | null;
  return (
    !!o &&
    typeof o.threadId === "string" &&
    o.threadId !== "" &&
    typeof o.counterpartName === "string" &&
    (o.unreadCount === undefined || isCount(o.unreadCount)) && // 있으면 0 이상 안전 정수
    (o.closed === undefined || typeof o.closed === "boolean") &&
    (o.ownRecord == null || isOwnInquiryCard(o.ownRecord)) &&
    (o.matchCards === undefined || isInquiryMatchCards(o.matchCards))
  );
}

/** 성공 응답이어도 필수 값이 빠졌으면 성공으로 다루지 않는다. */
async function checked<T>(p: Promise<ApiResult<T>>, valid: (r: T) => boolean): Promise<ApiResult<T>> {
  const r = await p;
  if (!r.ok) return r;
  return valid(r) ? r : MALFORMED;
}

/** 전체 미읽음(합계·방별) — 응답을 엄격히 검증하고, 이상하면 성공으로 다루지 않는다 */
export async function loadUnread(): Promise<
  ApiResult<{ unread: UnreadSnapshot; counterpartNames: ReadonlyMap<string, string> }>
> {
  const r = await call<{ total: unknown; threads: unknown }>("/api/property-inquiries/unread");
  if (!r.ok) return r;
  const unread = parseUnreadResponse(r);
  if (!unread || isAlertD1ActiveInBrowser() !== !!unread.keysByThread) return MALFORMED;
  // 앱 안 알림 제목용 상대 업체명(선택) — 집계 검증과 별개로, 문자열인 것만 표시 전용으로 받는다
  const counterpartNames = new Map<string, string>();
  for (const t of r.threads as { threadId?: unknown; counterpartShopName?: unknown }[]) {
    if (typeof t?.threadId === "string" && typeof t.counterpartShopName === "string" && t.counterpartShopName) {
      counterpartNames.set(t.threadId, t.counterpartShopName);
    }
  }
  return { ok: true, unread, counterpartNames };
}

/** 읽음 저장 — 실제로 본 수신 메시지 ID(최대 100개). 응답 값도 검증한다. */
export async function markMessagesRead(threadId: string, messageIds: string[]): Promise<ApiResult<{ marked: number; unreadCount: number }>> {
  if (messageIds.length === 0 || messageIds.length > READ_BATCH_MAX) return MALFORMED;
  return checked(
    call<{ marked: number; unreadCount: number }>(`/api/property-inquiries/${encodeURIComponent(threadId)}/read`, {
      method: "POST",
      body: { messageIds },
    }),
    (r) => isCount(r.marked) && isCount(r.unreadCount) && r.marked <= messageIds.length
  );
}

export const listThreads = (cursor?: string | null) =>
  checked(
    call<{ threads: InquiryThread[]; nextCursor: string | null }>(
      `/api/property-inquiries?limit=30${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`
    ),
    (r) => Array.isArray(r.threads) && r.threads.every(isThread)
  );

export type MessagePage = {
  firstUnreadId?: string | null;
  hasNewer?: boolean;
  thread: InquiryThread;
  messages: InquiryMessage[];
  hasMore: boolean;
  olderCursor?: string | null;
  newestCursor: string | null;
};

const messagesPath = (threadId: string) => `/api/property-inquiries/${encodeURIComponent(threadId)}/messages`;

/**
 * 메시지 페이지 응답 검증 — 요청한 방 ID와 일치하고 hasMore·커서가 서로 맞아야 성공으로 다룬다.
 * - latest/before: hasMore 면 olderCursor 필수, 메시지가 있으면 newestCursor 필수.
 * - after: 메시지가 있으면 newestCursor 필수(커서가 앞으로 가야 하므로).
 */
export function validMessagePage(r: MessagePage, threadId: string, mode: "latest" | "before" | "after"): boolean {
  if (!isThread(r.thread) || r.thread.threadId !== threadId) return false;
  if (!Array.isArray(r.messages) || !r.messages.every(isMessage)) return false;
  if (r.firstUnreadId != null && !r.messages.some(m => !m.mine && m.id === r.firstUnreadId)) return false;
  if (r.hasNewer && (!r.firstUnreadId || mode !== "latest")) return false;
  if (typeof r.hasMore !== "boolean") return false;
  const hasNewest = typeof r.newestCursor === "string" && r.newestCursor !== "";
  if (r.messages.length > 0 && !hasNewest) return false;
  if (r.newestCursor !== null && r.newestCursor !== undefined && typeof r.newestCursor !== "string") return false;
  if (mode !== "after" && r.hasMore) {
    if (typeof r.olderCursor !== "string" || r.olderCursor === "") return false;
  }
  return true;
}

/** 전송 응답 검증 — 보낸 본문·내 메시지 여부·필수 값이 맞아야 전송 성공으로 표시한다. */
export function validSendResult(r: { duplicate?: unknown; message?: unknown }, sentBody: string): boolean {
  if (typeof r.duplicate !== "boolean") return false;
  const m = r.message;
  return isMessage(m) && m.mine === true && m.body === sentBody;
}

export const loadLatestMessages = (threadId: string, userId: string, epoch: number) =>
  joinLatest(threadId, { userId, epoch }, () =>
    checked(call<MessagePage>(messagesPath(threadId)), (r) => validMessagePage(r, threadId, "latest")));
export const loadOlderMessages = (threadId: string, before: string) =>
  checked(call<MessagePage>(`${messagesPath(threadId)}?before=${encodeURIComponent(before)}`), (r) =>
    validMessagePage(r, threadId, "before")
  );
export const loadNewerMessages = (threadId: string, after: string) =>
  checked(call<MessagePage>(`${messagesPath(threadId)}?after=${encodeURIComponent(after)}`), (r) =>
    validMessagePage(r, threadId, "after")
  );

export type MessageDelta = Omit<MessagePage, "thread"> & { threadId: string };
export function validMessageDelta(r: MessageDelta, threadId: string) {
  return r.threadId === threadId && Array.isArray(r.messages) && r.messages.every(isMessage) &&
    typeof r.hasMore === "boolean" && typeof r.newestCursor === "string" && !!r.newestCursor;
}
export const loadMessageDelta = (threadId: string, after: string) =>
  checked(call<MessageDelta>(`${messagesPath(threadId)}?after=${encodeURIComponent(after)}&delta=1`), r => validMessageDelta(r, threadId));

/** 읽음·카드·전화 상태를 변경하지 않는 RAM 사전 조회. 서버 커서가 있을 때는 추가분만 가져온다. */
export function prepareIncomingThread(threadId: string, userId: string, epoch: number, active: () => boolean) {
  return warmThread(threadId, { userId, epoch }, active, async cached => {
    if (cached?.newestCursor) {
      const delta = await loadMessageDelta(threadId, cached.newestCursor);
      if (!delta.ok || !delta.messages.length) return null;
      const messages = mergeMessages(cached.messages, delta.messages);
      const last = messages[messages.length - 1];
      return { ...cached, messages, newestCursor: delta.newestCursor,
        thread: { ...cached.thread, lastMessage: last, lastMessageAt: last.createdAt } };
    }
    const page = await loadLatestMessages(threadId, userId, epoch);
    if (!page.ok) return null;
    // 요약은 warmThread 가 활성·삭제·동일 스냅샷 검사를 통과한 뒤에만 저장한다(철회·보강 실패면 null 로 지움)
    return { matchSummary: matchSummary(page.thread.matchCards),
      threadId, userId, epoch, thread: page.thread, messages: page.messages,
      newestCursor: page.newestCursor, olderCursor: page.olderCursor ?? null, readIds: [], readCheckedAt: 0 };
  });
}

export function incomingAfter(messages: InquiryMessage[], previous: string | null) {
  if (!previous || messages.at(-1)?.id === previous) return 0;
  const i = messages.findIndex(m => m.id === previous);
  return i < 0 ? 0 : messages.slice(i + 1).filter(m => !m.mine).length;
}

export const sendInquiryMessage = (threadId: string, body: string, clientRequestId: string) =>
  checked(
    call<{ duplicate: boolean; message: InquiryMessage }>(messagesPath(threadId), {
      method: "POST",
      body: { body, clientRequestId },
    }),
    (r) => validSendResult(r, body)
  );

// ---------------------------------------------------------------------------
// 내 목록에서 숨기기(8-12 UI) — 서버 계약: lastMessageId 필수(빈 방이면 명시적 null)·clientRequestId 필수
// ---------------------------------------------------------------------------

export type HideResult = { hidden: boolean; unreadCount: number; replayed: boolean };

/** 숨기기 — 목록 스냅샷의 마지막 메시지 ID(없으면 null)를 반드시 보낸다. 응답 값도 검증한다. */
export const hideInquiryThread = (threadId: string, lastMessageId: string | null, clientRequestId: string) =>
  checked(
    call<HideResult>(`/api/property-inquiries/${encodeURIComponent(threadId)}/hide`, {
      method: "POST",
      body: { lastMessageId, clientRequestId },
    }),
    (r) => typeof r.hidden === "boolean" && isCount(r.unreadCount) && typeof r.replayed === "boolean"
  );

export type HideAttempt = { threadId: string; lastMessageId: string | null; id: string };

/** 확인 모달을 연 시점의 목록 스냅샷에서 숨김 경계로 보낼 값 — 마지막 메시지 ID, 빈 방이면 null */
export function hideSnapshotOf(thread: Pick<InquiryThread, "lastMessage">): string | null {
  return thread.lastMessage?.id ?? null;
}

/**
 * 같은 방·같은 경계의 재시도는 같은 요청 ID 를 다시 쓰고(서버가 재전송을 판별), 경계가 바뀌었거나
 * 다른 방이면 새 ID 를 만든다. 서버가 처리한 요청의 재전송은 상태를 바꾸지 않는다.
 */
export function hideAttemptFor(
  pending: HideAttempt | null,
  threadId: string,
  lastMessageId: string | null,
  make: () => string = newRequestId
): HideAttempt {
  return pending && pending.threadId === threadId && pending.lastMessageId === lastMessageId
    ? pending
    : { threadId, lastMessageId, id: make() };
}

/** 성공 응답이 hidden=true 일 때만 내 목록에서 뺀다(false 는 새 수신 등 서버의 현재 상태를 다시 조회해 따른다) */
export function removeAfterHide(result: Pick<HideResult, "hidden">): boolean {
  return result.hidden === true;
}

/**
 * 숨긴 방이 진행 중이던 조회 응답으로 되살아나지 않게 한다.
 * hiddenAt: 방 ID → 숨김 성공 시점의 카운터. 조회 시작 카운터가 그보다 작으면(숨김 성공 전에 시작) 그 방은 뺀다.
 * 숨김 성공 뒤에 시작한 조회는 서버가 이미 반영한 결과이므로 그대로 쓴다(새 메시지·재문의로 돌아온 방 포함).
 */
export function dropHiddenSince(
  threads: InquiryThread[],
  hiddenAt: ReadonlyMap<string, number>,
  startedAt: number
): InquiryThread[] {
  if (hiddenAt.size === 0) return threads;
  const out = threads.filter((t) => {
    const at = hiddenAt.get(t.threadId);
    return at === undefined || startedAt >= at;
  });
  return out.length === threads.length ? threads : out;
}

// ---------------------------------------------------------------------------
// 상대방 읽음 표시(8-13 UI) — 서버 계약: POST …/read-status {messageIds(≤100)} → statuses[{messageId, read}]
// ---------------------------------------------------------------------------

export const READ_STATUS_BATCH_MAX = 100;
export type ReadStatusRow = { messageId: string; read: boolean };

/** 응답 검증 — 요청한 ID 만, 중복 없이, read 는 boolean. 이상하면 성공으로 다루지 않는다. */
export function validReadStatuses(statuses: unknown, requested: readonly string[]): statuses is ReadStatusRow[] {
  if (!Array.isArray(statuses)) return false;
  const asked = new Set(requested.map((id) => id.toLowerCase()));
  const seen = new Set<string>();
  for (const r of statuses as Partial<ReadStatusRow>[]) {
    if (!r || typeof r.messageId !== "string" || typeof r.read !== "boolean") return false;
    const id = r.messageId.toLowerCase();
    if (!asked.has(id) || seen.has(id)) return false;
    seen.add(id);
  }
  return true;
}

/** 내 발신 메시지의 상대 읽음 상태 조회(읽기 전용) */
export function loadReadStatuses(threadId: string, messageIds: string[]) {
  if (messageIds.length === 0 || messageIds.length > READ_STATUS_BATCH_MAX) return Promise.resolve(MALFORMED);
  return checked(
    call<{ statuses: ReadStatusRow[] }>(`/api/property-inquiries/${encodeURIComponent(threadId)}/read-status`, {
      method: "POST",
      body: { messageIds },
    }),
    (r) => validReadStatuses(r.statuses, messageIds)
  );
}

/** 화면이 들고 있는 읽음 상태 — read 는 한 번 확정되면 되돌리지 않는다(후속 오류·재조회로 지워지지 않음) */
export type ReadView = {
  read: ReadonlySet<string>;
  checked: ReadonlySet<string>;
  failed: boolean;
  /** 메시지 ID → 마지막으로 조회를 시도한 회차(없으면 아직 시도 전). 제한 배치 순환의 기준 */
  attempted: ReadonlyMap<string, number>;
  round: number;
};
export const EMPTY_READ_VIEW: ReadView = { read: new Set(), checked: new Set(), failed: false, attempted: new Map(), round: 0 };

/**
 * 이번에 조회할 내 메시지 ID(최대 100개) — 읽음이 확정되지 않은 것만(확정 초록은 다시 묻지 않는다).
 * 아직 한 번도 시도하지 않은 항목을 먼저(최신순), 그다음은 가장 오래 전에 시도한 항목부터 돌려서
 * 100개를 넘는 미확인 메시지도 모두 조회 기회를 갖는다(최신 100개만 반복하지 않는다).
 */
export function readCheckIds(
  messages: readonly Pick<InquiryMessage, "id" | "mine">[],
  view: ReadView,
  max: number = READ_STATUS_BATCH_MAX
): string[] {
  const cand: { id: string; order: number; at: number }[] = [];
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i];
    if (m.mine && !view.read.has(m.id.toLowerCase())) {
      cand.push({ id: m.id, order: messages.length - 1 - i, at: view.attempted.get(m.id.toLowerCase()) ?? 0 });
    }
  }
  // 시도 회차가 낮을수록(시도 전=0) 먼저, 같은 회차 안에서는 최신 메시지 먼저
  cand.sort((a, b) => a.at - b.at || a.order - b.order);
  return cand.slice(0, max).map((c) => c.id);
}

/**
 * 성공한 조회 반영 — read 는 합집합, 응답에 있는 항목은 checked.
 * requested(이번에 물은 ID 전체)는 응답에 없어도(만료·대상 아님) 시도한 것으로 기록해 다음 배치에서 뒤로 보낸다.
 */
export function applyReadCheck(
  view: ReadView,
  statuses: readonly ReadStatusRow[],
  requested: readonly string[] = statuses.map((s) => s.messageId)
): ReadView {
  const read = new Set(view.read);
  const checkedIds = new Set(view.checked);
  for (const s of statuses) {
    const id = s.messageId.toLowerCase();
    checkedIds.add(id);
    if (s.read) read.add(id);
  }
  const round = view.round + 1;
  const attempted = new Map(view.attempted);
  for (const id of requested) attempted.set(id.toLowerCase(), round);
  return { read, checked: checkedIds, failed: false, attempted, round };
}

/** 조회 실패 — 이미 확정된 읽음은 유지하고, 미확정 항목은 "확인 불가"로 표시되게 한다 */
export function markReadCheckFailed(view: ReadView): ReadView {
  return view.failed ? view : { ...view, failed: true };
}

export type ReadDotState = "read" | "unread" | "checking" | "unknown";

/** 말풍선 점 — read=초록, unread=회색, checking=조회 전, unknown=조회 오류(미확정 항목) */
export function readDotState(view: ReadView, messageId: string): ReadDotState {
  const id = messageId.toLowerCase();
  if (view.read.has(id)) return "read";
  if (view.failed) return "unknown";
  return view.checked.has(id) ? "unread" : "checking";
}

/** 점 크기(px) — 파란 말풍선 위에서도 PC·모바일 모두 보이도록 10px */
export const READ_DOT_SIZE_PX = 10;

/**
 * 파란 말풍선(#3182F6) 위 읽음 점 스타일 — 상태마다 모양·색이 달라 구분된다.
 * checking=은은히 깜빡이는 연회색(미확정, 미읽음으로 단정하지 않음), unread=회색, read=초록(확정),
 * unknown=앰버 빈 원(조회 실패 — 미읽음으로 단정하지 않음). 투명 배경 점은 없다(unknown 은 굵은 테두리).
 */
export function readDotClassName(state: ReadDotState): string {
  const base = "inline-block h-2.5 w-2.5 shrink-0 rounded-full";
  switch (state) {
    case "read":
      return `${base} bg-emerald-400 ring-1 ring-white/80`;
    case "unread":
      return `${base} bg-gray-300 ring-1 ring-white/80`;
    case "checking":
      return `${base} bg-gray-200 ring-1 ring-white/60 animate-pulse motion-reduce:animate-none`;
    default:
      return `${base} border-2 border-amber-300 bg-blue-600/40`;
  }
}

export const READ_DOT_LABEL: Record<ReadDotState, string> = {
  read: "상대가 확인했어요",
  unread: "상대가 아직 확인하지 않았어요",
  checking: "읽음 여부 확인 중",
  unknown: "읽음 여부를 확인하지 못했어요",
};

// ---------------------------------------------------------------------------
// 30분 무응답 전화 안내(8-13 UI)
// ---------------------------------------------------------------------------

export const REPLY_REMINDER_MS = 30 * 60 * 1000;
export const REPLY_REMINDER_TEXT = "아직 답변이 없어요. 필요하면 전화로 문의해 보세요.";
/** 공개 번호가 없으면 누를 수 없는 전화를 권하지 않는다 */
export const REPLY_REMINDER_TEXT_NO_PHONE = "아직 답변이 없어요.";

export function replyReminderText(contact: { kind: string } | null): string {
  return contact?.kind === "dial" ? REPLY_REMINDER_TEXT : REPLY_REMINDER_TEXT_NO_PHONE;
}
export const PHONE_UNDISCLOSED_TEXT = "상대가 업무 전화번호를 공개하지 않았어요.";
export const PHONE_UNKNOWN_TEXT = "연락처 상태를 확인하지 못했어요. 잠시 후 다시 확인해요.";

/**
 * 실제 최신 메시지 — 로컬 목록의 마지막과 서버가 알려 준 방의 lastMessage 중 더 나중 것.
 * (after 페이지가 다 도착하기 전에도 이미 도착한 상대 답변을 무시하지 않고, 방금 보낸 로컬 성공 발신도 놓치지 않는다)
 */
export function latestMessageOf(
  messages: readonly InquiryMessage[],
  threadLast: InquiryMessage | null | undefined
): InquiryMessage | null {
  const local = messages[messages.length - 1] ?? null;
  if (!local) return threadLast ?? null;
  if (!threadLast) return local;
  return compareMessageKey(threadLast, local) > 0 ? threadLast : local;
}

/**
 * 안내가 되는 시각(ms) — 진행 중인 방이고 최신 조회가 성공했으며 실제 최신 메시지가 내 발신일 때만 값이 있다.
 * (상대 답변·새 발신·종료·조회 실패·메시지 없음이면 null — 안내 대상이 아니다)
 */
export function replyReminderDueAt(
  messages: readonly InquiryMessage[],
  thread: Pick<InquiryThread, "closed" | "lastMessage"> | null,
  latestOk: boolean
): number | null {
  if (!thread || thread.closed === true || !latestOk) return null;
  const last = latestMessageOf(messages, thread.lastMessage);
  if (!last || !last.mine) return null;
  const t = Date.parse(last.createdAt);
  return Number.isFinite(t) ? t + REPLY_REMINDER_MS : null;
}

/** 서버 기준 현재 시각이 due 이상(정확히 30:00 포함, 29:59 는 아님)일 때 표시 */
export function shouldShowReplyReminder(dueAt: number | null, nowMs: number): boolean {
  return dueAt !== null && nowMs >= dueAt;
}

/** 연락처 영역의 상태 — 번호가 있으면 tel, 없으면 이유를 구분한다(로그인 전화번호 등으로 대체하지 않음) */
export function phoneStatus(
  thread: Pick<InquiryThread, "counterpartPhone"> | null,
  latestOk: boolean
): { kind: "dial"; phone: string } | { kind: "undisclosed" } | { kind: "unknown" } | null {
  if (!thread) return null;
  if (!latestOk) return { kind: "unknown" };
  const phone = phoneToDial(thread, latestOk);
  return phone ? { kind: "dial", phone } : { kind: "undisclosed" };
}

/** 현재 저장된(화면에 적용된) 금액 범위를 서버 검증용 본문으로 — 공란과 0을 구분한다. */
export function inquiryFilterBody(filter: MatchAmountFilter | null | undefined) {
  if (!isFilterActive(filter)) return undefined;
  const out: Record<string, number> = {};
  const put = (k: string, v: number | undefined) => {
    if (v !== undefined) out[k] = v;
  };
  put("depositMin", filter.deposit?.min);
  put("depositMax", filter.deposit?.max);
  put("rentMin", filter.monthlyRent?.min);
  put("rentMax", filter.monthlyRent?.max);
  return Object.keys(out).length ? out : undefined;
}

export type InquiryPairInput = {
  baseKind: NetworkBaseKind; baseId: string; targetPublicId: string;
  filter?: MatchAmountFilter | null;
};
function inquiryPairBody(input: InquiryPairInput) {
  const filter = inquiryFilterBody(input.filter);
  return {
    ...(input.baseKind === "customer" ? { customerId: input.baseId } : { propertyId: input.baseId }),
    targetPublicId: input.targetPublicId,
    ...(filter ? { filter } : {}),
  };
}
export type PreparedInquiry = {
  threadId: string | null; ownRecord: OwnInquiryCard | null; matchCards?: InquiryMatchCards;
  counterpartName: string; counterpartPhone: string | null; initiatorKind: NetworkBaseKind;
};
export function prepareInquiry(input: InquiryPairInput) {
  return checked(call<PreparedInquiry>("/api/property-inquiries/prepare", { method: "POST", body: inquiryPairBody(input) }),
    (r) => (r.threadId === null || typeof r.threadId === "string") && (r.ownRecord === null || isOwnInquiryCard(r.ownRecord)) &&
      (r.matchCards === undefined || isInquiryMatchCards(r.matchCards)) &&
      typeof r.counterpartName === "string" && (r.counterpartPhone === null || typeof r.counterpartPhone === "string") && r.initiatorKind === input.baseKind);
}
export function buildDraftInquiryPath(input: InquiryPairInput): string {
  const q = new URLSearchParams({kind: input.baseKind, base: input.baseId, target: input.targetPublicId});
  const f = inquiryFilterBody(input.filter);
  if (f) for (const [key, value] of Object.entries(f)) q.set(key, String(value));
  return `/chat/new?${q.toString()}`;
}
// 1회 인계만, 계정/인증 세대/경로 결합 및 10초 만료. 상세 복귀에는 준비 API를 다시 사용한다.
let preparedHandoff: { userId: string; epoch: number; path: string; value: PreparedInquiry; at: number } | null = null;
export function rememberPreparedInquiry(userId: string, epoch: number, path: string, value: PreparedInquiry) {
  preparedHandoff = { userId, epoch, path, value, at: Date.now() };
}
export function takePreparedInquiry(userId: string, epoch: number, path: string): PreparedInquiry | null {
  const saved = preparedHandoff;
  preparedHandoff = null;
  return saved && saved.userId === userId && saved.epoch === epoch && saved.path === path && Date.now() - saved.at <= 10_000 ? saved.value : null;
}
export function clearPreparedInquiry() { preparedHandoff = null; }
export function createInquiry(input: InquiryPairInput & { message: string; clientRequestId: string }) {
  return checked(call<{ created: boolean; thread: InquiryThread; message: InquiryMessage }>("/api/property-inquiries", {
    method: "POST",
    body: { ...inquiryPairBody(input), message: input.message, clientRequestId: input.clientRequestId },
  }), (r) => isThread(r.thread) && isMessage(r.message) && r.message.mine && r.message.body === input.message.trim());
}

// ---------------------------------------------------------------------------
// 순수 헬퍼
// ---------------------------------------------------------------------------

/** 입력 검증 — 공백만이거나 1000자 초과면 보낼 수 없다. */
export function validateDraft(raw: string): { ok: true; body: string } | { ok: false; message: string } {
  const body = raw.trim();
  if (!body) return { ok: false, message: "메시지를 입력해 주세요." };
  if (body.length > INQUIRY_MESSAGE_MAX) {
    return { ok: false, message: `메시지는 ${INQUIRY_MESSAGE_MAX}자까지 보낼 수 있어요.` };
  }
  return { ok: true, body };
}

/** 일반 Enter만 전송으로 처리한다. 한글 IME 조합 완료와 줄바꿈은 그대로 둔다. */
export function isChatSendEnter(event: {
  key: string; shiftKey?: boolean; ctrlKey?: boolean; altKey?: boolean;
  metaKey?: boolean; isComposing?: boolean; keyCode?: number;
}): boolean {
  return event.key === "Enter" && !event.shiftKey && !event.ctrlKey && !event.altKey &&
    !event.metaKey && !event.isComposing && event.keyCode !== 229;
}

/**
 * 실패한 전송의 재시도 — 본문이 같으면 같은 요청 ID를 다시 쓰고(서버가 중복을 걸러냄),
 * 본문이 바뀌었으면 새 ID를 만든다.
 */
export function requestIdForSend(
  pending: { body: string; id: string } | null,
  body: string,
  make: () => string = newRequestId
): { body: string; id: string } {
  return pending && pending.body === body ? pending : { body, id: make() };
}

/**
 * 서버 정렬 키 비교 — (created_at, id). 시각은 마이크로초까지 보존해 문자열로 비교한다
 * (Date 로 바꾸면 마이크로초가 사라져 같은 밀리초의 순서가 뒤바뀐다).
 */
export function compareMessageKey(
  a: { createdAt: string; id: string },
  b: { createdAt: string; id: string }
): number {
  const pa = splitTs(a.createdAt);
  const pb = splitTs(b.createdAt);
  if (pa.ms !== pb.ms) return pa.ms < pb.ms ? -1 : 1;
  if (pa.frac !== pb.frac) return pa.frac < pb.frac ? -1 : 1;
  return a.id === b.id ? 0 : a.id < b.id ? -1 : 1;
}

function splitTs(iso: string): { ms: number; frac: string } {
  const m = /^(.*?T\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(.*)$/.exec(iso);
  if (!m) return { ms: Date.parse(iso) || 0, frac: "000000" };
  return { ms: Date.parse(`${m[1]}${m[3]}`) || 0, frac: (m[2] ?? "").padEnd(6, "0") };
}

/** ID 중복 없이 합치고 서버 시각+ID 순으로 정렬한다. 변화가 없으면 같은 배열을 돌려준다. */
export function mergeMessages(existing: InquiryMessage[], incoming: InquiryMessage[]): InquiryMessage[] {
  if (incoming.length === 0) return existing;
  const seen = new Set(existing.map((m) => m.id));
  const add = incoming.filter((m) => {
    if (seen.has(m.id)) return false;
    seen.add(m.id);
    return true;
  });
  if (add.length === 0) return existing;
  return [...existing, ...add].sort(compareMessageKey);
}
/**
 * 재진입 첫 최신 조회 결과와 캐시를 합친다 — 빈틈·중복 없이.
 * 최신 페이지와 캐시가 겹칠 때만(연속 구간 보장) 병합하고 캐시의 확정 커서를 유지한다.
 * 겹치지 않거나 캐시가 잘렸거나 서버에 더 이전이 없으면 최신 페이지와 서버 커서만 쓴다(커서를 만들어 내지 않는다).
 */
export function reconcileLatest(
  cached: { messages: InquiryMessage[]; olderCursor: string | null; olderKnown: boolean },
  latest: { messages: InquiryMessage[]; olderCursor: string | null; hasMore: boolean }
): { messages: InquiryMessage[]; olderCursor: string | null } {
  const fromServer = { messages: latest.messages, olderCursor: latest.hasMore ? latest.olderCursor : null };
  if (!latest.hasMore || cached.messages.length === 0 || !cached.olderKnown) return fromServer;
  const have = new Set(cached.messages.map((m) => m.id));
  if (!latest.messages.some((m) => have.has(m.id))) return fromServer;
  return { messages: mergeMessages(cached.messages, latest.messages), olderCursor: cached.olderCursor };
}

export const appendMessages = mergeMessages;
export const prependMessages = mergeMessages;

/** 429 안내 — 서버가 준 대기 초(없으면 30초)를 1~300초로 제한한다. */
export function cooldownSeconds(retryAfterSeconds: number | undefined): number {
  const n = Number(retryAfterSeconds);
  return Number.isFinite(n) && n >= 1 ? Math.min(Math.ceil(n), 300) : 30;
}

/** 전송 성공 뒤 입력 정리 — 전송 중 사용자가 새로 쓴 초안은 지우지 않는다. */
export function draftAfterSend(currentDraft: string, sentBody: string): string {
  return currentDraft.trim() === sentBody ? "" : currentDraft;
}

// ---------------------------------------------------------------------------
// 즉시 전송 UI(8-15) — 서버 응답 전 임시 말풍선(메모리 전용). 확정 메시지와 분리한다.
// ---------------------------------------------------------------------------

export type OutboxItem = { id: string; body: string; state: "sending" | "failed"; error: string | null };

export function outboxAdd(list: readonly OutboxItem[], id: string, body: string): OutboxItem[] {
  return list.some((o) => o.id === id) ? [...list] : [...list, { id, body, state: "sending", error: null }];
}

export function outboxSending(list: readonly OutboxItem[], id: string): OutboxItem[] {
  return list.map((o) => (o.id === id ? { ...o, state: "sending" as const, error: null } : o));
}

export function outboxFail(list: readonly OutboxItem[], id: string, error: string): OutboxItem[] {
  return list.map((o) => (o.id === id ? { ...o, state: "failed" as const, error } : o));
}

export function outboxRemove(list: readonly OutboxItem[], id: string): OutboxItem[] {
  return list.filter((o) => o.id !== id);
}

/**
 * 서버가 이미 확정한 내 메시지(요청 식별자 일치)는 임시 항목에서 뺀다.
 * 본문·시각이 비슷하다는 이유로 합치지 않는다 — 같은 본문의 별개 전송은 별개 말풍선이다.
 */
export function outboxDropConfirmed(list: readonly OutboxItem[], messages: readonly InquiryMessage[]): OutboxItem[] {
  if (list.length === 0) return [];
  const confirmed = new Set<string>();
  for (const m of messages) if (m.mine && m.clientRequestId) confirmed.add(m.clientRequestId);
  const out = list.filter((o) => !confirmed.has(o.id));
  return out.length === list.length ? (list as OutboxItem[]) : out;
}

export function hasFailedOutbox(list: readonly OutboxItem[]): boolean {
  return list.some((o) => o.state === "failed");
}

/** 새 전송 시작 가능 여부 — 진행 중 1건·실패 항목이 남아 있으면 막는다(작성·초안 보존은 허용). */
export function canStartSend(sending: boolean, list: readonly OutboxItem[]): boolean {
  return !sending && !hasFailedOutbox(list);
}

/**
 * 일반 전송·실패 말풍선 재전송 공통 조건 — 진행 중 아님, 429 대기 없음, 최신 조회 성공, 거래 종료 아님.
 * (복구되어 정상 조회에 성공하면 다시 true)
 */
export function canDispatchSend(s: { sending: boolean; cooldown: number; canSend: boolean; ready: boolean }): boolean {
  return !s.sending && s.cooldown <= 0 && s.canSend && s.ready;
}

/** 더 보기 응답은 요청 때의 커서가 그대로일 때만 반영한다(그사이 목록 갱신이 커서를 바꿨다면 버린다). */
export function moreResponseIsCurrent(requestedCursor: string, currentCursor: string | null): boolean {
  return requestedCursor === currentCursor;
}

/** 목록 갱신 — 새로 받은 첫 페이지를 앞에 두고, 이미 더 읽어 둔 뒤쪽 항목은 유지한다. */
export function mergeThreadPages(
  prev: InquiryThread[],
  fresh: InquiryThread[],
  freshNextCursor: string | null,
  prevNextCursor: string | null
): { threads: InquiryThread[]; nextCursor: string | null } {
  const freshIds = new Set(fresh.map((t) => t.threadId));
  const lastFresh = fresh[fresh.length - 1];
  // 새 첫 페이지의 마지막 항목 뒤로 이미 읽어 둔 항목만 유지한다. 위치를 찾지 못하면 더 읽기를 다시 시작한다.
  const idx = lastFresh ? prev.findIndex((t) => t.threadId === lastFresh.threadId) : -1;
  const candidateTail = idx >= 0 ? prev.slice(idx + 1) : [];
  // 진행/종료 구역이 이동했는지 — 이미 알던 방의 closed 가 바뀌었거나, 뒤쪽에 있던 방이 새 첫 페이지로 올라왔다면
  // 정렬 위치가 달라졌으므로 낡은 뒤쪽 항목·커서를 다시 쓰지 않는다(더 보기를 새로 시작).
  const prevById = new Map(prev.map((t) => [t.threadId, t]));
  const shifted =
    fresh.some((t) => {
      const old = prevById.get(t.threadId);
      return old !== undefined && (old.closed === true) !== (t.closed === true);
    }) || candidateTail.some((t) => freshIds.has(t.threadId));
  // 전체 결과를 받았으면(freshNextCursor=null) 예전에 읽어 둔 뒤쪽 방을 되살리지 않는다(종료·만료·삭제 반영)
  const tail = freshNextCursor === null || shifted ? [] : candidateTail;
  return {
    threads: [...fresh, ...tail],
    nextCursor: tail.length > 0 ? prevNextCursor : freshNextCursor,
  };
}

/** 스크롤이 하단 근처인지 — 새 메시지 자동 스크롤 여부 판단 */
export function isNearBottom(el: { scrollHeight: number; scrollTop: number; clientHeight: number }, slack = 80): boolean {
  return el.scrollHeight - el.scrollTop - el.clientHeight <= slack;
}

/** 과거 메시지를 붙인 뒤 보던 위치가 유지되도록 하는 scrollTop */
export function scrollTopAfterPrepend(prevScrollTop: number, prevScrollHeight: number, nextScrollHeight: number): number {
  return prevScrollTop + (nextScrollHeight - prevScrollHeight);
}

/** 기준 메시지가 영역 위쪽에서 offset 만큼 떨어져 보이도록 하는 scrollTop — 위쪽 갱신·복원에도 화면이 튀지 않게 한다 */
export function scrollTopToKeepAnchor(scrollTop: number, nodeTop: number, rootTop: number, offset: number): number {
  return scrollTop + (nodeTop - rootTop) - offset;
}

/** 공개 요약 한 줄 — 스냅샷 형태가 예상과 다르면 null(화면은 상호만 표시) */
export function threadSummary(t: Pick<InquiryThread, "initiatorKind" | "summary">): NetworkItemSummary | null {
  const s = t.summary;
  if (!s || typeof s !== "object") return null;
  const agency = (s as { agency?: unknown }).agency;
  if (!agency || typeof agency !== "object") return null;
  try {
    return summarizeNetworkItem(t.initiatorKind, s as NetworkMatchItem);
  } catch {
    return null;
  }
}

/** 요약이 가리키는 대상 — 문의를 건 쪽에는 상대 기록, 받은 쪽에는 내 기록 */
export function threadTargetLabel(t: Pick<InquiryThread, "initiatorKind" | "role">): string {
  const noun = t.initiatorKind === "customer" ? "매물" : "고객";
  return t.role === "initiator" ? `상대 ${noun}` : `내 ${noun}`;
}

/** 전화 버튼 — 최신 조회가 성공했고 번호가 있을 때만 */
export function phoneToDial(thread: Pick<InquiryThread, "counterpartPhone"> | null, latestOk: boolean): string | null {
  if (!latestOk || !thread?.counterpartPhone) return null;
  return /^[0-9]{8,11}$/.test(thread.counterpartPhone) ? thread.counterpartPhone : null;
}

export function formatChatTime(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const sameDay =
    d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  return sameDay
    ? d.toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" })
    : d.toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" });
}

// ---------------------------------------------------------------------------
// 안내 문구·거래 종료·보관(8-10)
// ---------------------------------------------------------------------------

export const INQUIRY_GUIDE_TEXT = "간단한 거래 문의는 채팅으로, 자세한 협의는 전화로 진행해 주세요.";
export const INQUIRY_RETENTION_TEXT = "대화 내용은 원칙적으로 작성일로부터 30일 후 삭제됩니다.";
export const INQUIRY_PLACEHOLDER = "문의 내용을 입력하세요.";
export const INQUIRY_CLOSED_TEXT = "거래가 종료된 대화예요. 지난 대화는 볼 수 있지만 메시지는 보낼 수 없어요.";
export const INQUIRY_GONE_TEXT = "보관 기간이 지났거나 찾을 수 없는 대화예요. 채팅 목록으로 돌아갈게요.";

/**
 * 30일 보관 문구는 033 적용과 정리 운영 확인 뒤에만 노출한다 — 서버 설정(NEXT_PUBLIC_INQUIRY_RETENTION_NOTICE=true)이
 * 명시될 때만 켠다(기본 OFF).
 */
export function retentionNoticeEnabled(value: string | undefined | null = process.env.NEXT_PUBLIC_INQUIRY_RETENTION_NOTICE): boolean {
  return typeof value === "string" && value.trim() === "true";
}

/** 채팅 상단 안내 — 보관 문구는 스위치가 켜졌을 때만 붙인다 */
export function inquiryGuide(withRetention: boolean = retentionNoticeEnabled()): string {
  return withRetention ? `${INQUIRY_GUIDE_TEXT} ${INQUIRY_RETENTION_TEXT}` : INQUIRY_GUIDE_TEXT;
}

/** 서버와 같은 보관 기준 — 정확히 30일은 유지, 더 오래되면 만료 */
export const RETENTION_DAYS = 30;
export function isExpiredIso(iso: string, now: Date = new Date()): boolean {
  const t = Date.parse(iso);
  return !Number.isFinite(t) || t < now.getTime() - RETENTION_DAYS * 24 * 60 * 60 * 1000;
}

/** 열린 방의 메시지 캐시에서 만료분을 걸러낸다(서버 정리·응답 전에도 화면에 남기지 않는다). 변화가 없으면 같은 배열. */
export function dropExpiredMessages(messages: InquiryMessage[], now: Date = new Date()): InquiryMessage[] {
  return messages.some((m) => isExpiredIso(m.createdAt, now))
    ? messages.filter((m) => !isExpiredIso(m.createdAt, now))
    : messages;
}

/** 목록 캐시에서 만료된 방(마지막 대화 30일 경과)을 걸러낸다. 변화가 없으면 같은 배열. */
export function dropExpiredThreads(threads: InquiryThread[], now: Date = new Date()): InquiryThread[] {
  return threads.some((t) => isExpiredIso(t.lastMessageAt, now))
    ? threads.filter((t) => !isExpiredIso(t.lastMessageAt, now))
    : threads;
}

/** 진행 중 방 → 종료된 방, 각 구역 안은 최근 대화 순(서버 정렬과 같은 키). 페이지·갱신이 섞여도 구역이 유지된다. */
export function sortThreadsForList(threads: InquiryThread[]): InquiryThread[] {
  const key = (t: InquiryThread) => ({ createdAt: t.lastMessageAt, id: t.threadId });
  return [...threads].sort((a, b) => {
    const ca = a.closed === true ? 1 : 0;
    const cb = b.closed === true ? 1 : 0;
    if (ca !== cb) return ca - cb;
    return compareMessageKey(key(b), key(a));
  });
}

/** 진행 중 구역에서 종료 구역으로 넘어가는 첫 방 — 구분선 위치 */
export function firstClosedThreadId(threads: InquiryThread[]): string | null {
  const i = threads.findIndex((t) => t.closed === true);
  return i > 0 ? threads[i].threadId : null;
}

/** 전송 가능 상태 — 종료된 방은 읽기 전용(복구되면 다음 갱신에서 다시 가능) */
export function canSendIn(thread: Pick<InquiryThread, "closed"> | null): boolean {
  return !!thread && thread.closed !== true;
}
