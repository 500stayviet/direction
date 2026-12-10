/**
 * 협력업체 공개 연락처(8-21-4) — 가입·계정에 등록한 전화번호(profiles.phone) 하나만 공개 후보로 쓴다.
 * 별도 업무 번호는 없다. 사용자의 명시적 공개 동의가 있고, 동의 당시 번호가 현재 profiles.phone 과
 * 같을 때만 공개한다(번호 변경·삭제 시 DB 트리거가 동의를 해제하고, 서버도 읽을 때 한 번 더 비교한다).
 * 기존 agency_public_contacts(031)는 읽지 않는다. 서버 전용(service_role).
 */
import type { createAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createAdminClient>;

export class PublicContactError extends Error {
  constructor(message = "공개 연락처를 처리하지 못했습니다.") {
    super(message);
    this.name = "PublicContactError";
  }
}

/** profile_public_contacts 한 행 — 번호는 담지 않고 동의 당시 번호(consented_phone)만 비교용으로 둔다 */
export type PublicContactRow = {
  user_id: string;
  consent: boolean;
  consented_phone: string | null;
  consented_at: string | null;
  updated_at: string;
  version?: number;
};

/**
 * 숫자·하이픈·ASCII 공백류(space \t \n \v \f \r)만 허용하고 8~11자리 숫자일 때만 인정한다. 그 외는 null.
 * 035 SQL 의 profile_phone_digits 와 같은 기준이다(NBSP 같은 유니코드 공백은 둘 다 무효).
 */
export function normalizePublicPhone(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  if (/[^0-9 \t\n\v\f\r-]/.test(raw)) return null;
  const digits = raw.replace(/\D/g, "");
  return digits.length >= 8 && digits.length <= 11 ? digits : null;
}

/**
 * 공개해도 되는 번호 — 동의가 켜져 있고 동의 당시 번호가 "현재 프로필 번호"와 같을 때만.
 * 번호가 없거나 바뀌었거나 동의가 철회됐다면 null.
 */
export function publicPhoneOf(
  row: Pick<PublicContactRow, "consent" | "consented_phone"> | null | undefined,
  profilePhone: unknown
): string | null {
  if (!row || row.consent !== true || !row.consented_phone) return null;
  const current = normalizePublicPhone(profilePhone);
  if (!current || current !== row.consented_phone) return null;
  return current;
}

export type PublicContactOp = "consent_on" | "consent_off";

export type PublicContactUpdate = {
  consent: boolean;
  /** 동의 ON 시 화면에서 확인한 등록 번호(숫자) */
  expectedPhone?: string;
  /** 화면이 확인한 행 버전(행 없음=0) */
  expectedVersion?: number;
};

export function parsePublicContactUpdate(
  raw: unknown
): { ok: true; update: PublicContactUpdate } | { ok: false; message: string } {
  if (!raw || typeof raw !== "object") return { ok: false, message: "요청 형식이 올바르지 않아요." };
  const o = raw as Record<string, unknown>;
  // 별도 번호 저장은 없다 — 번호는 내정보수정의 전화번호(profiles.phone)만 쓴다
  if (o.phone !== undefined) return { ok: false, message: "공개 번호는 내 전화번호만 사용해요." };
  if (typeof o.consent !== "boolean") return { ok: false, message: "공개 동의 값이 올바르지 않아요." };
  const update: PublicContactUpdate = { consent: o.consent };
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
  return { ok: true, update };
}

const STALE_MESSAGE = "설정을 먼저 불러온 뒤 다시 시도해 주세요. 새로고침하면 최신 상태를 확인할 수 있어요.";

export type PublicContactCall = {
  op: PublicContactOp;
  expectedPhone: string | null;
  expectedVersion: number | null;
};

/**
 * 요청을 RPC 호출로 바꾼다(순수) — 실제 상태 판단은 DB 가 잠금 안에서 한다.
 * 동의 OFF 는 확인값 없이 항상 가능, 동의 ON 은 화면이 확인한 번호·버전이 필수.
 */
export function planPublicContactCall(
  update: PublicContactUpdate
): { ok: true; call: PublicContactCall } | { ok: false; message: string } {
  if (!update.consent) {
    return { ok: true, call: { op: "consent_off", expectedPhone: null, expectedVersion: null } };
  }
  const ver = update.expectedVersion ?? null;
  if (!update.expectedPhone || ver === null) return { ok: false, message: STALE_MESSAGE };
  return {
    ok: true,
    call: { op: "consent_on", expectedPhone: update.expectedPhone, expectedVersion: ver },
  };
}

/** 본인 설정 화면용 응답 — 등록된 번호(본인에게만)와 현재 공개 상태. */
export function toOwnContactView(own: { row: PublicContactRow | null; profilePhone: unknown }) {
  return {
    phone: normalizePublicPhone(own.profilePhone) ?? "",
    consent: publicPhoneOf(own.row, own.profilePhone) !== null,
    version: own.row?.version ?? 0,
  };
}

const COLS = "user_id, consent, consented_phone, consented_at, updated_at, version";

/** 본인 동의 행과 현재 프로필 번호. 조회 실패는 예외(번호 없음으로 숨기지 않는다). */
export async function loadOwnPublicContact(
  admin: Admin,
  userId: string
): Promise<{ row: PublicContactRow | null; profilePhone: string | null }> {
  const [contact, profile] = await Promise.all([
    admin.from("profile_public_contacts").select(COLS).eq("user_id", userId).maybeSingle(),
    admin.from("profiles").select("phone").eq("id", userId).maybeSingle(),
  ]);
  if (contact.error || profile.error) throw new PublicContactError();
  const phone = (profile.data as { phone?: unknown } | null)?.phone;
  return {
    row: (contact.data as unknown as PublicContactRow | null) ?? null,
    profilePhone: typeof phone === "string" ? phone : null,
  };
}

/**
 * 공개 응답용 — 여러 업체의 "지금 공개해도 되는" 번호만. DB 의 public_agency_phones() 한 문장(하나의 스냅샷)이
 * 동의 행과 현재 profiles.phone 을 조인해 판단한다. 앱이 두 테이블을 따로 읽지 않아 경합 중에도 일관된다.
 * 조회 실패는 예외(번호 없음으로 숨기지 않는다). 돌아온 번호는 한 번 더 정규화해 유효한 값만 담는다.
 */
export async function loadPublicPhones(
  admin: Admin,
  userIds: string[]
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const ids = [...new Set(userIds)];
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await admin.rpc("public_agency_phones", {
      p_user_ids: ids.slice(i, i + 100),
    });
    if (error || !Array.isArray(data)) throw new PublicContactError();
    for (const row of data as { user_id?: unknown; phone?: unknown }[]) {
      const phone = normalizePublicPhone(row.phone);
      if (typeof row.user_id === "string" && phone) out.set(row.user_id, phone);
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

/** 등록된 전화번호가 없어(PC002) 공개 동의를 저장하지 않았다. */
export class PublicContactNoPhoneError extends PublicContactError {
  constructor() {
    super("등록된 전화번호가 없어요. 내정보수정에서 전화번호를 먼저 입력해 주세요.");
    this.name = "PublicContactNoPhoneError";
  }
}

/** 저장 — 서버 전용 RPC 한 번으로 원자 처리. 실패하면 예외(저장 완료로 표시하지 않는다). */
export async function savePublicContact(
  admin: Admin,
  userId: string,
  call: PublicContactCall
): Promise<PublicContactRow | null> {
  const { data, error } = await admin.rpc("save_profile_public_contact", {
    p_user_id: userId,
    p_op: call.op,
    p_expected_phone: call.expectedPhone,
    p_expected_version: call.expectedVersion,
  });
  if (error) {
    const code = (error as { code?: string }).code;
    if (code === "PC001") throw new PublicContactConflictError();
    if (code === "PC002") throw new PublicContactNoPhoneError();
    throw new PublicContactError();
  }
  if (data === null || data === undefined) return null;
  if (typeof data !== "object") throw new PublicContactError();
  return data as unknown as PublicContactRow;
}
