import { visitExpiryMs } from "@/lib/date";
import type { createAdminClient } from "@/lib/supabase/admin";
import { canEnterMatchPool } from "@/lib/matchPoolEligibility";
import type { ForeignSharedEntity } from "@/lib/serverShareAlertScan";
import type { Customer, ListedProperty } from "@/lib/types";

type Admin = ReturnType<typeof createAdminClient>;

type RowMeta = {
  id: string;
  user_id: string;
  workspace_id: string | null;
  created_by: string | null;
  created_by_name: string;
  deleted_at: string | null;
  workspace_shared?: boolean;
  /** 038(고객)·040(매물) 공유 세대 */
  workspace_share_generation?: number | string | null;
  payload: unknown;
};

/** bigint 는 문자열로 올 수 있다 — 숫자가 아니면 0 */
export function parseShareGeneration(v: unknown): number {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function enrichCustomer(row: RowMeta): Customer {
  const payload = row.payload as Customer;
  return {
    ...payload,
    createdBy: row.created_by || payload.createdBy,
    createdByName: row.created_by_name || payload.createdByName || "",
    workspaceId: row.workspace_id || payload.workspaceId,
    workspaceShared: row.workspace_shared ?? payload.workspaceShared ?? false,
    workspaceShareGeneration: parseShareGeneration(row.workspace_share_generation),
    ownerUserId: row.user_id,
  };
}

function enrichProperty(row: RowMeta): ListedProperty {
  const payload = row.payload as ListedProperty;
  return {
    ...payload,
    createdBy: row.created_by || payload.createdBy,
    createdByName: row.created_by_name || payload.createdByName || "",
    workspaceId: row.workspace_id || payload.workspaceId,
    workspaceShared: row.workspace_shared ?? payload.workspaceShared ?? false,
    workspaceShareGeneration: parseShareGeneration(row.workspace_share_generation),
    ownerUserId: row.user_id,
  };
}

async function getWorkspaceId(admin: Admin, userId: string): Promise<string | null> {
  const { data } = await admin
    .from("workspace_members")
    .select("workspace_id")
    .eq("user_id", userId)
    .maybeSingle();
  return (data?.workspace_id as string | undefined) ?? null;
}

export async function loadWorkspaceMemberIds(
  admin: Admin,
  workspaceId: string
): Promise<string[]> {
  const query = () => admin.from("workspace_members").select("user_id", { count: "exact" })
    .eq("workspace_id", workspaceId);
  const data = await completeRows(query(), start => query().order("user_id").range(start, start + 499));
  return [...new Set(data.map(row => row.user_id as string))];
}

async function listTable<T>(
  admin: Admin,
  table: "customers" | "listed_properties",
  userId: string,
  mapRow: (row: RowMeta) => T
): Promise<T[]> {
  const workspaceId = await getWorkspaceId(admin, userId);
  const selectCols =
    "id, user_id, workspace_id, created_by, created_by_name, deleted_at, workspace_shared, workspace_share_generation, payload";

  const { data: own, error } = await admin
    .from(table)
    .select(selectCols)
    .eq("user_id", userId)
    .is("deleted_at", null);

  if (error || !own) return [];

  const byId = new Map<string, RowMeta>();
  for (const row of own as unknown as RowMeta[]) {
    byId.set(row.id, row);
  }

  if (workspaceId) {
    const { data: shared } = await admin
      .from(table)
      .select(selectCols)
      .eq("workspace_id", workspaceId)
      .eq("workspace_shared", true)
      .is("deleted_at", null);
    if (shared) {
      for (const row of shared as unknown as RowMeta[]) {
        if (!byId.has(row.id)) byId.set(row.id, row);
      }
    }
  }

  return [...byId.values()].map(mapRow);
}

/** 매칭 풀의 필수 DB 조회 실패 — 빈·부분 결과로 숨기지 않는다. */
export class MatchPoolLoadError extends Error {
  constructor(message = "매칭 풀을 불러오지 못했습니다.") {
    super(message);
    this.name = "MatchPoolLoadError";
  }
}

async function getWorkspaceIdStrict(
  admin: Admin,
  userId: string
): Promise<string | null> {
  const { data, error } = await admin
    .from("workspace_members")
    .select("workspace_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new MatchPoolLoadError();
  return (data?.workspace_id as string | undefined) ?? null;
}

export { canEnterMatchPool };

// PostgREST의 응답 제한보다 많은 경우 고정 순서로 다시 읽는다. 중간 변경·일부 응답은 보류한다.
export async function completeRows<T>(
  first: PromiseLike<{ data: T[] | null; error: unknown; count?: number | null }>,
  page: (start: number) => PromiseLike<{ data: T[] | null; error: unknown; count?: number | null }>
): Promise<T[]> {
  const { data, error, count } = await first;
  if (error || !data || count === null) throw new MatchPoolLoadError();
  if (count === undefined || count === data.length) return data;
  const rows: T[] = [];
  while (rows.length < count) {
    const next = await page(rows.length);
    if (next.error || next.count !== count || !next.data?.length) throw new MatchPoolLoadError();
    rows.push(...next.data);
  }
  if (rows.length !== count) throw new MatchPoolLoadError();
  return rows;
}

function scanRows(admin: Admin, table: "customers" | "listed_properties" | "schedules",
  columns: string, scope: { uid: string } | { workspace: string }) {
  const query = () => {
    const rows = admin.from(table).select(columns, { count: "exact" }).is("deleted_at", null);
    return "uid" in scope ? rows.eq("user_id", scope.uid)
      : rows.eq("workspace_id", scope.workspace).eq("workspace_shared", true);
  };
  return completeRows(query(), start => query().order("user_id").order("id").range(start, start + 499));
}

async function listTableAllWorkspace<T>(
  admin: Admin,
  table: "customers" | "listed_properties",
  userId: string,
  mapRow: (row: RowMeta) => T,
  strict = false
): Promise<T[]> {
  const workspaceId = strict
    ? await getWorkspaceIdStrict(admin, userId)
    : await getWorkspaceId(admin, userId);
  const selectCols =
    "id, user_id, workspace_id, created_by, created_by_name, deleted_at, workspace_shared, workspace_share_generation, payload";

  const own = strict ? await scanRows(admin, table, selectCols, { uid: userId })
    : (await admin.from(table).select(selectCols).eq("user_id", userId).is("deleted_at", null)).data;
  if (!own) return [];

  const byId = new Map<string, RowMeta>();
  for (const row of own as unknown as RowMeta[]) {
    byId.set(row.id, row);
  }

  if (workspaceId) {
    const workspaceRows = strict ? await scanRows(admin, table, selectCols, { workspace: workspaceId })
      : (await admin.from(table).select(selectCols).eq("workspace_id", workspaceId)
          .eq("workspace_shared", true).is("deleted_at", null)).data;
    if (workspaceRows) {
      for (const row of workspaceRows as unknown as RowMeta[]) {
        if (!byId.has(row.id)) byId.set(row.id, row);
      }
    }
  }

  return [...byId.values()]
    .filter((row) => canEnterMatchPool(row, userId))
    .map(mapRow);
}

export async function loadWorkspaceCustomersForUser(
  admin: Admin,
  userId: string
): Promise<Customer[]> {
  return listTable(admin, "customers", userId, enrichCustomer);
}

export async function loadWorkspacePropertiesForUser(
  admin: Admin,
  userId: string
): Promise<ListedProperty[]> {
  return listTable(admin, "listed_properties", userId, enrichProperty);
}

/** strict: 필수 조회 실패 시 MatchPoolLoadError — 빈·부분 응답으로 성공 처리하지 않는다(match-pool API). */
export async function loadMatchPoolCustomersForUser(
  admin: Admin,
  userId: string,
  options?: { strict?: boolean }
): Promise<Customer[]> {
  return listTableAllWorkspace(
    admin,
    "customers",
    userId,
    enrichCustomer,
    options?.strict
  );
}

export async function loadMatchPoolPropertiesForUser(
  admin: Admin,
  userId: string,
  options?: { strict?: boolean }
): Promise<ListedProperty[]> {
  return listTableAllWorkspace(
    admin,
    "listed_properties",
    userId,
    enrichProperty,
    options?.strict
  );
}

type SchedulePayload = {
  visitDate?: string;
  visitTime?: string;
  visitCompleted?: boolean;
  scheduleKind?: string;
  guestName?: string;
  customerName?: string;
};

function pushGeneration(value: RowMeta["workspace_share_generation"]): number | undefined {
  const n = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  return typeof n === "number" && Number.isSafeInteger(n) && n >= 0 ? n : undefined;
}

function scheduleDeadline(payload: SchedulePayload) {
  if (payload.visitCompleted) return 0;
  return payload.scheduleKind ? Infinity : visitExpiryMs(payload.visitDate, payload.visitTime);
}

async function listForeignSharedRows(
  admin: Admin,
  table: "customers" | "listed_properties" | "schedules",
  userId: string,
  workspaceId: string
): Promise<RowMeta[]> {
  const selectCols =
    "id, user_id, workspace_id, created_by, created_by_name, deleted_at, workspace_shared" +
    ", workspace_share_generation, payload";
  const data = await scanRows(admin, table, selectCols, { workspace: workspaceId });
  return (data as unknown as RowMeta[]).filter(
    (row) =>
      row.user_id !== userId &&
      row.created_by !== userId
  );
}

export async function loadForeignSharedEntitiesForUser(
  admin: Admin,
  userId: string
): Promise<ForeignSharedEntity[]> {
  const workspaceId = await getWorkspaceIdStrict(admin, userId);
  if (!workspaceId) return [];

  const [customers, properties, schedules] = await Promise.all([
    listForeignSharedRows(admin, "customers", userId, workspaceId),
    listForeignSharedRows(admin, "listed_properties", userId, workspaceId),
    listForeignSharedRows(admin, "schedules", userId, workspaceId),
  ]);

  const out: ForeignSharedEntity[] = [];

  for (const row of customers) {
    const payload = row.payload as Customer;
    out.push({
      id: row.id,
      ownerId: row.user_id,
      tab: "customers",
      label: payload.name?.trim() || "고객",
      generation: pushGeneration(row.workspace_share_generation),
    });
  }
  for (const row of properties) {
    const payload = row.payload as ListedProperty;
    out.push({
      id: row.id,
      ownerId: row.user_id,
      tab: "properties",
      label: payload.address?.trim() || payload.roomType?.trim() || "매물",
      generation: pushGeneration(row.workspace_share_generation),
    });
  }
  for (const row of schedules) {
    const payload = row.payload as SchedulePayload;
    out.push({
      id: row.id,
      ownerId: row.user_id,
      tab: "navi",
      expiresAt: scheduleDeadline(payload),
      generation: pushGeneration(row.workspace_share_generation),
      label:
        payload.guestName?.trim() ||
        payload.customerName?.trim() ||
        "방문 일정",
    });
  }

  return out;
}

export type AlertDispatchKind = "customer" | "property" | "schedule";

export type VerifiedDispatchTarget = {
  entityId: string;
  tab: "customers" | "properties" | "navi";
  /** 저장된 행에서 서버가 만든 표시 이름 — 요청 본문 값은 쓰지 않는다 */
  label: string;
  /** 저장된 행의 워크스페이스 (없으면 null = 본인에게만) */
  workspaceId: string | null;
  /** 저장된 행이 공유 ON 이고 요청자가 그 워크스페이스 구성원일 때만 true */
  workspaceShared: boolean;
  /** 저장된 행의 소유자(user_id)·등록자(created_by) — 공유 알림 수신자에서 제외한다(스캔 기준과 동일) */
  ownerId: string;
  expiresAt?: number;
  ownerUserIds: string[];
  /** 고객 공유 세대(내부용, 응답에 노출하지 않음) */
  generation?: number;
};

const DISPATCH_TABLE = {
  customer: { table: "customers", tab: "customers" },
  property: { table: "listed_properties", tab: "properties" },
  schedule: { table: "schedules", tab: "navi" },
} as const;

/**
 * 즉시 알림 발송 대상을 서버 기준으로 확정한다(8-21-5 후속 보안 보완).
 * - 요청자가 접근 가능한 저장된 행만 인정한다: 본인 소유 행(user_id — RLS 가 보장), 또는 공유 ON(workspace_shared)이고
 *   행의 워크스페이스 구성원인 행(012 의 공유 ON 접근 정책과 동일). 공유 OFF 인 타인 행은 접근할 수 없다.
 * - created_by 는 DB 가 무결성을 보장하지 않는 값이라(005: 단순 컬럼) 접근 권한 근거로 쓰지 않는다.
 *   수신자 제외(ownerUserIds)에만 보수적으로 사용한다.
 * - 워크스페이스·공유 상태·표시 이름은 요청 본문이 아니라 저장된 행에서 읽는다.
 * - 같은 id 가 여러 행에 있으면(기본키는 user_id+id) 요청자 본인 소유 행을 우선하고, 본인 행이 없을 때
 *   접근 가능한 행이 정확히 하나일 때만 인정한다. 모호하면 null.
 * - 없음·삭제됨·접근 불가·모호이면 null (발송하지 않는다). 조회 오류도 null 로 안전하게 건너뛴다.
 */
export async function resolveAlertDispatchTarget(
  admin: Admin,
  actorUserId: string,
  kind: AlertDispatchKind,
  entityId: string
): Promise<VerifiedDispatchTarget | null> {
  const def = DISPATCH_TABLE[kind];
  if (!def || !actorUserId || !entityId) return null;
  const { data, error } = await admin
    .from(def.table)
    .select(
      "id, user_id, workspace_id, created_by, created_by_name, deleted_at, workspace_shared" +
        ", workspace_share_generation, payload"
    )
    .eq("id", entityId)
    .is("deleted_at", null);
  if (error || !data) return null;

  const isMember = async (workspaceId: string): Promise<boolean> => {
    const res = await admin
      .from("workspace_members")
      .select("workspace_id")
      .eq("user_id", actorUserId)
      .eq("workspace_id", workspaceId)
      .maybeSingle();
    return !res.error && !!res.data;
  };

  const accessible: { row: RowMeta; own: boolean; member: boolean }[] = [];
  for (const row of data as unknown as RowMeta[]) {
    const own = row.user_id === actorUserId;
    const member = row.workspace_id ? await isMember(row.workspace_id) : false;
    if (own || (member && row.workspace_shared === true)) {
      accessible.push({ row, own, member });
    }
  }
  const mine = accessible.filter((a) => a.own);
  const picked = mine.length > 0 ? (mine.length === 1 ? mine[0] : null) : accessible.length === 1 ? accessible[0] : null;
  if (picked) {
    const { row, member } = picked;
    const payload = (row.payload ?? {}) as Record<string, unknown>;
    const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
    const label =
      kind === "customer"
        ? text(payload.name) || "고객"
        : kind === "property"
          ? text(payload.address) || text(payload.roomType) || "매물"
          : text(payload.guestName) || text(payload.title) || "방문 일정";
    return {
      entityId: row.id,
      tab: def.tab,
      label,
      workspaceId: member ? row.workspace_id : null,
      workspaceShared: member && row.workspace_shared === true,
      ownerId: row.user_id,
      ...(kind === "schedule" ? { expiresAt: scheduleDeadline(payload) } : {}),
      ownerUserIds: [...new Set([row.user_id, row.created_by].filter((v): v is string => !!v))],
      generation: pushGeneration(row.workspace_share_generation),
    };
  }
  return null;
}
