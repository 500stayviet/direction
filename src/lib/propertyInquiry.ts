/**
 * 외부 매칭 문의(8-3) — 요청 검증과 대화방 접근 판정.
 * 서버 전용이다(service_role). 상대 계정은 항상 서버가 대상 기록의 등록 계정으로 정한다.
 */
import { parseChatEventKey } from "@/lib/chatAck";
import type { createAdminClient } from "@/lib/supabase/admin";
import type { MatchAmountFilter } from "@/lib/matchAmountFilter";
import { networkMatchSecret, publicIdFor, parseNetworkMatchFilter } from "@/lib/publicNetworkMatch";
import { loadPublicPhones } from "@/lib/publicContact";

type Admin = ReturnType<typeof createAdminClient>;

export const INQUIRY_MESSAGE_MAX = 1000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PUBLIC_ID_RE = /^nm_([cp])_[A-Za-z0-9_-]{32}$/;
const BASE_ID_MAX = 200;
/** 중복 전송 방지용 요청 식별자 — 같은 값으로 다시 보내면 기존 메시지를 돌려받는다 */
export const CLIENT_REQUEST_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const CURSOR_RE =
  /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2}))\|([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/** 보관 기간 — 메시지는 작성 후, 방은 마지막 대화(메시지 없으면 생성일) 후 이 기간이 지나면 삭제 대상 */
export const RETENTION_DAYS = 30;

/** 이 시각보다 이전이면 만료 — 033 의 property_inquiry_retention_cutoff() 와 같은 기준(정확히 30일은 유지) */
export function retentionCutoff(now: Date = new Date()): Date {
  return new Date(now.getTime() - RETENTION_DAYS * 24 * 60 * 60 * 1000);
}

export function retentionCutoffIso(now: Date = new Date()): string {
  return retentionCutoff(now).toISOString();
}

/** 참여 확인 후 최초 진입에서만 사용. 읽음이 중간에 비어 있어도 첫 미확인 수신 건을 찾는다. */
export async function firstUnreadMessage(admin: Admin, threadId: string, viewer: string, cutoff: string, hidden?: HideBoundary, notifications = false) {
  if (notifications) {
    const page = await notificationPage(admin, viewer, [threadId], 0);
    const first = parseChatEventKey(page.keys[0]);
    if (first && first.threadId !== threadId) throw new InquiryLoadError();
    return first ? { at: first.at, id: first.messageId } : null;
  }
  const query = admin.from("property_inquiry_messages")
    .select("id,created_at,seen:property_inquiry_message_reads()")
    .eq("thread_id", threadId).neq("sender_id", viewer).gte("created_at", cutoff)
    .eq("seen.user_id", viewer).is("seen", null);
  // 034 미읽음 집계와 같은 경계. 재등장한 방에서도 숨기기 이전 대화는 제외한다.
  if (hidden && hidden.boundary_at !== "-infinity") {
    query.or(keysetFilter("created_at", "id", { at: hidden.boundary_at, id: hidden.boundary_message_id }, "gt"));
  }
  const { data, error } = await query.order("created_at").order("id").limit(1).maybeSingle();
  if (error) throw new InquiryLoadError();
  return data ? { at: data.created_at as string, id: data.id as string } : null;
}

/**
 * 서로 독립인 조회를 같은 틱에 모두 시작해 결과를 순서대로 결합한다.
 * 하나라도 실패하면 그대로 거부 — 호출부의 기존 오류 응답으로 이어지며 빈 값 성공으로 대체하지 않는다.
 * 인증·참여 확인처럼 선행이 필요한 조회는 이 함수 밖에서 먼저 끝낸다.
 */
export function loadIndependent<T extends readonly (() => Promise<unknown>)[]>(
  ...loaders: T
): Promise<{ [K in keyof T]: Awaited<ReturnType<T[K]>> }> {
  return Promise.all(loaders.map((load) => load())) as Promise<{ [K in keyof T]: Awaited<ReturnType<T[K]>> }>;
}

/** 만료 여부 — 파싱할 수 없는 시각은 만료로 본다(보여주지 않는다) */
export function isExpiredAt(iso: unknown, now: Date = new Date()): boolean {
  if (typeof iso !== "string") return true;
  const t = Date.parse(iso);
  return !Number.isFinite(t) || t < retentionCutoff(now).getTime();
}

export class InquiryLoadError extends Error {
  constructor(message = "문의 정보를 불러오지 못했습니다.") {
    super(message);
    this.name = "InquiryLoadError";
  }
}

export function isThreadId(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}

/** 텍스트만 — 앞뒤 공백을 정리하고 1~1000자만 허용한다. */
export function parseMessageBody(
  raw: unknown
): { ok: true; body: string } | { ok: false; message: string } {
  if (typeof raw !== "string") return { ok: false, message: "메시지는 텍스트만 보낼 수 있어요." };
  const body = raw.trim();
  if (!body) return { ok: false, message: "메시지를 입력해 주세요." };
  if (body.length > INQUIRY_MESSAGE_MAX) {
    return { ok: false, message: `메시지는 ${INQUIRY_MESSAGE_MAX}자까지 보낼 수 있어요.` };
  }
  return { ok: true, body };
}

export type InquiryCreateInput = {
  baseKind: "customer" | "property";
  baseId: string;
  targetPublicId: string;
  message: string | null;
  /** 최초 메시지가 있을 때 필수 — 재시도에서 중복 전송을 막는다 */
  clientRequestId: string | null;
  filter: MatchAmountFilter | null;
};

/**
 * POST /api/property-inquiries 본문 검증.
 * customerId 또는 propertyId 하나와 대상 공개 ID(기준 종류와 반대쪽)가 필요하다.
 * 상대 계정 ID 같은 값은 받지 않는다(받아도 무시한다).
 */
export function parseInquiryCreateBody(
  raw: unknown
): { ok: true; input: InquiryCreateInput } | { ok: false; message: string } {
  if (!raw || typeof raw !== "object") return { ok: false, message: "요청 형식이 올바르지 않아요." };
  const o = raw as Record<string, unknown>;
  const customerId = typeof o.customerId === "string" ? o.customerId.trim() : "";
  const propertyId = typeof o.propertyId === "string" ? o.propertyId.trim() : "";
  if ((customerId ? 1 : 0) + (propertyId ? 1 : 0) !== 1) {
    return { ok: false, message: "customerId 또는 propertyId 하나가 필요해요." };
  }
  const baseKind = customerId ? "customer" : "property";
  const baseId = customerId || propertyId;
  if (baseId.length > BASE_ID_MAX) return { ok: false, message: "기준 기록 ID가 올바르지 않아요." };

  const targetPublicId = typeof o.targetPublicId === "string" ? o.targetPublicId.trim() : "";
  const m = PUBLIC_ID_RE.exec(targetPublicId);
  // 내 고객 기준이면 대상은 외부 매물(p), 내 매물 기준이면 외부 고객(c)
  if (!m || m[1] !== (baseKind === "customer" ? "p" : "c")) {
    return { ok: false, message: "문의 대상이 올바르지 않아요." };
  }

  let message: string | null = null;
  if (o.message !== undefined && o.message !== null) {
    const parsed = parseMessageBody(o.message);
    if (!parsed.ok) return { ok: false, message: parsed.message };
    message = parsed.body;
  }

  let clientRequestId: string | null = null;
  if (o.clientRequestId !== undefined && o.clientRequestId !== null) {
    if (typeof o.clientRequestId !== "string" || !CLIENT_REQUEST_ID_RE.test(o.clientRequestId)) {
      return { ok: false, message: "요청 식별자가 올바르지 않아요." };
    }
    clientRequestId = o.clientRequestId;
  }
  if (message && !clientRequestId) {
    return { ok: false, message: "메시지를 보내려면 요청 식별자가 필요해요." };
  }

  let filter: MatchAmountFilter | null = null;
  if (o.filter !== undefined && o.filter !== null) {
    if (typeof o.filter !== "object") return { ok: false, message: "금액 범위가 올바르지 않아요." };
    const f = o.filter as Record<string, unknown>;
    const q = new URLSearchParams();
    for (const key of ["depositMin", "depositMax", "rentMin", "rentMax"]) {
      const v = f[key];
      if (v === undefined || v === null || v === "") continue;
      if (typeof v !== "string" && typeof v !== "number") {
        return { ok: false, message: "금액 범위가 올바르지 않아요." };
      }
      q.set(key, String(v));
    }
    const parsed = parseNetworkMatchFilter(q);
    if (!parsed.ok) return { ok: false, message: parsed.message };
    filter = parsed.filter;
  }

  return { ok: true, input: { baseKind, baseId, targetPublicId, message, clientRequestId, filter } };
}

/** POST …/messages 본문 — 텍스트와 요청 식별자 */
export function parseSendBody(
  raw: unknown
): { ok: true; body: string; clientRequestId: string } | { ok: false; message: string } {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const parsed = parseMessageBody(o.body);
  if (!parsed.ok) return parsed;
  const id = o.clientRequestId;
  if (typeof id !== "string" || !CLIENT_REQUEST_ID_RE.test(id)) {
    return { ok: false, message: "요청 식별자가 올바르지 않아요." };
  }
  return { ok: true, body: parsed.body, clientRequestId: id };
}

// ---------------------------------------------------------------------------
// 커서 — 시각 문자열(마이크로초 포함)을 Date 로 바꾸지 않고 그대로 주고받는다.
// 정렬은 (시각, ID) 순이라 같은 시각의 항목도 누락·중복 없이 이어진다.
// ---------------------------------------------------------------------------

export type Cursor = { at: string; id: string };

export function formatCursor(at: string, id: string): string {
  return `${at}|${id}`;
}

export function parseCursor(raw: unknown): Cursor | null {
  if (typeof raw !== "string") return null;
  const m = CURSOR_RE.exec(raw);
  return m ? { at: m[1], id: m[2] } : null;
}

/** (atCol, idCol) 키셋 조건 — lt: 커서보다 이전, gt: 커서보다 이후. 형식이 검증된 값만 넣는다. */
export function keysetFilter(
  atCol: string,
  idCol: string,
  cursor: Cursor,
  dir: "lt" | "gt"
): string {
  return `${atCol}.${dir}.${cursor.at},and(${atCol}.eq.${cursor.at},${idCol}.${dir}.${cursor.id})`;
}

export function parseLimit(raw: string | null, def: number, max: number): number {
  const n = raw === null || raw === "" ? def : Number(raw);
  if (!Number.isInteger(n) || n < 1) return def;
  return Math.min(n, max);
}

/** DB RPC 오류(SQLSTATE PI00x)를 HTTP 응답으로 — 알 수 없는 오류는 500 */
export function mapInquiryRpcError(
  err: { code?: string; message?: string; hint?: string | null } | null | undefined
): { status: number; message: string; retryAfterSeconds?: number } {
  switch (err?.code) {
    case "PI001":
      return { status: 409, message: "더 이상 문의할 수 없는 건입니다." };
    case "PI002": {
      const hint = Number(err?.hint);
      const retry = Number.isFinite(hint) && hint >= 1 ? Math.ceil(hint) : 30;
      return {
        status: 429,
        message: `메시지를 너무 자주 보냈어요. ${retry}초 뒤에 다시 시도해 주세요.`,
        retryAfterSeconds: retry,
      };
    }
    case "PI003":
      return { status: 400, message: "요청 내용이 올바르지 않아요." };
    case "PI004":
      return { status: 404, message: "대화를 찾을 수 없습니다." };
    case "PI005":
      return { status: 409, message: "거래가 종료된 대화에서는 메시지를 보낼 수 없어요." };
    default:
      return { status: 500, message: "요청을 처리하지 못했습니다." };
  }
}

/**
 * 최초 메시지를 요청했다면 RPC 가 같은 본문의 메시지를 돌려줘야 성공으로 본다.
 * 요청하지 않았다면 항상 true.
 */
export function firstMessageConfirmed(
  requested: string | null,
  sent: { id?: unknown; body?: unknown } | null | undefined
): boolean {
  if (requested === null) return true;
  return !!sent && typeof sent.id === "string" && sent.id !== "" && sent.body === requested;
}

type HideBoundary = { boundary_at: string; boundary_message_id: string };
export type ThreadRow = {
  hides?: HideBoundary[];
  id: string;
  customer_owner_id: string;
  property_owner_id: string;
  initiator_kind: "customer" | "property";
  initiator_id: string;
  target_summary: unknown;
  last_message_id: string | null;
  last_message_sender_id: string | null;
  last_message_body: string | null;
  last_message_at: string;
  created_at: string;
};

export const THREAD_COLS =
  "id, customer_owner_id, property_owner_id, initiator_kind, initiator_id, target_summary, last_message_id, last_message_sender_id, last_message_body, last_message_at, created_at";

/** 참여자(고객 소유자·매물 소유자)만 대화방을 열 수 있다. 아니면 null — 존재 여부도 알리지 않는다. */
export async function loadParticipantThread(
  admin: Admin,
  threadId: string,
  userId: string,
  now: Date = new Date(),
  includeBoundary = false
): Promise<ThreadRow | null> {
  if (!isThreadId(threadId)) return null;
  const query = admin
    .from("property_inquiry_threads")
    .select(includeBoundary ? `${THREAD_COLS},hides:property_inquiry_thread_hides(boundary_at,boundary_message_id)` : THREAD_COLS)
    .eq("id", threadId);
  if (includeBoundary) query.eq("hides.user_id", userId);
  const { data, error } = await query.maybeSingle();
  if (error) throw new InquiryLoadError();
  if (!data) return null;
  const row = data as unknown as ThreadRow;
  if (!isParticipant(row, userId)) return null;
  // 예전 빈 방도 요청받는 쪽에는 첫 메시지 전까지 노출하지 않는다.
  if (!row.last_message_id && row.initiator_id !== userId) return null;
  // 보관 기간이 지난 방은 정리 전이어도 없는 방과 같다(조회·전송·읽음 모두 404)
  return isExpiredAt(row.last_message_at, now) ? null : row;
}

export function isParticipant(
  row: Pick<ThreadRow, "customer_owner_id" | "property_owner_id">,
  userId: string
): boolean {
  return row.customer_owner_id === userId || row.property_owner_id === userId;
}

export function counterpartId(
  row: Pick<ThreadRow, "customer_owner_id" | "property_owner_id">,
  userId: string
): string {
  return row.customer_owner_id === userId ? row.property_owner_id : row.customer_owner_id;
}

/** 상대 업체 상호 — 없으면 "등록 업체". 조회 실패는 예외(빈 성공으로 숨기지 않는다). */
export async function loadShopNames(admin: Admin, userIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const ids = [...new Set(userIds)];
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await admin
      .from("profiles")
      .select("id, shop_name")
      .in("id", ids.slice(i, i + 100));
    if (error || !data) throw new InquiryLoadError();
    for (const p of data as { id: string; shop_name?: unknown }[]) {
      const name = typeof p.shop_name === "string" ? p.shop_name.trim() : "";
      out.set(p.id, name || "등록 업체");
    }
  }
  return out;
}

/**
 * 대화방 공개 요약 스냅샷에는 번호를 두지 않는다 — 번호는 응답 시점의 최신 공개 동의로만 붙인다.
 * 생성 시 저장할 요약과 읽을 때의 요약 모두 이 함수를 거친다(예전 스냅샷에 남은 번호도 제거).
 */
export function summaryWithoutPhone<T>(summary: T): T {
  if (!summary || typeof summary !== "object") return summary;
  const o = summary as Record<string, unknown>;
  const agency = o.agency;
  if (!agency || typeof agency !== "object") return summary;
  return { ...o, agency: { ...(agency as Record<string, unknown>), phone: null } } as T;
}

export type Counterpart = { name: string; phone: string | null };

/**
 * 상대 업체 표시 정보 — 상호와, 상대가 지금 공개에 동의한 업무 번호(최신 동의 기준).
 * 동의가 없거나 번호가 바뀌어 다시 동의하지 않았으면 phone 은 null. 조회 실패는 예외.
 */
export async function loadCounterparts(
  admin: Admin,
  userIds: string[]
): Promise<Map<string, Counterpart>> {
  const [names, phones] = await Promise.all([
    loadShopNames(admin, userIds),
    loadPublicPhones(admin, userIds).catch(() => {
      throw new InquiryLoadError();
    }),
  ]);
  const out = new Map<string, Counterpart>();
  for (const id of new Set(userIds)) {
    out.set(id, { name: names.get(id) ?? "등록 업체", phone: phones.get(id) ?? null });
  }
  return out;
}

export function toMessageView(
  m: { id: string; sender_id: string; body: string; created_at: string; client_request_id?: string | null },
  userId: string
) {
  const mine = m.sender_id === userId;
  const base = { id: m.id, mine, body: m.body, createdAt: m.created_at };
  // 내 발신 메시지에만 내 요청 식별자를 돌려준다(임시 말풍선 병합용). 상대 메시지에는 어떤 식별자도 싣지 않는다.
  return mine && typeof m.client_request_id === "string" && m.client_request_id !== ""
    ? { ...base, clientRequestId: m.client_request_id }
    : base;
}

/** 목록·메시지 응답용 — 기준·대상 원본 ID와 계정 ID를 빼고 공개 값만 담는다. closed: 거래 종료(열람만) */
export function toThreadView(row: ThreadRow, userId: string, closed = false) {
  return {
    closed,
    threadId: row.id,
    role: row.initiator_id === userId ? ("initiator" as const) : ("recipient" as const),
    initiatorKind: row.initiator_kind,
    // 생성 시점 스냅샷은 철회·권한 변경 뒤에도 남아 있으므로 전송하지 않는다(화면은 matchCards 만 사용)
    summary: null,
    createdAt: row.created_at,
    lastMessageAt: row.last_message_at,
    lastMessage: row.last_message_id
      ? {
          id: row.last_message_id,
          mine: row.last_message_sender_id === userId,
          body: row.last_message_body ?? "",
          createdAt: row.last_message_at,
        }
      : null,
  };
}

// ---------------------------------------------------------------------------
// 읽음 상태·미읽음 집계(8-9) — 저장은 DB RPC(032), 여기서는 입력 검증과 응답 정리만 한다.
// ---------------------------------------------------------------------------

export const READ_IDS_MAX = 100;

/** POST …/read 본문 — 실제로 확인한 메시지 ID 목록(중복 제거, 1~100개, UUID 만) */
export function parseReadBody(
  raw: unknown
): { ok: true; messageIds: string[] } | { ok: false; message: string } {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const ids = o.messageIds;
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > READ_IDS_MAX * 5) {
    return { ok: false, message: "읽은 메시지 목록이 올바르지 않아요." };
  }
  if (!ids.every((id) => typeof id === "string" && UUID_RE.test(id))) {
    return { ok: false, message: "읽은 메시지 목록이 올바르지 않아요." };
  }
  const unique = [...new Set((ids as string[]).map((id) => id.toLowerCase()))];
  if (unique.length > READ_IDS_MAX) {
    return { ok: false, message: `한 번에 ${READ_IDS_MAX}개까지 읽음 처리할 수 있어요.` };
  }
  return { ok: true, messageIds: unique };
}

/** 방의 마지막 유효 수신 미읽음 메시지 위치 — at 은 UTC 고정 폭 마이크로초 문자열(048), id 는 메시지 UUID */
export type UnreadPosition = { at: string; messageId: string };
export type UnreadRow = { threadId: string; unreadCount: number; lastUnread?: UnreadPosition; notificationKeys?: string[] };
export type UnreadResult = { total: number; threads: UnreadRow[] };

/** 0 이상의 안전한 정수인가(문자열·null·NaN·음수·소수·범위 초과는 모두 거부) */
export function isCount(v: unknown): v is number {
  return typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
}

/**
 * 집계 RPC 결과({total, threads})를 엄격히 검증한다 — 하나라도 이상하면 예외(성공·0 으로 숨기지 않는다).
 * - total·건수는 0 이상 안전 정수, 방 건수는 1 이상(미읽음 있는 방만 오는 계약)
 * - 방 ID 는 UUID, 중복 없음(대소문자 무시), 합계는 방별 합과 같고 합도 안전 정수
 */
export function normalizeUnreadResult(data: unknown): UnreadResult {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new InquiryLoadError();
  const o = data as { total?: unknown; threads?: unknown };
  if (!isCount(o.total) || !Array.isArray(o.threads)) throw new InquiryLoadError();
  const seen = new Set<string>();
  const threads: UnreadRow[] = [];
  let sum = 0;
  for (const r of o.threads as {
    thread_id?: unknown;
    unread_count?: unknown;
    last_unread_at?: unknown;
    last_unread_message_id?: unknown;
  }[]) {
    if (!r || typeof r !== "object" || !isThreadId(r.thread_id) || !isCount(r.unread_count) || r.unread_count < 1) {
      throw new InquiryLoadError();
    }
    const key = r.thread_id.toLowerCase();
    if (seen.has(key)) throw new InquiryLoadError();
    seen.add(key);
    sum += r.unread_count;
    if (!Number.isSafeInteger(sum)) throw new InquiryLoadError();
    // 위치(048)는 선택 필드 — 없거나 형식이 다르면 위치만 생략한다(집계·배지는 그대로, 위치로 배너를 선점하지 않음)
    const lastUnread = parseUnreadPosition(r.last_unread_at, r.last_unread_message_id);
    threads.push({ threadId: key, unreadCount: r.unread_count, ...(lastUnread ? { lastUnread } : {}) });
  }
  if (sum !== o.total) throw new InquiryLoadError();
  return { total: o.total, threads };
}

const POSITION_AT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;

/** 위치 필드 검증 — 시각은 마이크로초 문자열 그대로 보존한다(Date 로 바꾸면 밀리초 이하가 사라진다) */
export function parseUnreadPosition(at: unknown, messageId: unknown): UnreadPosition | null {
  if (typeof at !== "string" || !POSITION_AT_RE.test(at)) return null;
  if (typeof messageId !== "string" || !UUID_RE.test(messageId)) return null;
  return { at, messageId: messageId.toLowerCase() };
}

/**
 * 계정의 미읽음 — threadIds 를 주면 그 방(내가 참여한 것만)으로 한정, 없으면 전체.
 * D4는 동일 버전의 페이지들을 검증하고 048은 기존 단일 집계 응답을 유지한다.
 */
async function notificationPage(admin: Admin, userId: string, threadIds: string[] | undefined, offset: number) {
  const { data, error } = await admin.rpc("inquiry_notification_page", {
    p_user: userId, p_thread_ids: threadIds ?? null, p_offset: offset,
  });
  const page = data as { total: number; version: string; keys: string[] };
  if (error || !page || !isCount(page.total) || typeof page.version !== "string" || !page.version ||
      !Array.isArray(page.keys) || page.keys.length !== Math.min(250, page.total - offset) ||
      page.keys.some(key => !parseChatEventKey(key))) throw new InquiryLoadError();
  return page;
}

/** 페이지 사이에 열람·수신·숨김이 끼어들면 부분 결과 전체를 버리고 다음 갱신에서 재시도한다. */
async function notificationCounts(admin: Admin, userId: string, threadIds?: string[]): Promise<UnreadResult> {
  const first = await notificationPage(admin, userId, threadIds, 0);
  const byThread = new Map<string, UnreadRow>();
  const asked = threadIds && new Set(threadIds.map(id => id.toLowerCase()));
  const ids = new Set<string>();
  let previous = "";
  let page = first;
  for (;;) {
    if (page.version !== first.version || page.total !== first.total) throw new InquiryLoadError();
    for (const key of page.keys) {
      const pos = parseChatEventKey(key)!;
      if (key <= previous || ids.has(pos.messageId) || (asked && !asked.has(pos.threadId))) throw new InquiryLoadError();
      previous = key;
      ids.add(pos.messageId);
      const row: UnreadRow = byThread.get(pos.threadId) ?? { threadId: pos.threadId, unreadCount: 0, notificationKeys: [] as string[] };
      row.notificationKeys!.push(key);
      row.unreadCount++;
      row.lastUnread = { at: pos.at, messageId: pos.messageId };
      byThread.set(row.threadId, row);
    }
    if (ids.size === first.total) return { total: first.total, threads: [...byThread.values()] };
    page = await notificationPage(admin, userId, threadIds, ids.size);
  }
}

export async function loadUnreadCounts(
  admin: Admin,
  userId: string,
  threadIds?: string[],
  notifications = false
): Promise<UnreadResult> {
  if (threadIds && threadIds.length === 0) return { total: 0, threads: [] };
  if (notifications) return notificationCounts(admin, userId, threadIds);
  const { data, error } = await admin.rpc("property_inquiry_unread_counts", {
    p_user: userId,
    p_thread_ids: threadIds ?? null,
  });
  if (error) throw new InquiryLoadError();
  const result = normalizeUnreadResult(data);
  if (threadIds) {
    const asked = new Set(threadIds.map((id) => id.toLowerCase()));
    if (result.threads.some((t) => !asked.has(t.threadId))) throw new InquiryLoadError();
  }
  return result;
}

/**
 * 앱 안 채팅 알림 제목용 — 미읽음 방별 상대 업체명. 내가 참여한 방만 서버에서 다시 확인하고,
 * 상호는 일괄 조회(방별 N+1 없음)한다. 기본 상호·결측은 생략하고, 보강 조회 실패는 이름만 생략한다(집계는 그대로).
 * 반환 값에는 상대 계정 ID·전화·본문·주소가 없다(방 ID → 상호).
 */
export async function loadUnreadCounterpartNames(
  admin: Admin,
  userId: string,
  threadIds: string[]
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (threadIds.length === 0) return out;
  try {
    const owners = new Map<string, string>(); // threadId -> 상대 계정 ID
    for (let i = 0; i < threadIds.length; i += 100) {
      const { data, error } = await admin
        .from("property_inquiry_threads")
        .select("id, customer_owner_id, property_owner_id")
        .in("id", threadIds.slice(i, i + 100))
        .or(`customer_owner_id.eq.${userId},property_owner_id.eq.${userId}`);
      if (error || !data) return new Map();
      for (const t of data as Pick<ThreadRow, "id" | "customer_owner_id" | "property_owner_id">[]) {
        if (!isParticipant(t, userId)) continue;
        owners.set(t.id, counterpartId(t, userId));
      }
    }
    const names = await loadShopNames(admin, [...new Set(owners.values())]);
    for (const [threadId, owner] of owners) {
      const name = names.get(owner);
      if (name && name !== "등록 업체" && name !== "현장동선") out.set(threadId.toLowerCase(), name);
    }
  } catch {
    return new Map();
  }
  return out;
}

type MatchLinkRow = { customer_owner_id: string; property_owner_id: string; customer_id: string; property_id: string };
type UnreadMatchLink = { baseKind: "customer" | "property"; baseId: string; targetPublicId: string };

/** DB 행에서 자신의 ID만 사용하고 상대 원본 ID는 서버에서 공개 ID로 바꾼다. */
export function unreadMatchLinkOf(row: MatchLinkRow, userId: string, secret: string): UnreadMatchLink | null {
  if (row.customer_owner_id === userId && row.property_owner_id !== userId) {
    return { baseKind: "customer", baseId: row.customer_id, targetPublicId: publicIdFor("property", row.property_id, secret) };
  }
  if (row.property_owner_id === userId && row.customer_owner_id !== userId) {
    return { baseKind: "property", baseId: row.property_id, targetPublicId: publicIdFor("customer", row.customer_id, secret) };
  }
  return null;
}

/** 참여자 자신의 기준 ID와 상대의 불투명 공개 ID만 반환한다. */
export async function loadUnreadMatchLinks(admin: Admin, userId: string, threadIds: string[]) {
  const links = new Map<string, UnreadMatchLink>();
  if (!threadIds.length) return links;
  try {
    const secret = networkMatchSecret();
    for (let i = 0; i < threadIds.length; i += 100) {
      const { data, error } = await admin.from("property_inquiry_thread_links")
        .select("thread_id, customer_owner_id, property_owner_id, customer_id, property_id")
        .in("thread_id", threadIds.slice(i, i + 100))
        .or(`customer_owner_id.eq.${userId},property_owner_id.eq.${userId}`);
      if (error || !data) return new Map();
      for (const row of data) {
        const link = unreadMatchLinkOf(row, userId, secret);
        if (link) links.set(row.thread_id.toLowerCase(), link);
      }
    }
  } catch { return new Map(); }
  return links;
}

/** 읽음 저장 RPC 결과 검증 — marked 는 요청 수 이하, 둘 다 0 이상 안전 정수 */
export function normalizeReadResult(
  data: unknown,
  requested: number
): { marked: number; unreadCount: number } {
  const o = (data && typeof data === "object" && !Array.isArray(data) ? data : null) as
    | { marked?: unknown; unread_count?: unknown; skipped?: unknown }
    | null;
  if (!o || !isCount(o.marked) || !isCount(o.unread_count) || o.marked > requested) {
    throw new InquiryLoadError();
  }
  // 033 이후: 만료·정리로 사라진 ID 를 건너뛴 수(있으면 요청 수 이하)
  if (o.skipped !== undefined && (!isCount(o.skipped) || o.skipped > requested || o.marked + o.skipped > requested)) {
    throw new InquiryLoadError();
  }
  return { marked: o.marked, unreadCount: o.unread_count };
}

// ---------------------------------------------------------------------------
// 상대방 읽음 표시(8-13) — 032 의 property_inquiry_message_reads 를 읽기만 한다(새 SQL·테이블 권한 변경 없음).
// ---------------------------------------------------------------------------

/** POST …/read-status 본문 — 확인할 내 발신 메시지 ID(중복 제거, 1~100개, UUID 만) */
export function parseReadStatusBody(
  raw: unknown
): { ok: true; messageIds: string[] } | { ok: false; message: string } {
  const o = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const ids = o.messageIds;
  const bad = { ok: false as const, message: "확인할 메시지 목록이 올바르지 않아요." };
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > READ_IDS_MAX * 5) return bad;
  if (!ids.every((id) => typeof id === "string" && UUID_RE.test(id))) return bad;
  const unique = [...new Set((ids as string[]).map((id) => id.toLowerCase()))];
  if (unique.length > READ_IDS_MAX) {
    return { ok: false, message: `한 번에 ${READ_IDS_MAX}개까지 확인할 수 있어요.` };
  }
  return { ok: true, messageIds: unique };
}

export type ReadStatus = { messageId: string; read: boolean };

/**
 * 내 발신 메시지에 대한 상대의 실제 읽음 여부.
 * - 대상: 이 방 소속·내가 보낸·보관 기간 안의 메시지만(그 외 ID 는 응답에서 빠진다 — 존재 여부를 알리지 않음).
 * - read: 상대 참여자의 읽음 기록(메시지 단위)이 있을 때만 true. 상대의 숨기기 경계는 읽음으로 취급하지 않는다(숨김 테이블은 보지 않는다).
 * - 조회 실패는 예외 — 빈 결과·미확인으로 대체하지 않는다. 상대 계정 ID·읽음 시각·본문은 반환하지 않는다.
 */
export async function loadReadStatuses(
  admin: Admin,
  thread: Pick<ThreadRow, "id" | "customer_owner_id" | "property_owner_id">,
  userId: string,
  messageIds: string[],
  now: Date = new Date()
): Promise<ReadStatus[]> {
  if (!isParticipant(thread, userId) || messageIds.length === 0) return [];
  const ids = [...new Set(messageIds.map((id) => id.toLowerCase()))].slice(0, READ_IDS_MAX);

  const msgs = await admin
    .from("property_inquiry_messages")
    .select("id, sender_id")
    .eq("thread_id", thread.id)
    .eq("sender_id", userId)
    .gte("created_at", retentionCutoffIso(now))
    .in("id", ids);
  if (msgs.error || !Array.isArray(msgs.data)) throw new InquiryLoadError();
  const mine = (msgs.data as { id?: unknown; sender_id?: unknown }[])
    .filter((m) => typeof m.id === "string" && m.sender_id === userId)
    .map((m) => (m.id as string).toLowerCase());
  if (mine.length === 0) return [];

  const reads = await admin
    .from("property_inquiry_message_reads")
    .select("message_id")
    .eq("thread_id", thread.id)
    .eq("user_id", counterpartId(thread, userId))
    .in("message_id", mine);
  if (reads.error || !Array.isArray(reads.data)) throw new InquiryLoadError();
  const read = new Set(
    (reads.data as { message_id?: unknown }[])
      .map((r) => (typeof r.message_id === "string" ? r.message_id.toLowerCase() : ""))
      .filter(Boolean)
  );
  return ids.filter((id) => mine.includes(id)).map((id) => ({ messageId: id, read: read.has(id) }));
}

// ---------------------------------------------------------------------------
// 내 목록에서 숨기기(8-12) — 저장·경계 판정은 DB RPC(034), 여기서는 입력 검증과 응답 정리만 한다.
// ---------------------------------------------------------------------------

/**
 * POST …/hide 본문 — lastMessageId 필드는 필수다(목록 스냅샷의 마지막 메시지 ID, 빈 방이면 명시적 null).
 * 누락을 null 로 보지 않는다: DB 가 처리 시점의 최신 메시지로 대체해 아직 보지 못한 새 수신을 숨기는 일을 막는다.
 * clientRequestId 는 재전송 식별자(같은 값 재전송은 상태를 바꾸지 않는다).
 */
export function parseHideBody(
  raw: unknown
): { ok: true; lastMessageId: string | null; clientRequestId: string } | { ok: false; message: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, message: "요청 형식이 올바르지 않아요." };
  const o = raw as Record<string, unknown>;
  if (!("lastMessageId" in o) || o.lastMessageId === undefined) {
    return { ok: false, message: "마지막 메시지 ID(없으면 null)가 필요해요." };
  }
  const id = o.lastMessageId;
  if (id !== null && (typeof id !== "string" || !UUID_RE.test(id))) {
    return { ok: false, message: "마지막 메시지 ID가 올바르지 않아요." };
  }
  const rid = o.clientRequestId;
  if (typeof rid !== "string" || !CLIENT_REQUEST_ID_RE.test(rid)) {
    return { ok: false, message: "요청 식별자가 올바르지 않아요." };
  }
  return { ok: true, lastMessageId: id === null ? null : id.toLowerCase(), clientRequestId: rid };
}

/** hide RPC 결과 검증 — hidden 은 boolean, unread_count 는 0 이상 안전 정수 */
export function normalizeHideResult(data: unknown): { hidden: boolean; unreadCount: number; replayed: boolean } {
  const o = (data && typeof data === "object" && !Array.isArray(data) ? data : null) as
    | { hidden?: unknown; unread_count?: unknown; replayed?: unknown }
    | null;
  if (!o || typeof o.hidden !== "boolean" || !isCount(o.unread_count) || typeof o.replayed !== "boolean") {
    throw new InquiryLoadError();
  }
  return { hidden: o.hidden, unreadCount: o.unread_count, replayed: o.replayed };
}

// ---------------------------------------------------------------------------
// 거래 종료·목록 정렬(8-10) — 종료 여부는 저장하지 않고 항상 원본 고객·매물의 현재 상태로 DB 가 판정한다.
// ---------------------------------------------------------------------------

/** 한 방의 종료 여부 — 실패는 예외(열려 있는 것으로 가정하지 않는다) */
export async function loadThreadClosed(admin: Admin, threadId: string): Promise<boolean> {
  const { data, error } = await admin.rpc("property_inquiry_thread_closed", { p_thread_id: threadId });
  if (error || typeof data !== "boolean") throw new InquiryLoadError();
  return data;
}

/** 목록 커서 — 진행 중(a)·종료(c) 구역 + (시각, ID). 구역 경계를 넘어도 이어진다. */
export type ListCursor = { closed: boolean; at: string; id: string };

export function formatListCursor(closed: boolean, at: string, id: string): string {
  return `${closed ? "c" : "a"}|${at}|${id}`;
}

/** 새 형식(a|… / c|…)과 예전 형식(시각|ID, 진행 중 구역으로 간주)을 받는다 */
export function parseListCursor(raw: unknown): ListCursor | null {
  if (typeof raw !== "string") return null;
  const m = /^([ac])\|(.+)$/.exec(raw);
  const body = m ? m[2] : raw;
  const c = parseCursor(body);
  return c ? { closed: m ? m[1] === "c" : false, at: c.at, id: c.id } : null;
}

export type ListedThread = ThreadRow & { closed: boolean };

/** list_property_inquiries 결과 검증 — 형식이 이상하면 예외(빈 목록 성공으로 숨기지 않는다) */
export function normalizeListResult(data: unknown): { threads: ListedThread[]; hasMore: boolean } {
  const o = data as { threads?: unknown; has_more?: unknown } | null;
  if (!o || typeof o !== "object" || !Array.isArray(o.threads) || typeof o.has_more !== "boolean") {
    throw new InquiryLoadError();
  }
  const seen = new Set<string>();
  const threads: ListedThread[] = [];
  for (const r of o.threads as Record<string, unknown>[]) {
    if (
      !r ||
      !isThreadId(r.id) ||
      seen.has(String(r.id).toLowerCase()) ||
      typeof r.customer_owner_id !== "string" ||
      typeof r.property_owner_id !== "string" ||
      (r.initiator_kind !== "customer" && r.initiator_kind !== "property") ||
      typeof r.initiator_id !== "string" ||
      typeof r.last_message_at !== "string" ||
      typeof r.created_at !== "string" ||
      typeof r.closed !== "boolean"
    ) {
      throw new InquiryLoadError();
    }
    seen.add(String(r.id).toLowerCase());
    threads.push(r as unknown as ListedThread);
  }
  return { threads, hasMore: o.has_more };
}

/** 한 페이지 목록 — 진행 중 방 먼저, 종료 방 뒤. 만료된 방은 DB 가 제외한다. */
export async function listThreadsPage(
  admin: Admin,
  userId: string,
  limit: number,
  cursor: ListCursor | null
): Promise<{ threads: ListedThread[]; hasMore: boolean }> {
  // 과거 빈 방을 걸러도 실제 방 페이지의 커서가 건너뛰지 않도록 필요한 만큼 더 읽는다.
  const threads: ListedThread[] = [];
  let next = cursor;
  for (let page = 0; page < 100; page++) {
    const { data, error } = await admin.rpc("list_property_inquiries", {
      p_user: userId,
      p_limit: limit - threads.length,
      p_after_closed: next ? next.closed : null,
      p_after_at: next ? next.at : null,
      p_after_id: next ? next.id : null,
    });
    if (error) throw new InquiryLoadError();
    const result = normalizeListResult(data);
    threads.push(...result.threads.filter((t) => Boolean(t.last_message_id)));
    if (!result.hasMore) return { threads, hasMore: false };
    if (threads.length >= limit) return { threads, hasMore: true };
    const last = result.threads.at(-1);
    if (!last || last.id === next?.id) throw new InquiryLoadError();
    next = { closed: last.closed, at: last.last_message_at, id: last.id };
  }
  throw new InquiryLoadError();
}

/** 자동 정리는 서버 설정이 명시적으로 "true" 일 때만 켠다(기본 OFF) */
export function isInquiryCleanupEnabled(value: string | undefined | null): boolean {
  return typeof value === "string" && value.trim() === "true";
}

/** 정리 RPC 결과 검증 — 삭제 건수만 담는다 */
export function normalizeCleanupResult(data: unknown): {
  skipped: boolean;
  threadsDeleted: number;
  messagesDeleted: number;
  batch: number;
} {
  const o = data as { skipped?: unknown; threads_deleted?: unknown; messages_deleted?: unknown; batch?: unknown } | null;
  if (
    !o ||
    typeof o.skipped !== "boolean" ||
    !isCount(o.threads_deleted) ||
    !isCount(o.messages_deleted) ||
    !isCount(o.batch) ||
    o.batch < 1
  ) {
    throw new InquiryLoadError();
  }
  return { skipped: o.skipped, threadsDeleted: o.threads_deleted, messagesDeleted: o.messages_deleted, batch: o.batch };
}

/** 제한 배치를 반복 실행 — 배치가 가득 찬 동안 계속하되 라운드 상한을 둔다. 건수만 합산한다. */
export async function runInquiryCleanup(
  admin: Admin,
  opts: { batch?: number; maxRounds?: number } = {}
): Promise<{ threadsDeleted: number; messagesDeleted: number; rounds: number; skipped: boolean; more: boolean }> {
  const batch = opts.batch ?? 1000;
  const maxRounds = opts.maxRounds ?? 20;
  let threadsDeleted = 0;
  let messagesDeleted = 0;
  let rounds = 0;
  let more = false;
  while (rounds < maxRounds) {
    const { data, error } = await admin.rpc("cleanup_property_inquiries", { p_batch: batch });
    if (error) throw new InquiryLoadError();
    const r = normalizeCleanupResult(data);
    rounds += 1;
    if (r.skipped) return { threadsDeleted, messagesDeleted, rounds, skipped: true, more: false };
    threadsDeleted += r.threadsDeleted;
    messagesDeleted += r.messagesDeleted;
    more = r.threadsDeleted >= r.batch || r.messagesDeleted >= r.batch;
    if (!more) break;
  }
  return { threadsDeleted, messagesDeleted, rounds, skipped: false, more };
}
