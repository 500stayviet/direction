/**
 * 협력업체 공개 업무 연락처(8-3) — 순수 규칙과 서버 저장소 접근.
 * 로그인 전화번호·등록 전화번호와 분리된 값이며, 사용자가 직접 입력해 동의한 번호만 공개한다.
 * 서버 전용(service_role). 번호는 동의 상태와 함께 서버가 판단해서만 응답에 담는다.
 */
import type { createAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createAdminClient>;

export class PublicContactError extends Error {
  constructor(message = "공개 연락처를 처리하지 못했습니다.") {
    super(message);
    this.name = "PublicContactError";
  }
}

export type PublicContactRow = {
  user_id: string;
  /** null = 번호 없음(삭제됨) — 행은 version 유지를 위해 남는다 */
  phone: string | null;
  consent: boolean;
  consented_phone: string | null;
  consented_at: string | null;
  updated_at: string;
  version?: number;
};

/** 숫자·하이픈·공백만 허용하고 8~11자리 숫자일 때만 인정한다. 그 외는 null. */
export function normalizePublicPhone(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.trim();
  if (!text || /[^0-9\-\s]/.test(text)) return null;
  const digits = text.replace(/\D/g, "");
  return digits.length >= 8 && digits.length <= 11 ? digits : null;
}

/**
 * 공개해도 되는 번호 — 동의가 켜져 있고 동의 당시 번호가 현재 번호와 같을 때만.
 * 번호가 바뀌었거나 동의가 철회됐다면 null.
 */
export function publicPhoneOf(
  row: Pick<PublicContactRow, "phone" | "consent" | "consented_phone"> | null | undefined
): string | null {
  if (!row || row.consent !== true) return null;
  if (!row.consented_phone || row.consented_phone !== row.phone) return null;
  return normalizePublicPhone(row.phone);
}

export type PublicContactOp = "set_phone" | "delete" | "consent_on" | "consent_off";

export type PublicContactUpdate = {
  /** undefined: 변경 없음 · "": 번호 삭제 · 그 외: 새 번호 */
  phone?: string;
  consent?: boolean;
  /** 동의 ON 시 화면에서 확인한 저장 번호(숫자) */
  expectedPhone?: string;
  /** 화면이 확인한 행 버전(행 없음=0) */
  expectedVersion?: number;
};

export function parsePublicContactUpdate(
  raw: unknown
): { ok: true; update: PublicContactUpdate } | { ok: false; message: string } {
  if (!raw || typeof raw !== "object") return { ok: false, message: "요청 형식이 올바르지 않아요." };
  const o = raw as Record<string, unknown>;
  const update: PublicContactUpdate = {};
  if (o.phone !== undefined) {
    if (typeof o.phone !== "string") return { ok: false, message: "전화번호가 올바르지 않아요." };
    update.phone = o.phone.trim();
  }
  if (o.consent !== undefined) {
    if (typeof o.consent !== "boolean") return { ok: false, message: "공개 동의 값이 올바르지 않아요." };
    update.consent = o.consent;
  }
  if (o.expectedPhone !== undefined) {
    const p = normalizePublicPhone(o.expectedPhone);
    if (!p) return { ok: false, message: "확인한 번호가 올바르지 않아요." };
    update.expectedPhone = p;
  }
  if (o.expectedVersion !== undefined) {
    if (!Number.isInteger(o.expectedVersion) || (o.expectedVersion as number) < 0) {
      return { ok: false, message: "확인한 버전이 올바르지 않아요." };
    }
    update.expectedVersion = o.expectedVersion as number;
  }
  if (update.phone === undefined && update.consent === undefined) {
    return { ok: false, message: "변경할 내용이 없어요." };
  }
  return { ok: true, update };
}

const STALE_MESSAGE = "설정을 먼저 불러온 뒤 다시 시도해 주세요. 새로고침하면 최신 상태를 확인할 수 있어요.";

export type PublicContactCall = {
  op: PublicContactOp;
  phone: string | null;
  expectedPhone: string | null;
  expectedVersion: number | null;
};

/**
 * 요청을 RPC 호출로 바꾼다(순수) — 실제 상태 판단은 DB 가 잠금 안에서 한다.
 * - 번호 삭제·동의 OFF 는 확인값 없이 항상 가능.
 * - 동의 ON 은 화면이 확인한 번호(expectedPhone)가 필수, 번호와 동시에 ON 은 거부.
 */
export function planPublicContactCall(
  update: PublicContactUpdate
): { ok: true; call: PublicContactCall } | { ok: false; message: string } {
  const ver = update.expectedVersion ?? null;
  if (update.phone === "") {
    return { ok: true, call: { op: "delete", phone: null, expectedPhone: null, expectedVersion: null } };
  }
  if (update.phone !== undefined) {
    const phone = normalizePublicPhone(update.phone);
    if (!phone) return { ok: false, message: "업무용 전화번호를 숫자 8~11자리로 입력해 주세요." };
    if (update.consent === true) {
      return { ok: false, message: "번호를 먼저 저장한 뒤 공개에 동의해 주세요." };
    }
    if (ver === null) return { ok: false, message: STALE_MESSAGE };
    return { ok: true, call: { op: "set_phone", phone, expectedPhone: null, expectedVersion: ver } };
  }
  if (update.consent === true) {
    if (!update.expectedPhone || ver === null) return { ok: false, message: STALE_MESSAGE };
    return {
      ok: true,
      call: { op: "consent_on", phone: null, expectedPhone: update.expectedPhone, expectedVersion: ver },
    };
  }
  return { ok: true, call: { op: "consent_off", phone: null, expectedPhone: null, expectedVersion: null } };
}

/** 본인 설정 화면용 응답 — 본인에게만 보여주는 값(번호 포함). */
export function toOwnContactView(row: PublicContactRow | null) {
  return {
    phone: row?.phone ?? "",
    consent: publicPhoneOf(row) !== null,
    version: row?.version ?? 0,
  };
}

const COLS = "user_id, phone, consent, consented_phone, consented_at, updated_at, version";

export async function loadOwnPublicContact(
  admin: Admin,
  userId: string
): Promise<PublicContactRow | null> {
  const { data, error } = await admin
    .from("agency_public_contacts")
    .select(COLS)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new PublicContactError();
  return (data as unknown as PublicContactRow | null) ?? null;
}

/** 공개 응답용 — 여러 업체의 "지금 공개해도 되는" 번호만. 조회 실패는 예외(번호 없음으로 숨기지 않는다). */
export async function loadPublicPhones(
  admin: Admin,
  userIds: string[]
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const ids = [...new Set(userIds)];
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await admin
      .from("agency_public_contacts")
      .select(COLS)
      .in("user_id", ids.slice(i, i + 100));
    if (error || !data) throw new PublicContactError();
    for (const row of data as unknown as PublicContactRow[]) {
      const phone = publicPhoneOf(row);
      if (phone) out.set(row.user_id, phone);
    }
  }
  return out;
}

/** 충돌(PC001) — 화면이 확인한 상태와 DB 최신 상태가 달라 저장하지 않았다. */
export class PublicContactConflictError extends PublicContactError {
  constructor() {
    super("다른 곳에서 설정이 바뀌었어요. 최신 상태를 불러왔으니 다시 확인해 주세요.");
    this.name = "PublicContactConflictError";
  }
}

/** 저장 — 서버 전용 RPC 한 번으로 원자 처리. 실패하면 예외(저장 완료로 표시하지 않는다). */
export async function savePublicContact(
  admin: Admin,
  userId: string,
  call: PublicContactCall
): Promise<PublicContactRow | null> {
  const { data, error } = await admin.rpc("save_agency_public_contact", {
    p_user_id: userId,
    p_op: call.op,
    p_phone: call.phone,
    p_expected_phone: call.expectedPhone,
    p_expected_version: call.expectedVersion,
  });
  if (error) {
    if ((error as { code?: string }).code === "PC001") throw new PublicContactConflictError();
    throw new PublicContactError();
  }
  if (data === null || data === undefined) return null;
  if (typeof data !== "object") throw new PublicContactError();
  return data as unknown as PublicContactRow;
}
