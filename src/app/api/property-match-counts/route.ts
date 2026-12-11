import { NextResponse } from "next/server";
import { withApiErrorLog } from "@/lib/appErrorLog";
import { getAuthUserFromToken, getBearerToken } from "@/lib/serverAuth";
import {
  MAX_COUNT_PROPERTIES,
  loadPropertyExternalMatchIds,
  parseNetworkMatchFilter,
  type PropertyMatchCountRequest,
} from "@/lib/publicNetworkMatch";

/**
 * 매물 목록의 외부 협업 매칭 수 — 본인 진행 매물 여러 건을 한 번에 계산한다.
 * 매물별 요청(N+1) 대신 후보 고객을 한 번만 읽고, 응답은 매물 ID → 외부 공개 ID 목록만 담는다.
 * 본인 소유·진행 중이 아닌 매물은 결과에서 빠진다.
 */
const MAX_BODY_BYTES = 64 * 1024;

/** 본문을 스트림으로 읽으며 바이트 상한을 넘으면 null (메모리에 상한 이상 쌓지 않는다) */
async function readBodyLimited(request: Request, maxBytes: number): Promise<string | null> {
  const reader = request.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder().decode(merged);
}

async function __POST_handler(request: Request) {
  const auth = await getAuthUserFromToken(getBearerToken(request));
  if (!auth) {
    return NextResponse.json(
      { ok: false, message: "로그인이 필요합니다." },
      { status: 401 }
    );
  }

  const length = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(length) && length > MAX_BODY_BYTES) {
    return NextResponse.json({ ok: false, message: "잘못된 요청입니다." }, { status: 400 });
  }
  let body: unknown;
  try {
    // 헤더가 없어도 읽는 도중 실제 바이트가 64KiB 를 넘으면 중단한다
    const raw = await readBodyLimited(request, MAX_BODY_BYTES);
    if (raw === null) {
      return NextResponse.json({ ok: false, message: "잘못된 요청입니다." }, { status: 400 });
    }
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ ok: false, message: "잘못된 요청입니다." }, { status: 400 });
  }
  const rawItems = (body as { properties?: unknown } | null)?.properties;
  if (!Array.isArray(rawItems) || rawItems.length > MAX_COUNT_PROPERTIES) {
    return NextResponse.json({ ok: false, message: "잘못된 요청입니다." }, { status: 400 });
  }

  const requests: PropertyMatchCountRequest[] = [];
  for (const raw of rawItems as Record<string, unknown>[]) {
    const id = typeof raw?.id === "string" ? raw.id.trim() : "";
    if (!id || id.length > 64) {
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
    const map = await loadPropertyExternalMatchIds(auth.admin, auth.user.id, requests);
    return NextResponse.json({ ok: true, matches: Object.fromEntries(map) });
  } catch {
    return NextResponse.json(
      { ok: false, message: "외부 매칭 수를 불러오지 못했습니다." },
      { status: 500 }
    );
  }
}

export const POST = withApiErrorLog(__POST_handler);
