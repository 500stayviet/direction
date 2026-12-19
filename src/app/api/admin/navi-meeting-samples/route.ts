import { adminExactCount, adminRange, adminSampleStatus, countSampleProperties } from "@/lib/adminPagination";
import { NextResponse } from "next/server";
import { requireAdminSession, requireSuper } from "@/lib/adminAuth";
import { withApiErrorLog } from "@/lib/appErrorLog";
import type {
  NaviMeetingSampleRow,
} from "@/lib/naviMeetingSampleExport";
import type { NaviMeetingSampleStatus } from "@/lib/naviMeetingSampleCollect";
import type { NaviMeetingRawPayload } from "@/lib/naviMeetingSampleCollect";
import type { NaviMeetingParsedPayload } from "@/lib/naviMeetingSampleCollect";

function mapRow(row: Record<string, unknown>): NaviMeetingSampleRow {
  return {
    id: String(row.id),
    scheduleId: String(row.schedule_id ?? ""),
    rawPayload: (row.raw_payload ?? {}) as NaviMeetingRawPayload,
    parsed: (row.parsed ?? {}) as NaviMeetingParsedPayload,
    missingFields: Array.isArray(row.missing_fields)
      ? row.missing_fields.map(String)
      : [],
    status: row.status as NaviMeetingSampleStatus,
    createdAt: String(row.created_at),
    exportedAt: row.exported_at ? String(row.exported_at) : null,
    reviewedAt: row.reviewed_at ? String(row.reviewed_at) : null,
  };
}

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

  try {
    const url = new URL(request.url);
    const status = adminSampleStatus(url.searchParams.get("status"));
    if (!status) {
      return NextResponse.json({ ok: false, message: "상태가 올바르지 않습니다." }, { status: 400 });
    }
    const { offset, limit } = adminRange(url, 20, 500);
    const table = () => auth.admin.from("navi_meeting_parse_samples");
    const count = () => table().select("id", { count: "exact", head: true });
    const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();
    let query = table()
      .select("schedule_id, raw_payload, id, parsed, missing_fields, status, created_at, exported_at, reviewed_at", { count: "exact" })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + limit - 1);
    if (status !== "all") query = query.eq("status", status);

    // 상태별 건수는 필터와 무관한 전체 통계이자 해당 목록의 정확한 건수다.
    const [result, all, fresh, exported, weekCount, propertyCount] =
      await Promise.all([
        query,
        status === "all" ? null : adminExactCount(count()),
        status === "new" ? null : adminExactCount(count().eq("status", "new")),
        status === "exported" ? null : adminExactCount(count().eq("status", "exported")),
        adminExactCount(count().gte("created_at", weekAgo)),
        countSampleProperties(index =>
          adminExactCount(count().not(`raw_payload->properties->${index}`, "is", null))
        ),
      ]);
    if (result.error) throw new Error(result.error.message);
    if (result.count == null) throw new Error("건수 조회 실패");
    const samples = result.data.map(row => mapRow(row));
    const total = result.count;
    const newCount = fresh ?? total;
    const exportedCount = exported ?? total;
    // 스키마가 허용하는 상태는 세 종류, 수집 경로는 메시지와 사진 두 종류다.
    const stats = {
      total: all ?? total, newCount, exportedCount,
      reviewedCount: (all ?? total) - newCount - exportedCount, weekCount,
      scheduleCount: all ?? total, propertyCount,
    };
    return NextResponse.json({
      ok: true, stats, samples, total, limit, offset, hasMore: offset + samples.length < total,
    });
  } catch (e) {
    return NextResponse.json(
      {
        ok: false,
        message: e instanceof Error ? e.message : "샘플 조회 실패",
      },
      { status: 500 }
    );
  }
}

export const GET = withApiErrorLog(__GET_handler);
