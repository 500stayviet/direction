import { adminDateRange, adminExactCount, adminRange, adminTextFilter, validAdminSince } from "@/lib/adminPagination";
import { NextResponse } from "next/server";
import {
  requireAdminSession,
  requireSuper,
} from "@/lib/adminAuth";
import { withApiErrorLog } from "@/lib/appErrorLog";
import { writeAdminAudit } from "@/lib/adminAudit";

/** 슈퍼: API 에러 로그 (Cursor 복붙용 report_text 포함) */
async function getHandler(request: Request) {
  const auth = await requireAdminSession(request);
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, message: auth.message },
      { status: auth.status }
    );
  }
  const superOk = requireSuper(auth.session);
  if (!superOk.ok) {
    return NextResponse.json(
      { ok: false, message: superOk.message },
      { status: superOk.status }
    );
  }

  const url = new URL(request.url);
  const params = url.searchParams;
  const id = params.get("id")?.trim();
  const status = params.get("status") || "all";
  const q = (params.get("q") ?? "").trim();
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const range = adminDateRange(from, to);
  const since = validAdminSince(params.get("since"));
  const { offset, limit } = adminRange(url, 40, 100);
  if (!/^(all|4xx|5xx|[45]\d{2})$/.test(status) ||
      ((from || to) && !range) || (params.get("since") && !since)) {
    return NextResponse.json({ ok: false, message: "상태와 기간을 확인해 주세요." }, { status: 400 });
  }

  try {
    const table = () => auth.admin.from("app_error_logs");
    if (id) {
      const { data, error } = await table()
        .select("id, body_preview, stack, report_text, ip, user_agent")
        .eq("id", id).maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return NextResponse.json({ ok: false, message: "기록이 없습니다." }, { status: 404 });
      return NextResponse.json({ ok: true, detail: {
        id: String(data.id), bodyPreview: data.body_preview ?? "", stack: data.stack ?? "",
        reportText: data.report_text ?? "", ip: data.ip ?? "", userAgent: data.user_agent ?? "",
      } });
    }

    const countOnly = params.get("count") === "1";
    let query = table().select("id, created_at, status, method, path, message",
      { count: "exact", head: countOnly });
    if (status === "4xx") query = query.gte("status", 400).lt("status", 500);
    else if (status === "5xx") query = query.gte("status", 500).lt("status", 600);
    else if (status !== "all") query = query.eq("status", Number(status));
    if (since) query = query.gt("created_at", since);
    if (range) query = query.gte("created_at", range.startIso).lt("created_at", range.untilIso);
    const filter = adminTextFilter(["path", "message", "report_text"], q);
    if (filter) query = query.or(filter);
    if (countOnly) {
      return NextResponse.json({ ok: true, count: await adminExactCount(query), since, status });
    }

    // 메뉴 배지는 화면의 검색 조건과 무관하게 마지막 확인 이후 5xx만 센다.
    const badgeSince = validAdminSince(params.get("badgeSince"));
    const badge = table().select("id", { count: "exact", head: true }).gte("status", 500).lt("status", 600);
    const [{ data, error, count }, errorCount] = await Promise.all([
      query.order("created_at", { ascending: false }).order("id", { ascending: false })
        .range(offset, offset + limit - 1),
      params.has("badgeSince")
        ? adminExactCount(badgeSince ? badge.gt("created_at", badgeSince) : badge)
        : undefined,
    ]);
    if (error || count == null) throw new Error(error?.message ?? "건수 조회 실패");
    const rows = (data ?? []).map(row => ({
      id: String(row.id), createdAt: row.created_at, status: row.status,
      method: row.method ?? "", path: row.path ?? "", message: row.message ?? "",
    }));
    return NextResponse.json({
      ok: true, q, status, total: count, offset, limit, rows, errorCount, hasMore: offset + rows.length < count,
    });
  } catch (e) {
    return NextResponse.json(
      {
        ok: false,
        message: e instanceof Error ? e.message : "에러 로그 조회 실패",
      },
      { status: 500 }
    );
  }
}

export const GET = withApiErrorLog(getHandler);

/** 슈퍼: API 에러 로그 전체 또는 필터(4xx/5xx) 삭제 */
async function deleteHandler(request: Request) {
  const auth = await requireAdminSession(request);
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, message: auth.message },
      { status: auth.status }
    );
  }
  const superOk = requireSuper(auth.session);
  if (!superOk.ok) {
    return NextResponse.json(
      { ok: false, message: superOk.message },
      { status: superOk.status }
    );
  }

  const url = new URL(request.url);
  const statusFilter = (url.searchParams.get("status") ?? "").trim();

  if (!["", "all", "4xx", "5xx"].includes(statusFilter)) {
    return NextResponse.json({ ok: false, message: "상태를 확인해 주세요." }, { status: 400 });
  }
  try {
    let countQuery = auth.admin
      .from("app_error_logs")
      .select("id", { count: "exact", head: true });
    let deleteQuery = auth.admin.from("app_error_logs").delete();

    if (statusFilter === "4xx") {
      countQuery = countQuery.gte("status", 400).lt("status", 500);
      deleteQuery = deleteQuery.gte("status", 400).lt("status", 500);
    } else if (statusFilter === "5xx") {
      countQuery = countQuery.gte("status", 500).lt("status", 600);
      deleteQuery = deleteQuery.gte("status", 500).lt("status", 600);
    }

    const { count, error: countErr } = await countQuery;
    if (countErr) {
      return NextResponse.json(
        { ok: false, message: countErr.message },
        { status: 500 }
      );
    }

    const { error: delErr } = await deleteQuery.gte(
      "created_at",
      "1970-01-01T00:00:00Z"
    );
    if (delErr) {
      return NextResponse.json(
        { ok: false, message: delErr.message },
        { status: 500 }
      );
    }

    await writeAdminAudit(auth.admin, auth.session, {
      action: "admin_error_logs_clear",
      entityType: "app_error_logs",
      detail: { count: count ?? 0, status: statusFilter || "all" },
    });

    return NextResponse.json({
      ok: true,
      count: count ?? 0,
      status: statusFilter || "all",
    });
  } catch (e) {
    return NextResponse.json(
      {
        ok: false,
        message: e instanceof Error ? e.message : "에러 로그 정리 실패",
      },
      { status: 500 }
    );
  }
}

export const DELETE = withApiErrorLog(deleteHandler);
