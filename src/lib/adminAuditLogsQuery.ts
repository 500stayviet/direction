import { adminDateRange, adminTextFilter } from "./adminPagination";
import type { createAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createAdminClient>;

export const parseAuditLogDateRange = adminDateRange;

export type AuditLogRow = {
  id: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  detail: Record<string, unknown>;
  createdAt: string;
};

export async function fetchAdminAuditLogs(
  admin: Admin,
  input: {
    q?: string;
    from?: string;
    to?: string;
    limit: number;
    offset?: number;
  }
): Promise<{ rows: AuditLogRow[]; total: number; error?: string }> {
  const filter = adminTextFilter(["actor_name", "action", "entity_id"], input.q ?? "");
  const range = parseAuditLogDateRange(input.from ?? "", input.to ?? "");
  if ((input.from || input.to) && !range) {
    return { rows: [], total: 0, error: "기간이 올바르지 않습니다." };
  }

  // 목록과 CSV에 같은 정렬·필터를 쓰고 DB 응답 상한과 무관하게 요청한 범위까지 읽는다.
  const rows: AuditLogRow[] = [];
  const offset = input.offset ?? 0;
  let total = 0;
  do {
    const start = offset + rows.length;
    const size = Math.min(1000, input.limit - rows.length);
    let query = admin.from("audit_logs")
      .select("id, actor_name, action, entity_type, entity_id, detail, created_at",
        rows.length ? {} : { count: "exact" })
      .like("action", "admin_%")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(start, start + size - 1);
    if (range) query = query.gte("created_at", range.startIso).lt("created_at", range.untilIso);
    if (filter) query = query.or(filter);

    const { data, error, count } = await query;
    if (error || (!rows.length && count == null)) {
      return { rows: [], total: 0, error: error?.message ?? "건수 조회 실패" };
    }
    if (!rows.length) total = count ?? 0;
    if (!data.length && start < total) {
      return { rows: [], total: 0, error: "기록이 변경되었습니다. 다시 조회해 주세요." };
    }
    for (const row of data) {
      rows.push({
        id: row.id, actorName: row.actor_name, action: row.action,
        entityType: row.entity_type, entityId: row.entity_id,
        detail: row.detail ?? {}, createdAt: row.created_at,
      });
    }
  } while (rows.length < input.limit && offset + rows.length < total);

  if (new Set(rows.map(row => row.id)).size !== rows.length) {
    return { rows: [], total: 0, error: "기록이 변경되었습니다. 다시 조회해 주세요." };
  }
  return { rows, total };
}

export function auditLogsToCsv(rows: AuditLogRow[]): string {
  const header = ["시각", "관리자", "행동", "대상유형", "대상ID", "상세"];
  const lines = [
    header.join(","),
    ...rows.map((row) =>
      [
        csvCell(row.createdAt),
        csvCell(row.actorName),
        csvCell(row.action),
        csvCell(row.entityType),
        csvCell(row.entityId),
        csvCell(JSON.stringify(row.detail)),
      ].join(",")
    ),
  ];
  return `\uFEFF${lines.join("\r\n")}`;
}

function csvCell(value: string): string {
  const v = value ?? "";
  if (/[",\n\r]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
}
