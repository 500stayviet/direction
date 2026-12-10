import { NextResponse } from "next/server";
import { withApiErrorLog } from "@/lib/appErrorLog";
import { getAuthUserFromToken, getBearerToken } from "@/lib/serverAuth";
import {
  loadOwnPublicContact,
  parsePublicContactUpdate,
  planPublicContactCall,
  PublicContactConflictError,
  PublicContactNoPhoneError,
  savePublicContact,
  toOwnContactView,
} from "@/lib/publicContact";

const UNAUTH = { ok: false, message: "로그인이 필요합니다." };

/** 내 공개 연락처 설정 — 등록된 내 전화번호와 공개 동의 상태. 본인 것만 조회한다. */
async function __GET_handler(request: Request) {
  const auth = await getAuthUserFromToken(getBearerToken(request));
  if (!auth) return NextResponse.json(UNAUTH, { status: 401 });
  try {
    const own = await loadOwnPublicContact(auth.admin, auth.user.id);
    return NextResponse.json({ ok: true, contact: toOwnContactView(own) });
  } catch {
    return NextResponse.json({ ok: false, message: "설정을 불러오지 못했습니다." }, { status: 500 });
  }
}

/**
 * 내 공개 동의 변경 — 번호는 받지 않고 서버가 현재 프로필 전화번호를 읽어 동의와 결부한다.
 * 번호가 바뀌면 DB 트리거가 동의를 해제하고, 동의 철회는 즉시 서버에 반영된다.
 * 저장이 실패하면 성공 응답을 하지 않는다.
 */
async function __PUT_handler(request: Request) {
  const auth = await getAuthUserFromToken(getBearerToken(request));
  if (!auth) return NextResponse.json(UNAUTH, { status: 401 });

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ ok: false, message: "요청 형식이 올바르지 않아요." }, { status: 400 });
  }
  const parsed = parsePublicContactUpdate(raw);
  if (!parsed.ok) return NextResponse.json({ ok: false, message: parsed.message }, { status: 400 });

  const planned = planPublicContactCall(parsed.update);
  if (!planned.ok) return NextResponse.json({ ok: false, message: planned.message }, { status: 400 });

  try {
    await savePublicContact(auth.admin, auth.user.id, planned.call);
    const own = await loadOwnPublicContact(auth.admin, auth.user.id);
    return NextResponse.json({ ok: true, contact: toOwnContactView(own) });
  } catch (e) {
    if (e instanceof PublicContactConflictError) {
      // 충돌 — 최신 상태를 함께 돌려줘 화면이 재조회 없이 맞출 수 있게 한다
      try {
        const latest = await loadOwnPublicContact(auth.admin, auth.user.id);
        return NextResponse.json(
          { ok: false, conflict: true, message: e.message, contact: toOwnContactView(latest) },
          { status: 409 }
        );
      } catch {
        return NextResponse.json({ ok: false, conflict: true, message: e.message }, { status: 409 });
      }
    }
    if (e instanceof PublicContactNoPhoneError) {
      return NextResponse.json({ ok: false, message: e.message }, { status: 400 });
    }
    return NextResponse.json(
      { ok: false, message: "저장하지 못했어요. 잠시 후 다시 시도해 주세요." },
      { status: 500 }
    );
  }
}

export const GET = withApiErrorLog(__GET_handler);
export const PUT = withApiErrorLog(__PUT_handler);
