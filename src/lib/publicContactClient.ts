/**
 * 공개 업무 연락처(8-3) 클라이언트 — 본인 설정 API 호출.
 * 저장 성공은 서버가 반영한 값을 돌려받았을 때만 true 로 다룬다(실패하면 저장 완료로 표시하지 않는다).
 */
export type OwnPublicContact = { phone: string; consent: boolean; version: number };

export type PublicContactResult =
  | { ok: true; contact: OwnPublicContact }
  | { ok: false; message: string; conflict?: boolean; contact?: OwnPublicContact };

const NETWORK_ERROR = "저장하지 못했어요. 잠시 후 다시 시도해 주세요.";

async function call(
  method: "GET" | "PUT",
  body?: { phone?: string; consent?: boolean; expectedPhone?: string; expectedVersion?: number }
): Promise<PublicContactResult> {
  try {
    const { getAccessToken } = await import("./auth");
    const token = await getAccessToken();
    if (!token) return { ok: false, message: "로그인이 필요합니다." };
    const res = await fetch("/api/account/public-contact", {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      credentials: "same-origin",
      cache: "no-store",
    });
    const json = (await res.json().catch(() => null)) as {
      ok?: boolean;
      message?: string;
      conflict?: boolean;
      contact?: { phone?: unknown; consent?: unknown; version?: unknown };
    } | null;
    const c = json?.contact;
    const valid =
      !!c && typeof c.phone === "string" && typeof c.consent === "boolean" && typeof c.version === "number";
    const contact = valid ? { phone: c!.phone as string, consent: c!.consent as boolean, version: c!.version as number } : undefined;
    if (!res.ok || !json?.ok) {
      return {
        ok: false,
        message: json?.message || NETWORK_ERROR,
        ...(json?.conflict ? { conflict: true, contact } : {}),
      };
    }
    if (!contact) return { ok: false, message: NETWORK_ERROR };
    return { ok: true, contact };
  } catch {
    return { ok: false, message: NETWORK_ERROR };
  }
}

export const loadPublicContact = () => call("GET");
/** 번호 저장 — 번호가 바뀌면 서버가 공개 동의를 해제한다. 빈 문자열은 삭제. */
export const savePublicContactPhone = (phone: string, expectedVersion?: number) =>
  call("PUT", { phone, ...(expectedVersion !== undefined ? { expectedVersion } : {}) });
/** 공개 동의 켜기/끄기 — 즉시 서버에 반영한다. */
/** 켜기는 화면이 확인한 저장 번호·버전을 함께 보낸다(서버가 최신 번호와 비교). 끄기는 항상 가능. */
export const savePublicContactConsent = (
  consent: boolean,
  confirmed?: { phone: string; version: number }
) =>
  call(
    "PUT",
    consent && confirmed
      ? { consent, expectedPhone: confirmed.phone, expectedVersion: confirmed.version }
      : { consent }
  );

/** 입력값(하이픈 등 포함)을 서버가 저장하는 숫자 형태와 비교하기 위한 정규화 */
export function digitsOf(v: string): string {
  return v.replace(/\D/g, "");
}
