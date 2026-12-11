import { NextResponse } from "next/server";
import { withApiErrorLog } from "@/lib/appErrorLog";
import { getAuthUserFromToken, getBearerToken } from "@/lib/serverAuth";
import {
  MAX_COUNT_CUSTOMERS,
  loadCustomerExternalMatchIds,
  parseNetworkMatchFilter,
  type CustomerMatchCountRequest,
} from "@/lib/publicNetworkMatch";

/**
 * 고객 목록의 외부 협업 매칭 수 — 본인 진행 고객 여러 건을 한 번에 계산한다.
 * 고객별 요청(N+1) 대신 후보 매물을 한 번만 읽고, 응답은 고객 ID → 외부 공개 ID 목록만 담는다.
 * 본인 소유·진행 중이 아닌 고객은 결과에서 빠진다(상세의 외부 조회 비대상과 같다).
 */
async function __POST_handler(request: Request) {
  const auth = await getAuthUserFromToken(getBearerToken(request));
  if (!auth) {
    return NextResponse.json(
      { ok: false, message: "로그인이 필요합니다." },
      { status: 401 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, message: "잘못된 요청입니다." }, { status: 400 });
  }
  const rawItems = (body as { customers?: unknown } | null)?.customers;
  if (!Array.isArray(rawItems) || rawItems.length > MAX_COUNT_CUSTOMERS) {
    return NextResponse.json({ ok: false, message: "잘못된 요청입니다." }, { status: 400 });
  }

  const requests: CustomerMatchCountRequest[] = [];
  for (const raw of rawItems as Record<string, unknown>[]) {
    const id = typeof raw?.id === "string" ? raw.id.trim() : "";
    if (!id) {
      return NextResponse.json({ ok: false, message: "잘못된 요청입니다." }, { status: 400 });
    }
    const q = new URLSearchParams();
    for (const key of ["depositMin", "depositMax", "rentMin", "rentMax"] as const) {
      const v = raw[key];
      if (typeof v === "number" && Number.isFinite(v)) q.set(key, String(v));
      else if (typeof v === "string" && v !== "") q.set(key, v);
    }
    const parsed = parseNetworkMatchFilter(q);
    if (!parsed.ok) {
      return NextResponse.json({ ok: false, message: parsed.message }, { status: 400 });
    }
    requests.push({ id, filter: parsed.filter });
  }

  try {
    const map = await loadCustomerExternalMatchIds(auth.admin, auth.user.id, requests);
    return NextResponse.json({ ok: true, matches: Object.fromEntries(map) });
  } catch {
    return NextResponse.json(
      { ok: false, message: "외부 매칭 수를 불러오지 못했습니다." },
      { status: 500 }
    );
  }
}

export const POST = withApiErrorLog(__POST_handler);
