import { adminArchiveDates, adminArchivePage, adminArchiveSource, adminBatches, adminRange, adminTextFilter } from "@/lib/adminPagination";
import { NextResponse } from "next/server";
import {
  requireAdminSession,
  requireSuper,
} from "@/lib/adminAuth";
import { writeAuditLog } from "@/lib/workspaceServer";
import { withApiErrorLog } from "@/lib/appErrorLog";

const TABLES = {
  customers: "customers",
  properties: "listed_properties",
  schedules: "schedules",
} as const;

async function __GET_handler(request: Request) {
  const auth = await requireAdminSession(request);
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, message: auth.message },
      { status: auth.status }
    );
  }

  const url = new URL(request.url);
  const type = (url.searchParams.get("type") ??
    "customers") as keyof typeof TABLES;
  const userId = (url.searchParams.get("userId") ?? "").trim();
  if (!Object.hasOwn(TABLES, type)) {
    return NextResponse.json({ ok: false, message: "삭제 종류를 확인해 주세요." }, { status: 400 });
  }
  const dates = adminArchiveDates(url);
  if (!dates) return NextResponse.json({ ok: false, message: "기간을 확인해 주세요." }, { status: 400 });
  const { limit, offset } = adminRange(url, 50);
  const table = TABLES[type];
  const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
  const canReveal = auth.session.role === "super";

  try {
    const owners = new Set<string>();
    if (q) {
      const filter = adminTextFilter(["username", "shop_name", "display_name", "phone"], q);
      for await (const profile of adminBatches((start, end, first) =>
        auth.admin.from("profiles").select("id", first ? { count: "exact" } : {})
          .or(filter).order("id").range(start, end))) {
        owners.add(profile.id);
      }
    }

    type Item = {
      id: string; user_id: string; deleted_at: string; created_by_name: string | null;
      payload: Record<string, unknown> | null;
    };
    type Log = { id: number; owner_user_id: string; entity_id: string; deleted_at: string };
    const titleOf = (row: Item) => {
      const p = row.payload ?? {};
      if (type === "customers") return String(p.name ?? row.id);
      if (type === "schedules") return String(p.guestName || p.customerId || row.id);
      const room = String(p.roomNo ?? "").trim();
      return String(p.address ?? row.id) + (room ? " " + (canReveal ? room : "•••") : "");
    };

    // 각 원본의 기본키로 순서를 고정한다. 소유자 일치와 본문 일치는 한 행으로 센다.
    const needed = offset + limit;
    const [items, logs] = await Promise.all([
      adminArchiveSource<Item>((start, end, first) => {
        let query = auth.admin.from(table)
          .select("id,user_id,created_by_name,deleted_at,payload", first ? { count: "exact" } : {})
          .not("deleted_at", "is", null)
          .order("deleted_at", { ascending: false }).order("user_id").order("id");
        if (userId) query = query.eq("user_id", userId);
        if (dates.startIso) query = query.gte("deleted_at", dates.startIso);
        if (dates.untilIso) query = query.lt("deleted_at", dates.untilIso);
        return query.range(start, end);
      }, needed, q ? row => {
        const p = row.payload ?? {};
        return owners.has(row.user_id) || [titleOf(row), row.created_by_name, p.phone, p.tenantPhone,
          p.landlordPhone, p.address, p.guestName, p.name].filter(Boolean).join(" ").toLowerCase().includes(q);
      } : undefined),
      adminArchiveSource<Log>((start, end, first) => {
        let query = auth.admin.from("permanent_entity_delete_logs")
          .select("id,entity_id,owner_user_id,deleted_at", first ? { count: "exact" } : {})
          .eq("entity_table", table).order("deleted_at", { ascending: false }).order("id");
        if (userId) query = query.eq("owner_user_id", userId);
        if (dates.startIso) query = query.gte("deleted_at", dates.startIso);
        if (dates.untilIso) query = query.lt("deleted_at", dates.untilIso);
        return query.range(start, end);
      }, needed, q ? row => owners.has(row.owner_user_id) || row.entity_id.toLowerCase().includes(q) : undefined),
    ]);
    const page = adminArchivePage(items, logs, offset, limit);
    const ids = [...new Set(page.rows.map(row => "user_id" in row ? row.user_id : row.owner_user_id))];
    const profiles = new Map<string, { username: string; name: string; shopName: string; phone: string }>();
    if (ids.length) {
      const { data, error } = await auth.admin.from("profiles")
        .select("id,username,display_name,shop_name,phone").in("id", ids);
      if (error) throw new Error(error.message);
      for (const p of data ?? []) {
        profiles.set(p.id, {
          username: p.username ?? "", name: p.display_name ?? "", shopName: p.shop_name ?? "",
          phone: !p.phone ? "-" : canReveal ? p.phone : "•••-••••-••••",
        });
      }
    }

    const rows = page.rows.map(row => {
      const at = Date.parse(row.deleted_at);
      const ageDays = Number.isFinite(at) ? Math.floor((Date.now() - at) / 86400000) : null;
      if ("owner_user_id" in row) {
        const profile = profiles.get(row.owner_user_id);
        return {
          kind: "permanent", restorable: false, id: row.entity_id, user_id: row.owner_user_id,
          created_by_name: null, deleted_at: row.deleted_at, title: "영구삭제됨 (복원 불가)",
          ageDays, within30Days: false, logId: String(row.id),
          owner: profile ? { username: profile.username, name: "", shopName: "", phone: "-" } : null,
        };
      }
      return {
        ...row, kind: "soft", restorable: true, title: titleOf(row), ageDays,
        within30Days: ageDays == null || ageDays <= 30,
        payload: canReveal ? row.payload ?? {} : undefined, owner: profiles.get(row.user_id) ?? null,
      };
    });
    return NextResponse.json({ ok: true, q, limit, offset, total: page.total, rows });
  } catch (e) {
    return NextResponse.json(
      {
        ok: false,
        message: e instanceof Error ? e.message : "삭제 목록 조회 실패",
      },
      { status: 500 }
    );
  }
}

/** 슈퍼만: 원래 계정 또는 다른 계정으로 복원 */
async function __POST_handler(request: Request) {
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
    const body = (await request.json()) as {
      type?: keyof typeof TABLES;
      id?: string;
      fromUserId?: string;
      toUsername?: string;
      toUserId?: string;
    };
    const extra = body as { kind?: string; logId?: unknown };
    if (extra.kind === "permanent" || extra.logId !== undefined) {
      return NextResponse.json(
        { ok: false, message: "영구삭제된 항목은 복원할 수 없습니다." },
        { status: 400 }
      );
    }
    const type = body.type ?? "customers";
    const table = TABLES[type];
    const id = (body.id ?? "").trim();
    const fromUserId = (body.fromUserId ?? "").trim();
    if (!table || !id || !fromUserId) {
      return NextResponse.json(
        { ok: false, message: "type, id, fromUserId 가 필요합니다." },
        { status: 400 }
      );
    }

    let toUserId = (body.toUserId ?? "").trim();
    const toUsername = (body.toUsername ?? "").trim().toLowerCase();
    if (!toUserId && toUsername) {
      const { data: profile } = await auth.admin
        .from("profiles")
        .select("id")
        .eq("username", toUsername)
        .maybeSingle();
      toUserId = String(profile?.id ?? "");
    }
    if (!toUserId) toUserId = fromUserId;

    const { data: targetProfile } = await auth.admin
      .from("profiles")
      .select("id, username, display_name, shop_name")
      .eq("id", toUserId)
      .maybeSingle();
    if (!targetProfile) {
      return NextResponse.json(
        { ok: false, message: "복원 대상 계정을 찾을 수 없습니다." },
        { status: 404 }
      );
    }

    const { data: row } = await auth.admin
      .from(table)
      .select("id, user_id, workspace_id, payload, deleted_at")
      .eq("user_id", fromUserId)
      .eq("id", id)
      .maybeSingle();
    if (!row || !row.deleted_at) {
      return NextResponse.json(
        { ok: false, message: "삭제된 항목을 찾을 수 없습니다." },
        { status: 404 }
      );
    }

    const now = new Date().toISOString();
    const ownerName =
      String(targetProfile.display_name || "").trim() ||
      String(targetProfile.shop_name || "").trim() ||
      String(targetProfile.username || "").trim();

    if (toUserId === fromUserId) {
      const { error } = await auth.admin
        .from(table)
        .update({
          deleted_at: null,
          deleted_by: null,
          updated_at: now,
        })
        .eq("user_id", fromUserId)
        .eq("id", id);
      if (error) {
        return NextResponse.json(
          { ok: false, message: error.message },
          { status: 500 }
        );
      }
    } else {
      const payload = {
        ...((row.payload as Record<string, unknown>) ?? {}),
        id,
        createdBy: toUserId,
        updatedAt: now,
      };
      const { error } = await auth.admin
        .from(table)
        .update({
          user_id: toUserId,
          created_by: toUserId,
          created_by_name: ownerName,
          workspace_id: null,
          workspace_shared: false,
          deleted_at: null,
          deleted_by: null,
          payload,
          updated_at: now,
        })
        .eq("user_id", fromUserId)
        .eq("id", id);
      if (error) {
        return NextResponse.json(
          { ok: false, message: error.message },
          { status: 500 }
        );
      }
    }

    await writeAuditLog(auth.admin, {
      workspaceId: (row.workspace_id as string | null) ?? null,
      actorName: `${auth.session.title}:${auth.session.displayName}`,
      action: "admin_restore_entity",
      entityType: type,
      entityId: id,
      detail: {
        fromUserId,
        toUserId,
        toUsername: targetProfile.username,
      },
    });

    return NextResponse.json({ ok: true, toUserId });
  } catch (e) {
    return NextResponse.json(
      {
        ok: false,
        message: e instanceof Error ? e.message : "복원 실패",
      },
      { status: 500 }
    );
  }
}

export const GET = withApiErrorLog(__GET_handler);
export const POST = withApiErrorLog(__POST_handler);
