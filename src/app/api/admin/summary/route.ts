import { NextResponse } from "next/server";
import { adminTeamPage, validAdminSince } from "@/lib/adminPagination";
import { requireAdminSession } from "@/lib/adminAuth";
import { withApiErrorLog } from "@/lib/appErrorLog";

/** Asia/Seoul 기준 오늘 0시 (UTC ISO) */
function startOfTodayKstIso(): string {
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  return new Date(`${day}T00:00:00+09:00`).toISOString();
}

async function __GET_handler(request: Request) {
  const auth = await requireAdminSession(request);
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, message: auth.message },
      { status: auth.status }
    );
  }

  try {
    const sinceIso = startOfTodayKstIso();

    const params = new URL(request.url).searchParams;
    const compact = params.get("view") === "overview";
    const since = validAdminSince(params.get("since"));
    const count = (table: string) =>
      auth.admin.from(table).select("*", { count: "exact", head: true });
    const active = (table: string) => count(table).is("deleted_at", null);
    const deleted = (table: string) => count(table).not("deleted_at", "is", null);
    const extra = compact ? {} : {
      workspaces: count("workspaces"),
      customersActive: active("customers"),
      customersDeleted: deleted("customers"),
      propertiesDeleted: deleted("listed_properties"),
      schedulesActive: active("schedules"),
      schedulesDeleted: deleted("schedules"),
      deletedAccounts: count("deleted_accounts"),
    };
    const queries = {
      profiles: count("profiles"),
      propertiesActive: active("listed_properties"),
      todaySignups: count("profiles").gte("created_at", sinceIso),
      todayVisitors: count("profiles").gte("last_seen_at", sinceIso),
      ...extra,
    };
    const badge = async () => {
      if (!compact || auth.session.role !== "super") return undefined;
      let query = count("app_error_logs").gte("status", 500).lt("status", 600);
      if (since) query = query.gt("created_at", since);
      const result = await query;
      return result.error ? undefined : result.count ?? 0;
    };
    const [entries, errorCount, teams] = await Promise.all([
      Promise.all(Object.entries(queries).map(async ([key, query]) => {
        const result = await query;
        if (result.error || result.count == null) throw new Error("요약을 확인할 수 없습니다.");
        return [key, result.count] as const;
      })),
      badge(),
      adminTeamPage(auth.admin, { limit: 0, offset: 0 }),
    ]);
    return NextResponse.json({
      ok: true, session: auth.session, summary: { ...Object.fromEntries(entries), teamCount: teams.total }, errorCount,
    });
  } catch (e) {
    return NextResponse.json(
      {
        ok: false,
        message: e instanceof Error ? e.message : "관리자 조회 실패",
      },
      { status: 500 }
    );
  }
}

export const GET = withApiErrorLog(__GET_handler);
