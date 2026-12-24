import { NextResponse } from "next/server";
import { requireAdminSession, requireSuper } from "@/lib/adminAuth";
import { withApiErrorLog } from "@/lib/appErrorLog";
import { lastDays, summarizeStats, type StatRow } from "@/lib/aiAssistantStatsView";

/** 슈퍼: AI 비서 사용 통계(날짜별 건수만). days=7|30 */
async function getHandler(request: Request) {
  const auth = await requireAdminSession(request);
  if (!auth.ok) return NextResponse.json({ ok: false, message: auth.message }, { status: auth.status });
  const superOk = requireSuper(auth.session);
  if (!superOk.ok) return NextResponse.json({ ok: false, message: superOk.message }, { status: superOk.status });

  const daysParam = new URL(request.url).searchParams.get("days") ?? "7";
  if (daysParam !== "7" && daysParam !== "30") {
    return NextResponse.json({ ok: false, message: "기간은 7일 또는 30일만 고를 수 있습니다." }, { status: 400 });
  }
  const n = Number(daysParam);
  // 한국 시간 기준 오늘
  const today = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
  const days = lastDays(today, n);
  const { data, error } = await auth.admin
    .from("ai_assistant_daily_stats")
    .select("day, event, count")
    .gte("day", days[0]!)
    .lte("day", days[days.length - 1]!)
    .limit(n * 20);
  if (error) {
    return NextResponse.json({ ok: false, message: "통계를 불러오지 못했습니다. 통계 표(053)가 적용됐는지 확인해 주세요." }, { status: 500 });
  }
  return NextResponse.json({ ok: true, ...summarizeStats((data ?? []) as StatRow[], days) });
}

export const GET = withApiErrorLog(getHandler);
