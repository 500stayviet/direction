/**
 * 외부 매칭 문의(8-3) — 요청 검증과 대화방 접근 판정.
 * 서버 전용이다(service_role). 상대 계정은 항상 서버가 대상 기록의 등록 계정으로 정한다.
 */
import type { createAdminClient } from "@/lib/supabase/admin";
import type { MatchAmountFilter } from "@/lib/matchAmountFilter";
import { parseNetworkMatchFilter } from "@/lib/publicNetworkMatch";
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

export type ThreadRow = {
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
  userId: string
): Promise<ThreadRow | null> {
  if (!isThreadId(threadId)) return null;
  const { data, error } = await admin
    .from("property_inquiry_threads")
    .select(THREAD_COLS)
    .eq("id", threadId)
    .maybeSingle();
  if (error) throw new InquiryLoadError();
  if (!data) return null;
  const row = data as unknown as ThreadRow;
  return isParticipant(row, userId) ? row : null;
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
  m: { id: string; sender_id: string; body: string; created_at: string },
  userId: string
) {
  return { id: m.id, mine: m.sender_id === userId, body: m.body, createdAt: m.created_at };
}

/** 목록·메시지 응답용 — 기준·대상 원본 ID와 계정 ID를 빼고 공개 값만 담는다. */
export function toThreadView(row: ThreadRow, userId: string) {
  return {
    threadId: row.id,
    role: row.initiator_id === userId ? ("initiator" as const) : ("recipient" as const),
    initiatorKind: row.initiator_kind,
    summary: summaryWithoutPhone(row.target_summary),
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
