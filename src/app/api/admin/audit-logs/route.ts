import { NextResponse } from "next/server";
import {
  requireAdminSession,
  requireSuper,
} from "@/lib/adminAuth";
import { adminDateRange, adminRange } from "@/lib/adminPagination";
import { fetchAdminAuditLogs } from "@/lib/adminAuditLogsQuery";
import { withApiErrorLog } from "@/lib/appErrorLog";

/** 슈퍼: 관리자·운영 감사 로그 조회 */
async function __GET_handler(request: Request) {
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
  const rawQ = (url.searchParams.get("q") ?? "").trim();
  const from = (url.searchParams.get("from") ?? "").trim();
  const to = (url.searchParams.get("to") ?? "").trim();
  if ((from || to) && !adminDateRange(from, to)) {
    return NextResponse.json({ ok: false, message: "조회 기간을 확인해 주세요." }, { status: 400 });
  }
  const { limit, offset } = adminRange(url, 30, 100);

  try {
    const { rows, total, error } = await fetchAdminAuditLogs(auth.admin, {
      q: rawQ,
      from: from || undefined,
      to: to || undefined,
      limit, offset,
    });
    if (error) {
      return NextResponse.json(
        { ok: false, message: error },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      q: rawQ,
      from: from || null,
      to: to || null,
      total, limit, offset, hasMore: offset + rows.length < total,
      rows,
    });
  } catch (e) {
    return NextResponse.json(
      {
        ok: false,
        message: e instanceof Error ? e.message : "로그 조회 실패",
      },
      { status: 500 }
    );
  }
}

export const GET = withApiErrorLog(__GET_handler);
