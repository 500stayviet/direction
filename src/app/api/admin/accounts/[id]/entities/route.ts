import { adminBatches, adminFilteredPage, adminRange } from "@/lib/adminPagination";
import { NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/adminAuth";
import { withApiErrorLog } from "@/lib/appErrorLog";

type Params = { params: Promise<{ id: string }> };

const TABLES = {
  customers: "customers",
  properties: "listed_properties",
  schedules: "schedules",
} as const;

/** 계정별 고객·매물·네비 전체 조회 (검색·활성/삭제) */
async function __GET_handler(request: Request, { params }: Params) {
  const auth = await requireAdminSession(request);
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, message: auth.message },
      { status: auth.status }
    );
  }

  const { id } = await params;
  const userId = (id ?? "").trim();
  if (!userId) {
    return NextResponse.json(
      { ok: false, message: "계정 id가 필요합니다." },
      { status: 400 }
    );
  }

  const url = new URL(request.url);
  const type = (url.searchParams.get("type") ??
    "customers") as keyof typeof TABLES;
  const scope = (url.searchParams.get("scope") ?? "active") as
    | "active"
    | "deleted"
    | "all";
  const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
  const { limit, offset } = adminRange(url, 80, 200);
  const table = TABLES[type];
  if (!Object.hasOwn(TABLES, type) || !["active", "deleted", "all"].includes(scope)) {
    return NextResponse.json(
      { ok: false, message: "자료 유형이나 범위가 올바르지 않습니다." },
      { status: 400 }
    );
  }

  try {
    const maskPhone = (phone: string) => (phone ? "•••-••••-••••" : "-");
    const maskRoomNo = (roomNo: string) => (roomNo ? "•••" : "");

    const read = (start: number, end: number, first: boolean) => {
      let query = auth.admin
        .from(table)
        .select(
          "id, payload, deleted_at, workspace_shared, updated_at, created_by_name",
          first ? { count: "exact" } : {}
        )
        .eq("user_id", userId)
        .order("updated_at", { ascending: false })
        .order("id", { ascending: false })
        .range(start, end);
      if (scope === "active") query = query.is("deleted_at", null);
      if (scope === "deleted") query = query.not("deleted_at", "is", null);
      return query;
    };

    // 슈퍼를 포함하여 목록에서 볼 수 있는 값만 검색한다.
    type Row = NonNullable<Awaited<ReturnType<typeof read>>["data"]>[number];
    const display = (row: Row) => {
      const p = (row.payload ?? {}) as Record<string, unknown>;
      const deleted = Boolean(row.deleted_at);
      const shared = Boolean(row.workspace_shared);

      if (type === "customers") {
        const phone = String(p.phone ?? "");
        return {
          id: row.id,
          title: String(p.name ?? row.id),
          subtitle: [
            String(p.roomType || p.dealType || "").trim(),
            maskPhone(phone),
          ]
            .filter(Boolean)
            .join(" · "),
          shared,
          deleted,
          updatedAt: row.updated_at,
        };
      }

      if (type === "properties") {
        const address = String(p.address ?? "-");
        const roomNo = String(p.roomNo ?? "");
        return {
          id: row.id,
          title: address,
          subtitle: [
            String(p.propertyType || p.dealType || "").trim(),
            roomNo ? `${maskRoomNo(roomNo)}호` : "",
          ]
            .filter(Boolean)
            .join(" · "),
          shared,
          deleted,
          updatedAt: row.updated_at,
        };
      }

      const guest = String(
        p.guestName || p.customerName || p.customerId || row.id
      );
      const when = String(p.visitDate || p.date || p.appointmentAt || "").trim();
      return {
        id: row.id,
        title: guest,
        subtitle: [when, String(p.createdByName || row.created_by_name || "")]
          .filter(Boolean)
          .join(" · "),
        shared,
        deleted,
        updatedAt: row.updated_at,
      };
    };

    if (q) {
      async function* candidates() {
        for await (const row of adminBatches(read)) yield display(row);
      }
      const page = await adminFilteredPage(candidates(), { offset, limit },
        r => `${r.title} ${r.subtitle}`.toLowerCase().includes(q));
      return NextResponse.json({ ok: true, type, scope, offset, limit, ...page });
    }

    const { data, count, error } = await read(offset, offset + limit - 1, true);
    if (error) throw new Error(error.message);
    const rows = (data ?? []).map(display);
    const total = count ?? rows.length;
    return NextResponse.json({
      ok: true, type, scope, offset, limit, total, hasMore: offset + rows.length < total, rows,
    });
  } catch (e) {
    return NextResponse.json(
      {
        ok: false,
        message: e instanceof Error ? e.message : "목록 조회 실패",
      },
      { status: 500 }
    );
  }
}

export const GET = withApiErrorLog(__GET_handler);
