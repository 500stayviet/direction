/**
 * 문의 채팅(8-4) 클라이언트 — API 호출과 순수 헬퍼.
 * 서버가 돌려준 공개 값만 다룬다(원본 ID·상대 계정 ID는 받지 않는다).
 */
import { isFilterActive, type MatchAmountFilter } from "@/lib/matchAmountFilter";
import { summarizeNetworkItem, type NetworkBaseKind, type NetworkItemSummary, type NetworkMatchItem } from "@/lib/networkMatchClient";

import { READ_BATCH_MAX, isCount, parseUnreadResponse, type UnreadSnapshot } from "@/lib/inquiryUnread";

export const INQUIRY_MESSAGE_MAX = 1000;
export const LIST_POLL_MS = 15_000;
export const THREAD_POLL_MS = 5_000;
/** 새 메시지 `after` 페이지를 끝까지 읽는 반복 상한(무한 루프 방지) */
export const AFTER_PAGE_LIMIT = 20;

export type InquiryMessage = { id: string; mine: boolean; body: string; createdAt: string };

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
    const { getAccessToken } = await import("./auth");
    const token = await getAccessToken();
    if (!token) return { ok: false, status: 401, message: "로그인이 필요합니다." };
    const res = await fetch(path, {
      method: init?.method ?? "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init?.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
      credentials: "same-origin",
      cache: "no-store",
    });
    const json = (await res.json().catch(() => null)) as
      | (Record<string, unknown> & { ok?: boolean; message?: string; retryAfterSeconds?: number })
      | null;
    if (!res.ok || !json?.ok) {
      return {
        ok: false,
        status: res.status,
        message: json?.message || GENERIC_ERROR,
        ...(typeof json?.retryAfterSeconds === "number" ? { retryAfterSeconds: json.retryAfterSeconds } : {}),
      };
    }
    return json as unknown as ApiResult<T>;
  } catch {
    return { ok: false, status: 0, message: GENERIC_ERROR };
  }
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
  return !!o && typeof o.id === "string" && o.id !== "" && typeof o.body === "string" && typeof o.createdAt === "string" && typeof o.mine === "boolean";
}
function isThread(t: unknown): t is InquiryThread {
  const o = t as InquiryThread | null;
  return (
    !!o &&
    typeof o.threadId === "string" &&
    o.threadId !== "" &&
    typeof o.counterpartName === "string" &&
    (o.unreadCount === undefined || isCount(o.unreadCount)) && // 있으면 0 이상 안전 정수
    (o.closed === undefined || typeof o.closed === "boolean")
  );
}

/** 성공 응답이어도 필수 값이 빠졌으면 성공으로 다루지 않는다. */
async function checked<T>(p: Promise<ApiResult<T>>, valid: (r: T) => boolean): Promise<ApiResult<T>> {
  const r = await p;
  if (!r.ok) return r;
  return valid(r) ? r : MALFORMED;
}

/** 전체 미읽음(합계·방별) — 응답을 엄격히 검증하고, 이상하면 성공으로 다루지 않는다 */
export async function loadUnread(): Promise<ApiResult<{ unread: UnreadSnapshot }>> {
  const r = await call<{ total: unknown; threads: unknown }>("/api/property-inquiries/unread");
  if (!r.ok) return r;
  const unread = parseUnreadResponse(r);
  return unread ? { ok: true, unread } : MALFORMED;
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

export const loadLatestMessages = (threadId: string) =>
  checked(call<MessagePage>(messagesPath(threadId)), (r) => validMessagePage(r, threadId, "latest"));
export const loadOlderMessages = (threadId: string, before: string) =>
  checked(call<MessagePage>(`${messagesPath(threadId)}?before=${encodeURIComponent(before)}`), (r) =>
    validMessagePage(r, threadId, "before")
  );
export const loadNewerMessages = (threadId: string, after: string) =>
  checked(call<MessagePage>(`${messagesPath(threadId)}?after=${encodeURIComponent(after)}`), (r) =>
    validMessagePage(r, threadId, "after")
  );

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

export function createInquiry(input: {
  baseKind: NetworkBaseKind;
  baseId: string;
  targetPublicId: string;
  filter?: MatchAmountFilter | null;
}) {
  const filter = inquiryFilterBody(input.filter);
  return checked(
    call<{ created: boolean; thread: InquiryThread }>("/api/property-inquiries", {
      method: "POST",
      body: {
        ...(input.baseKind === "customer" ? { customerId: input.baseId } : { propertyId: input.baseId }),
        targetPublicId: input.targetPublicId,
        ...(filter ? { filter } : {}),
      },
    }),
    (r) => isThread(r.thread) // 방 ID 가 없으면 이동하지 않는다
  );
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
export const INQUIRY_PLACEHOLDER = "거래 가능 여부, 금액 협의 등을 문의해 보세요.";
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
