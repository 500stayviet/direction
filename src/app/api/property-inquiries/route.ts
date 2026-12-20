import { alertAuth, trialLogOptions } from "@/lib/serverAlertPreview";
import { NextResponse } from "next/server";
import { withApiErrorLog } from "@/lib/appErrorLog";
import { getAuthUserFromToken, getBearerToken } from "@/lib/serverAuth";
import { resolveInquiryTarget } from "@/lib/publicNetworkMatch";
import { listMatchData, loadThreadMatchData } from "@/lib/serverInquiryOwnCard";
import {
  counterpartId,
  firstMessageConfirmed,
  formatListCursor,
  loadParticipantThread,
  loadCounterparts,
  listThreadsPage,
  loadIndependent,
  loadUnreadCounts,
  mapInquiryRpcError,
  parseListCursor,
  parseInquiryCreateBody,
  parseLimit,
  summaryWithoutPhone,
  toMessageView,
  toThreadView,
  type InquiryCreateInput,
} from "@/lib/propertyInquiry";

const UNAUTH = { ok: false, message: "로그인이 필요합니다." };
const LIST_DEFAULT = 30;
const LIST_MAX = 50;

type RpcError = { code?: string; message?: string; hint?: string | null };

function errorResponse(err: RpcError | null | undefined) {
  const mapped = mapInquiryRpcError(err);
  return NextResponse.json(
    { ok: false, message: mapped.message, retryAfterSeconds: mapped.retryAfterSeconds },
    {
      status: mapped.status,
      headers: mapped.retryAfterSeconds ? { "Retry-After": String(mapped.retryAfterSeconds) } : undefined,
    }
  );
}

/**
 * 문의 시작 — 서버가 로그인·기준 기록 소유권·후보 공유 상태·매칭 조건을 판정한 뒤,
 * DB 가 행 잠금과 현재 상태 확인을 거쳐 방과 필수 최초 메시지를 원자적으로 만든다.
 * 같은 고객·매물 쌍은 문의 방향과 무관하게 한 방으로 연결된다.
 * DB 확인에서 상태가 바뀐 것으로 나오면 한 번 다시 판정하고, 여전히 가능할 때만 재시도한다.
 */
async function __POST_handler(request: Request) {
  const auth = await getAuthUserFromToken(getBearerToken(request));
  if (!auth) return NextResponse.json(UNAUTH, { status: 401 });

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ ok: false, message: "요청 형식이 올바르지 않아요." }, { status: 400 });
  }
  const parsed = parseInquiryCreateBody(raw);
  if (!parsed.ok) return NextResponse.json({ ok: false, message: parsed.message }, { status: 400 });
  const input: InquiryCreateInput = parsed.input;
  if (!input.message || !input.clientRequestId) return NextResponse.json({ ok: false, message: "첫 메시지를 입력해 주세요." }, { status: 400 });

  const resolve = () =>
    resolveInquiryTarget(auth.admin, auth.user.id, {
      baseKind: input.baseKind,
      baseId: input.baseId,
      targetPublicId: input.targetPublicId,
      filter: input.filter,
    });

  try {
    let resolved = await resolve();
    for (let attempt = 0; ; attempt += 1) {
      if (!resolved.ok) {
        return resolved.reason === "base_not_found"
          ? NextResponse.json({ ok: false, message: "기준 기록을 찾을 수 없습니다." }, { status: 404 })
          : NextResponse.json({ ok: false, message: "더 이상 문의할 수 없는 건입니다." }, { status: 409 });
      }
      const t = resolved.target;
      const { data, error } = await auth.admin.rpc("create_property_inquiry", {
        p_actor: auth.user.id,
        p_base_kind: t.baseKind,
        p_base_id: t.baseId,
        p_target_id: t.targetId,
        p_target_owner_id: t.ownerId,
        // 판정에 쓴 행 상태 — DB 가 잠근 현재 행과 같은지 확인한다(서버 내부 비교 전용)
        p_base_state: t.baseState,
        p_target_state: t.targetState,
        p_summary: summaryWithoutPhone(t.summary), // 스냅샷에는 번호를 저장하지 않는다
        p_first_message: input.message,
        p_client_request_id: input.clientRequestId,
      });
      if (!error) {
        const result = data as {
          thread_id?: string;
          created?: boolean;
          message?: { message?: { id: string; sender_id: string; body: string; created_at: string } } | null;
        } | null;
        if (!result?.thread_id) throw new Error("create returned no thread");
        const thread = await loadParticipantThread(auth.admin, result.thread_id, auth.user.id);
        if (!thread) throw new Error("created thread not readable");
        const names = await loadCounterparts(auth.admin, [counterpartId(thread, auth.user.id)]);
        const sent = result.message?.message;
        // 최초 메시지를 요청했는데 돌려받은 메시지가 없으면 성공으로 표시하지 않는다
        if (!firstMessageConfirmed(input.message, sent)) {
          throw new Error("first message missing from create result");
        }
        return NextResponse.json(
          {
            ok: true,
            created: result.created === true,
            thread: {
              ...toThreadView(thread, auth.user.id),
              counterpartName: names.get(counterpartId(thread, auth.user.id))?.name ?? "등록 업체",
              counterpartPhone: names.get(counterpartId(thread, auth.user.id))?.phone ?? null,
            },
            message: sent ? toMessageView(sent, auth.user.id) : null,
          },
          { status: result.created === true ? 201 : 200 }
        );
      }
      // 판정 뒤 공유 철회·완료·삭제가 있었는지 — 한 번만 다시 판정해 여전히 가능할 때만 재시도
      if ((error as RpcError).code === "PI001" && attempt === 0) {
        resolved = await resolve();
        continue;
      }
      return errorResponse(error as RpcError);
    }
  } catch {
    return NextResponse.json({ ok: false, message: "문의를 처리하지 못했습니다." }, { status: 500 });
  }
}

/**
 * 내 대화방 목록 — 진행 중인 방이 위, 거래 종료된 방이 아래(페이지를 넘어도 유지).
 * 구역 안은 최근 대화 순이며 (구역, 마지막 메시지 시각, ID) 커서로 페이지 처리한다.
 * 보관 기간(30일)이 지난 방은 정리 전에도 나오지 않는다. 정렬·종료 판정·만료 제외는 DB 가 한다.
 */
async function __GET_handler(request: Request) {
  const auth = await alertAuth(request, "chat");
  if (auth instanceof Response) return auth;
  if (!auth) return NextResponse.json(UNAUTH, { status: 401 });

  const params = new URL(request.url).searchParams;
  const limit = parseLimit(params.get("limit"), LIST_DEFAULT, LIST_MAX);
  const rawCursor = params.get("cursor");
  const cursor = rawCursor ? parseListCursor(rawCursor) : null;
  if (rawCursor && !cursor) {
    return NextResponse.json({ ok: false, message: "cursor 형식이 올바르지 않아요." }, { status: 400 });
  }

  try {
    const me = auth.user.id; // 서버가 인증한 UUID — 사용자 입력이 아니다
    const page = await listThreadsPage(auth.admin, me, limit, cursor);
    const rows = page.threads;
    const notifications = auth.sync;
    // 페이지 방·상대 계정이 확정된 뒤 상대 정보와 미읽음 집계는 서로 독립 — 함께 조회한다(어느 쪽 실패도 오류로 처리)
    // 미읽음 — 집계는 DB 가 한다(실패는 오류로, 0 으로 숨기지 않는다)
    // 양쪽 협업 카드·내 정보(검색용)도 서로 독립 — 함께 조회한다. 실패해도 목록 자체는 막지 않는다(필드 생략).
    const [names, unreadCounts, match] = await loadIndependent(
      () =>
        loadCounterparts(
          auth.admin,
          rows.map((r) => counterpartId(r, me))
        ),
      () => loadUnreadCounts(auth.admin, me, rows.map((r) => r.id), notifications),
      () => loadThreadMatchData(auth.admin, rows, me).catch(() => null)
    );
    const unread = new Map(unreadCounts.threads.map(u => [u.threadId, u]));
    const last = rows[rows.length - 1];
    return NextResponse.json({
      ok: true,
      threads: rows.map((r) => ({
        ...toThreadView(r, me, r.closed),
        unreadCount: unread.get(r.id.toLowerCase())?.unreadCount ?? 0,
        ...(notifications ? {
          notificationKeys: unread.get(r.id.toLowerCase())?.notificationKeys ?? [],
          lastUnread: unread.get(r.id.toLowerCase())?.lastUnread,
        } : {}),
        counterpartName: names.get(counterpartId(r, me))?.name ?? "등록 업체",
        counterpartPhone: names.get(counterpartId(r, me))?.phone ?? null,
        ...(match?.has(r.id) ? listMatchData(match.get(r.id)!) : {}),
      })),
      nextCursor: page.hasMore && last ? formatListCursor(last.closed, last.last_message_at, last.id) : null,
    });
  } catch {
    return NextResponse.json({ ok: false, message: "문의 목록을 불러오지 못했습니다." }, { status: 500 });
  }
}

export const GET = withApiErrorLog(__GET_handler, trialLogOptions);
export const POST = withApiErrorLog(__POST_handler);
