import { alertAuth, trialLogOptions } from "@/lib/serverAlertPreview";
import { NextResponse } from "next/server";
import { withApiErrorLog } from "@/lib/appErrorLog";
import { getAuthUserFromToken, getBearerToken } from "@/lib/serverAuth";
import { loadThreadMatchData } from "@/lib/serverInquiryOwnCard";
import {
  counterpartId,
  firstUnreadMessage,
  formatCursor,
  keysetFilter,
  loadIndependent,
  loadParticipantThread,
  loadThreadClosed,
  retentionCutoffIso,
  loadCounterparts,
  mapInquiryRpcError,
  parseCursor,
  parseLimit,
  parseSendBody,
  toMessageView,
  toThreadView,
} from "@/lib/propertyInquiry";

type Params = { params: Promise<{ threadId: string }> };
type MessageRow = { id: string; sender_id: string; body: string; created_at: string; client_request_id?: string | null };

const UNAUTH = { ok: false, message: "로그인이 필요합니다." };
const NOT_FOUND = { ok: false, message: "대화를 찾을 수 없습니다." };
const PAGE_DEFAULT = 50;
const PAGE_MAX = 100;

/**
 * 메시지 조회 — 참여자만. 공유 해제·완료·삭제된 건의 기존 대화도 계속 읽을 수 있다.
 * - 기본(커서 없음): 최신 페이지. before=커서 로 더 과거를 이어서 읽는다.
 * - after=커서: 그 이후 새 메시지(오름차순). 모두 (시각, ID) 순이라 같은 시각의 메시지도 누락되지 않는다.
 */
async function __GET_handler(request: Request, { params }: Params) {
  const auth = await alertAuth(request, "chat");
  if (auth instanceof Response) return auth;
  if (!auth) return NextResponse.json(UNAUTH, { status: 401 });
  const { threadId } = await params;

  const sp = new URL(request.url).searchParams;
  const limit = parseLimit(sp.get("limit"), PAGE_DEFAULT, PAGE_MAX);
  const rawBefore = sp.get("before");
  const rawAfter = sp.get("after");
  const before = rawBefore ? parseCursor(rawBefore) : null;
  const after = rawAfter ? parseCursor(rawAfter) : null;
  if ((rawBefore && !before) || (rawAfter && !after) || (before && after)) {
    return NextResponse.json({ ok: false, message: "cursor 형식이 올바르지 않아요." }, { status: 400 });
  }

  try {
    const thread = await loadParticipantThread(auth.admin, threadId, auth.user.id, new Date(), !before && !after);
    if (!thread) return NextResponse.json(NOT_FOUND, { status: 404 });
    const cutoff = retentionCutoffIso();
    /** after: 이후 새 메시지(오름차순) / 그 외: 최신 또는 before 이전(내림차순) — 모두 limit+1 로 더 있음을 판정 */
    const fetchMessageRows = async (threadRowId: string): Promise<MessageRow[]> => {
      const q = auth.admin
        .from("property_inquiry_messages")
        .select("id, sender_id, body, created_at, client_request_id")
        .eq("thread_id", threadRowId)
        // 작성 후 30일이 지난 메시지는 정리 전에도 보여주지 않는다
        .gte("created_at", cutoff);
      const { data, error } = after
        ? await q
            .or(keysetFilter("created_at", "id", after, "gt"))
            .order("created_at", { ascending: true })
            .order("id", { ascending: true })
            .limit(limit + 1)
        : await (before ? q.or(keysetFilter("created_at", "id", before, "lt")) : q)
            .order("created_at", { ascending: false })
            .order("id", { ascending: false })
            .limit(limit + 1);
      if (error || !data) throw new Error("message list failed");
      return data as MessageRow[];
    };
    // 실시간 메시지 힌트: 참여/보관 권한은 동일하게 확인하되 카드·연락처는 다시 조회하지 않는다.
    if (after && sp.get("delta") === "1") {
      const rows = await fetchMessageRows(thread.id);
      const page = rows.slice(0, limit);
      const newest = page.at(-1);
      return NextResponse.json({
        ok: true, threadId: thread.id, messages: page.map(m => toMessageView(m, auth.user.id)),
        hasMore: rows.length > limit,
        newestCursor: newest ? formatCursor(newest.created_at, newest.id) : rawAfter,
      }, { headers: { "Cache-Control": "no-store" } });
    }
    // 참여 확인이 끝난 뒤의 상대 정보·거래 종료 여부·메시지 목록은 서로 독립 — 함께 조회한다(하나라도 실패하면 오류 응답)
    const [names, closed, rows, match, first] = await loadIndependent(
      () => loadCounterparts(auth.admin, [counterpartId(thread, auth.user.id)]),
      // 거래 종료(열람만) 여부 — 원본 고객·매물의 현재 상태를 DB 가 판정한다
      () => loadThreadClosed(auth.admin, thread.id),
      () => fetchMessageRows(thread.id),
      // 양쪽 협업 카드 보강 — 실패해도 메시지 조회를 막지 않는다(null → 필드 생략, 화면은 이전 값 유지)
      () => loadThreadMatchData(auth.admin, [thread], auth.user.id).then((m) => m.get(thread.id) ?? null).catch(() => null),
      () => before || after ? Promise.resolve(null) : firstUnreadMessage(auth.admin, thread.id, auth.user.id, cutoff, thread.hides?.[0], auth.sync)
    );
    const head = {
      ok: true as const,
      thread: {
        ...toThreadView(thread, auth.user.id, closed),
        counterpartName: names.get(counterpartId(thread, auth.user.id))?.name ?? "등록 업체",
        // 상대의 최신 공개 동의 기준 — 동의가 없거나 철회됐으면 null
        counterpartPhone: names.get(counterpartId(thread, auth.user.id))?.phone ?? null,
        ...(match ?? {}),
      },
    };

    if (after) {
      const page = rows.slice(0, limit);
      const newest = page[page.length - 1];
      return NextResponse.json({
        ...head,
        messages: page.map((m) => toMessageView(m, auth.user.id)),
        hasMore: rows.length > limit, // 더 새로운 메시지가 남음
        newestCursor: newest ? formatCursor(newest.created_at, newest.id) : rawAfter,
      }, { headers: { "Cache-Control": "no-store" } });
    }

    let page = rows.slice(0, limit).reverse(); // 화면용 오름차순
    let hasNewer = false;
    // 최신 페이지보다 앞선 미읽음은 과거 전체를 훑지 않고 그 지점부터 한 페이지를 연다.
    if (first && rows.length > limit && !page.some(m => m.id === first.id)) {
      const { data, error } = await auth.admin.from("property_inquiry_messages")
        .select("id, sender_id, body, created_at, client_request_id")
        .eq("thread_id", thread.id).gte("created_at", cutoff)
        .or(`created_at.gt.${first.at},and(created_at.eq.${first.at},id.gte.${first.id})`)
        .order("created_at").order("id").limit(limit + 1);
      if (error || !data) throw new Error("unread page failed");
      if (data[0]?.id === first.id) {
        page = data.slice(0, limit);
        hasNewer = data.length > limit;
      }
    }
    const oldest = page[0];
    const newest = page[page.length - 1];
    return NextResponse.json({
      ...head,
      firstUnreadId: first && page.some(m => m.id === first.id) ? first.id : null,
      hasNewer,
      messages: page.map((m) => toMessageView(m, auth.user.id)),
      hasMore: rows.length > limit, // 더 오래된 메시지가 남음
      olderCursor: rows.length > limit && oldest ? formatCursor(oldest.created_at, oldest.id) : null,
      newestCursor: newest ? formatCursor(newest.created_at, newest.id) : null,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ ok: false, message: "메시지를 불러오지 못했습니다." }, { status: 500 });
  }
}

/**
 * 텍스트 메시지 전송 — 참여자만. 메시지 추가와 방의 마지막 메시지·시각 갱신은 DB 한 트랜잭션이다.
 * 같은 clientRequestId 재전송은 기존 메시지를 돌려주고(중복 생성·한도 제외), 한도 초과는 429 + Retry-After.
 * 기존 대화는 공유 해제 뒤에도 이어갈 수 있다(새 문의 생성만 막는다).
 */
async function __POST_handler(request: Request, { params }: Params) {
  const auth = await getAuthUserFromToken(getBearerToken(request));
  if (!auth) return NextResponse.json(UNAUTH, { status: 401 });
  const { threadId } = await params;

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ ok: false, message: "요청 형식이 올바르지 않아요." }, { status: 400 });
  }
  const parsed = parseSendBody(raw);
  if (!parsed.ok) return NextResponse.json({ ok: false, message: parsed.message }, { status: 400 });

  try {
    // 참여자 확인 — RPC 도 한 번 더 확인하지만 존재 여부를 알리지 않도록 먼저 404 로 통일
    const thread = await loadParticipantThread(auth.admin, threadId, auth.user.id);
    if (!thread) return NextResponse.json(NOT_FOUND, { status: 404 });

    const { data, error } = await auth.admin.rpc("send_property_inquiry_message", {
      p_actor: auth.user.id,
      p_thread_id: thread.id,
      p_body: parsed.body,
      p_client_request_id: parsed.clientRequestId,
    });
    if (error) {
      const mapped = mapInquiryRpcError(error as { code?: string; hint?: string | null });
      return NextResponse.json(
        { ok: false, message: mapped.message, retryAfterSeconds: mapped.retryAfterSeconds },
        {
          status: mapped.status,
          headers: mapped.retryAfterSeconds ? { "Retry-After": String(mapped.retryAfterSeconds) } : undefined,
        }
      );
    }
    const result = data as { duplicate?: boolean; message?: MessageRow } | null;
    if (!result?.message) throw new Error("send returned no message"); // 성공으로 표시하지 않는다
    return NextResponse.json(
      {
        ok: true,
        duplicate: result.duplicate === true,
        message: toMessageView(result.message, auth.user.id),
      },
      { status: result.duplicate === true ? 200 : 201 }
    );
  } catch {
    return NextResponse.json({ ok: false, message: "메시지를 보내지 못했습니다." }, { status: 500 });
  }
}

export const GET = withApiErrorLog(__GET_handler, trialLogOptions);
export const POST = withApiErrorLog(__POST_handler);
