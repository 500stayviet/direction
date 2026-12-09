"use client";

import type {
  Customer,
  ListedProperty,
  NaviApp,
  NaviPreference,
  Schedule,
  User,
} from "./types";
import { createClient } from "./supabase/client";
import {
  planEntityWrite,
  type EntityWriteOptions,
  type EntityWritePlan,
  type ExistingEntityState,
} from "./networkShare";
import {
  getCachedUser,
  getAuthEpoch,
  getCurrentUser,
  getSessionUserId,
  peekCurrentUser,
} from "./auth";
import {
  DEMO_CREATOR_NAME,
  isDemoEntityId,
  isDemoHiddenForUser,
} from "./demoSeedPayload";
import { foldDoorPasswordsIntoNotes } from "./propertyPasswords";
import { postImmediateAlertDispatch } from "./immediateAlertDispatch";
import {
  applyCustomerDueComplete,
  applyPropertyDueComplete,
  applyScheduleDueComplete,
} from "./contractAutoComplete";
import {
  ensureEntityCacheUser,
  findCustomerInCache,
  findPropertyInCache,
  findScheduleInCache,
  bumpEntityGen,
  createCoalescedRunner,
  getEntityGen,
  isEntityFresh,
  isEntityGenCurrent,
  isEntityListComplete,
  type EntityBucket,
  markEntityFetched,
  peekCustomers,
  peekProperties,
  peekSchedules,
  removeCustomerFromCache,
  removePropertyFromCache,
  removeScheduleFromCache,
  setCustomersCache,
  setPropertiesCache,
  setSchedulesCache,
  upsertCustomerInCache,
  upsertPropertyInCache,
  upsertScheduleInCache,
} from "./entityCache";
import {
  ensureTeamShareHidesUser,
  hideBucketForTable,
  hideSharedEntity,
  isSharedEntityHidden,
  pruneHiddenToLiveIds,
  unhideSharedEntity,
} from "./teamShareHides";
import { findDongInText, parseSeoulAddress } from "./seoulRegions";
import { parsePreferredDong } from "./preferredLocation";
import { applyMatchPoolRedaction } from "./matchPoolRedaction";
import { canEnterMatchPool } from "./matchPoolEligibility";
import { MATCH_POOL_CACHE_TTL_MS } from "./accountStatusPolicy";
import { emitMatchPoolEvent, isRemovalChange } from "./matchPoolFreshness";
import { createMatchPoolStore } from "./matchPoolCacheStore";

type EntityTable = "customers" | "listed_properties" | "schedules";

type RowMeta = {
  id: string;
  user_id: string;
  workspace_id: string | null;
  created_by: string | null;
  created_by_name: string;
  deleted_at: string | null;
  workspace_shared?: boolean;
  /** 028 — 고객·매물만 (협업업체 공유 원본) */
  network_shared?: boolean;
  payload: unknown;
};

async function requireUserId(): Promise<string> {
  const id = await getSessionUserId();
  if (!id) {
    const { forceRelogin } = await import("./auth");
    forceRelogin();
    throw new Error("로그인이 필요합니다.");
  }
  return id;
}

function throwIfError(error: { message: string } | null, label: string): void {
  if (!error) return;
  const msg = error.message || "unknown";
  if (/failed to fetch|networkerror|load failed/i.test(msg)) {
    throw new Error(`${label}: 네트워크 연결을 확인해 주세요.`);
  }
  // 마이그레이션 미적용 시 컬럼 오류 — 원인 노출
  throw new Error(`${label}: ${msg}`);
}

async function resolveActor(): Promise<{
  userId: string;
  name: string;
  shopName: string;
  phone: string;
}> {
  const userId = await requireUserId();
  const user =
    getCachedUser() ||
    (await getCurrentUser()) ||
    ({ name: "", username: "", shopName: "", phone: "" } as User);
  const name = (user.name || user.username || "회원").trim() || "회원";
  const shopName = (user.shopName || "").trim();
  const phone = (user.phone || "").trim();
  return { userId, name, shopName, phone };
}

/** 업장 조회는 화면 이동·저장마다 치지 않도록 짧게 캐시 */
let workspaceIdCache: {
  userId: string;
  workspaceId: string | null;
  at: number;
} | null = null;
const WORKSPACE_ID_TTL_MS = 5 * 60 * 1000;
const workspaceIdListeners = new Set<() => void>();

export function subscribeWorkspaceIdCache(listener: () => void): () => void {
  workspaceIdListeners.add(listener);
  return () => workspaceIdListeners.delete(listener);
}

export function invalidateWorkspaceIdCache(): void {
  workspaceIdCache = null;
  workspaceIdListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      /* ignore */
    }
  });
}

export async function getMyWorkspaceId(): Promise<string | null> {
  const userId = await getSessionUserId();
  if (!userId) return null;
  return getWorkspaceId(userId);
}

async function getWorkspaceId(userId: string): Promise<string | null> {
  if (
    workspaceIdCache &&
    workspaceIdCache.userId === userId &&
    Date.now() - workspaceIdCache.at < WORKSPACE_ID_TTL_MS
  ) {
    return workspaceIdCache.workspaceId;
  }
  try {
    const supabase = createClient();
    const { data } = await supabase
      .from("workspace_members")
      .select("workspace_id")
      .eq("user_id", userId)
      .maybeSingle();
    const workspaceId = (data?.workspace_id as string | undefined) ?? null;
    workspaceIdCache = { userId, workspaceId, at: Date.now() };
    return workspaceId;
  } catch {
    return null;
  }
}

function agencyDongForSnapshot(
  item: { preferredDongs?: string[]; address?: string },
  shopName: string
): string {
  if (Array.isArray(item.preferredDongs)) {
    for (const raw of item.preferredDongs) {
      const parsed = parsePreferredDong(String(raw ?? ""));
      if (parsed?.dong?.trim()) return parsed.dong.trim();
    }
  }
  if (item.address?.trim()) {
    const dong = parseSeoulAddress(item.address).dong?.trim();
    if (dong) return dong;
  }
  return findDongInText(shopName)?.dong?.trim() || "";
}

function withCreatorMeta<T extends { id: string; createdAt?: string }>(
  item: T,
  actor: { userId: string; name: string; shopName: string; phone: string },
  workspaceId: string | null,
  existing?: { created_by?: string | null; created_by_name?: string }
): T & {
  createdBy: string;
  createdByName: string;
  createdByShopName?: string;
  createdByPhone?: string;
  createdByDong?: string;
  workspaceId?: string;
} {
  const createdBy = existing?.created_by || actor.userId;
  const createdByName = isDemoEntityId(item.id)
    ? DEMO_CREATOR_NAME
    : existing?.created_by_name?.trim() ||
      (item as { createdByName?: string }).createdByName ||
      actor.name;
  const preserveAgencySnapshots = Boolean(
    existing?.created_by && existing.created_by !== actor.userId
  );
  const itemAgency = item as {
    createdByShopName?: string;
    createdByPhone?: string;
    createdByDong?: string;
    preferredDongs?: string[];
    address?: string;
  };
  const agencySnapshots =
    preserveAgencySnapshots || isDemoEntityId(item.id)
      ? {
          createdByShopName: itemAgency.createdByShopName,
          createdByPhone: itemAgency.createdByPhone,
          createdByDong: itemAgency.createdByDong,
        }
      : {
          createdByShopName:
            actor.shopName && actor.shopName !== "현장동선"
              ? actor.shopName
              : itemAgency.createdByShopName,
          createdByPhone: actor.phone || itemAgency.createdByPhone,
          createdByDong:
            agencyDongForSnapshot(itemAgency, actor.shopName) ||
            itemAgency.createdByDong,
        };
  return {
    ...item,
    createdBy,
    createdByName,
    ...(agencySnapshots.createdByShopName
      ? { createdByShopName: agencySnapshots.createdByShopName }
      : {}),
    ...(agencySnapshots.createdByPhone
      ? { createdByPhone: agencySnapshots.createdByPhone }
      : {}),
    ...(agencySnapshots.createdByDong
      ? { createdByDong: agencySnapshots.createdByDong }
      : {}),
    ...(workspaceId ? { workspaceId } : {}),
  };
}

function hasWorkspaceSharedColumn(table: EntityTable) {
  return (
    table === "schedules" ||
    table === "listed_properties" ||
    table === "customers"
  );
}

function baseSelectCols(withShared: boolean, table: EntityTable) {
  return (
    "id, user_id, workspace_id, created_by, created_by_name, deleted_at, payload" +
    (withShared ? ", workspace_shared" : "") +
    (withShared && table !== "schedules" ? ", network_shared" : "")
  );
}

function isMissingWorkspaceSharedColumn(error: { message?: string } | null) {
  const msg = (error?.message || "").toLowerCase();
  return (
    msg.includes("workspace_shared") ||
    msg.includes("does not exist") ||
    msg.includes("schema cache")
  );
}

/**
 * 조회 실패(throw)와 행 없음·접근 불가(null)를 구분한다.
 * 저장 경로는 조회 실패를 "없는 행"으로 보고 INSERT 하지 않도록 이 함수를 쓴다.
 */
async function findRowOrThrow(
  table: EntityTable,
  id: string
): Promise<RowMeta | null> {
  const supabase = createClient();
  const trySelect = async (withShared: boolean) => {
    const { data, error } = await supabase
      .from(table)
      .select(
        baseSelectCols(withShared && hasWorkspaceSharedColumn(table), table)
      )
      .eq("id", id)
      .maybeSingle();
    return { data, error };
  };

  let { data, error } = await trySelect(true);
  if (
    error &&
    (table === "listed_properties" || table === "customers") &&
    isMissingWorkspaceSharedColumn(error)
  ) {
    ({ data, error } = await trySelect(false));
  }
  if (error) throwIfError(error, "조회 실패");
  if (!data) return null;
  const row = data as unknown as RowMeta;
  if (!(await canAccessEntityRow(row))) return null;
  return row;
}

async function findRow(
  table: EntityTable,
  id: string
): Promise<RowMeta | null> {
  try {
    return await findRowOrThrow(table, id);
  } catch {
    return null;
  }
}

/**
 * 기존 행은 UPDATE만 (팀원 수정 시 upsert INSERT RLS를 피함).
 * 등록자·소속 팀은 바꾸지 않음 (013 트리거).
 * DB 가 돌려준 행(트리거 반영 후)을 반환한다 — 반환 행이 없으면 실패.
 */
async function writeEntityRow(
  table: EntityTable,
  existing: RowMeta | null,
  rowBody: Record<string, unknown>,
  label: string
): Promise<RowMeta> {
  const supabase = createClient();
  const run = async (body: Record<string, unknown>, withShared: boolean) => {
    const cols = baseSelectCols(withShared && hasWorkspaceSharedColumn(table), table);
    if (existing) {
      const {
        user_id: _userId,
        id: _id,
        workspace_id: _workspaceId,
        created_at: _createdAt,
        ...patch
      } = body;
      return supabase
        .from(table)
        .update(patch)
        .eq("user_id", existing.user_id)
        .eq("id", existing.id)
        .select(cols)
        .maybeSingle();
    }
    return supabase.from(table).insert(body).select(cols).maybeSingle();
  };

  let { data, error } = await run(rowBody, true);
  if (error && (error.message || "").toLowerCase().includes("network_shared")) {
    // 028 미적용 — 협업 공유 선택을 버린 채 성공시키지 않는다
    throwIfError(error, label);
  }
  if (error && isMissingWorkspaceSharedColumn(error)) {
    if (rowBody.network_shared === true) throwIfError(error, label);
    const { workspace_shared: _ignored, ...withoutShared } = rowBody;
    ({ data, error } = await run(withoutShared, false));
  }
  throwIfError(error, label);
  if (!data) {
    // 오류는 아니지만 반영된 행이 없음 — 권한·삭제·동시 변경
    throw new Error(`${label}: 반영된 항목이 없습니다. 새로고침 후 다시 시도해 주세요.`);
  }
  return data as unknown as RowMeta;
}

/** 본인 행이거나, 같은 팀 + 팀 공유 켠 행만 접근 허용 */
async function canAccessEntityRow(row: RowMeta): Promise<boolean> {
  try {
    const userId = await getSessionUserId();
    if (!userId) return false;
    if (row.user_id === userId) return true;
    if (isDemoEntityId(row.id)) return false;
    const payloadShared = Boolean(
      (row.payload as { workspaceShared?: boolean } | null)?.workspaceShared
    );
    const shared = row.workspace_shared === true || payloadShared;
    if (!shared || !row.workspace_id) return false;
    const myWorkspace = await getWorkspaceId(userId);
    return Boolean(myWorkspace && myWorkspace === row.workspace_id);
  } catch {
    return false;
  }
}

async function softDeleteRow(
  table: EntityTable,
  id: string,
  entityLabel: string
): Promise<void> {
  const actor = await resolveActor();
  const row = await findRow(table, id);
  if (!row) {
    throw new Error(`${entityLabel}을(를) 찾을 수 없습니다.`);
  }
  if (row.deleted_at) return;
  // 본인 또는 팀 공유된 항목만 삭제 가능 (findRow/canAccess 로 이미 검증)

  const supabase = createClient();
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from(table)
    .update({
      deleted_at: now,
      deleted_by: actor.userId,
      updated_at: now,
    })
    .eq("user_id", row.user_id)
    .eq("id", id)
    .select("id")
    .maybeSingle();
  throwIfError(error, `${entityLabel} 삭제 실패`);
  if (!data) {
    throw new Error(`${entityLabel} 삭제 권한이 없거나 이미 삭제되었습니다.`);
  }
}

/** 팀원 공유 건 삭제 = 원본은 두고 내 목록에서만 숨김 */
async function hideForeignSharedRow(
  table: EntityTable,
  id: string
): Promise<boolean> {
  const actor = await resolveActor();
  const row = await findRow(table, id);
  if (!row || row.user_id === actor.userId) return false;
  ensureTeamShareHidesUser(actor.userId);
  hideSharedEntity(hideBucketForTable(table), id);
  if (table === "customers") removeCustomerFromCache(id);
  else if (table === "listed_properties") removePropertyFromCache(id);
  else removeScheduleFromCache(id);
  return true;
}

type ListFetchResult<T> =
  | { ok: true; items: T[] }
  | { ok: false };

async function listActivePayloads<T>(
  table: EntityTable,
  mapRow: (row: RowMeta) => T
): Promise<ListFetchResult<T>> {
  try {
    // anon 폴백 방지 — 토큰을 세션에 올린 뒤 조회
    const { getAccessToken } = await import("./auth");
    const token = await getAccessToken();
    // 토큰·네트워크 실패 시 빈 배열로 덮어쓰지 않음 (호출부에서 이전 캐시 유지)
    if (!token) return { ok: false };

    const userId = await requireUserId();
    const workspaceId = await getWorkspaceId(userId);
    const supabase = createClient();
    const canSharedCol = hasWorkspaceSharedColumn(table);

    const selectOwn = async (withSharedCol: boolean) => {
      const selectCols = baseSelectCols(withSharedCol && canSharedCol, table);
      return supabase
        .from(table)
        .select(selectCols)
        .eq("user_id", userId)
        .is("deleted_at", null)
        .order("updated_at", { ascending: false });
    };

    let { data, error } = await selectOwn(canSharedCol);
    if (
      error &&
      (table === "listed_properties" || table === "customers") &&
      isMissingWorkspaceSharedColumn(error)
    ) {
      ({ data, error } = await selectOwn(false));
    }
    if (error || !data) return { ok: false };

    const ownRows = data as unknown as RowMeta[];
    const byId = new Map(ownRows.map((r) => [r.id, r]));

    // 팀 공유 행 (다른 회원) — workspace_shared = true 만
    if (workspaceId && canSharedCol) {
      const selectCols = baseSelectCols(true, table);
      const shared = await supabase
        .from(table)
        .select(selectCols)
        .eq("workspace_id", workspaceId)
        .eq("workspace_shared", true)
        .is("deleted_at", null)
        .order("updated_at", { ascending: false });
      // 팀 조회 실패를 성공으로 처리하지 않음 — 공유 항목이 빠진 부분 목록이 캐시되지 않게
      if (shared.error || !shared.data) return { ok: false };
      for (const row of shared.data as unknown as RowMeta[]) {
        if (!byId.has(row.id)) byId.set(row.id, row);
      }
    }

    const demoExpired = isDemoHiddenForUser(peekCurrentUser());
    const rows = [...byId.values()].filter((row) => {
      if (!isDemoEntityId(row.id)) return true;
      if (demoExpired) return false;
      return row.user_id === userId;
    });

    ensureTeamShareHidesUser(userId);
    const bucket = hideBucketForTable(table);
    const liveForeignIds = rows
      .filter((row) => row.user_id !== userId)
      .map((row) => row.id);
    pruneHiddenToLiveIds(bucket, liveForeignIds);
    const visible = rows.filter(
      (row) =>
        row.user_id === userId || !isSharedEntityHidden(bucket, row.id)
    );

    return { ok: true, items: visible.map(mapRow) };
  } catch {
    return { ok: false };
  }
}

/** 매칭 풀 — 본인 진행 건 + 팀 공유 건만(API 실패 시 대체 경로). 리스트 표시용 아님 */
async function listWorkspaceMatchPoolPayloads<T>(
  table: EntityTable,
  mapRow: (row: RowMeta) => T
): Promise<ListFetchResult<T>> {
  if (table === "schedules") return { ok: true, items: [] };
  try {
    const { getAccessToken } = await import("./auth");
    const token = await getAccessToken();
    if (!token) return { ok: false };

    const userId = await requireUserId();
    const workspaceId = await getWorkspaceId(userId);
    const supabase = createClient();
    const canSharedCol = hasWorkspaceSharedColumn(table);

    const selectOwn = async (withSharedCol: boolean) => {
      const selectCols = baseSelectCols(withSharedCol && canSharedCol, table);
      return supabase
        .from(table)
        .select(selectCols)
        .eq("user_id", userId)
        .is("deleted_at", null)
        .order("updated_at", { ascending: false });
    };

    let { data, error } = await selectOwn(canSharedCol);
    if (
      error &&
      (table === "listed_properties" || table === "customers") &&
      isMissingWorkspaceSharedColumn(error)
    ) {
      ({ data, error } = await selectOwn(false));
    }
    if (error || !data) return { ok: false };

    const byId = new Map((data as unknown as RowMeta[]).map((r) => [r.id, r]));

    if (workspaceId && canSharedCol) {
      const selectCols = baseSelectCols(true, table);
      const workspaceRows = await supabase
        .from(table)
        .select(selectCols)
        .eq("workspace_id", workspaceId)
        .eq("workspace_shared", true)
        .is("deleted_at", null)
        .order("updated_at", { ascending: false });
      // 팀 공유 조회 실패를 부분 결과로 숨기지 않는다
      if (workspaceRows.error || !workspaceRows.data) return { ok: false };
      for (const row of workspaceRows.data as unknown as RowMeta[]) {
        if (!byId.has(row.id)) byId.set(row.id, row);
      }
    }

    const demoExpired = isDemoHiddenForUser(peekCurrentUser());
    const rows = [...byId.values()]
      .filter((row) => canEnterMatchPool(row, userId))
      .filter((row) => {
        if (!isDemoEntityId(row.id)) return true;
        if (demoExpired) return false;
        return row.user_id === userId;
      });

    return { ok: true, items: rows.map(mapRow) };
  } catch {
    return { ok: false };
  }
}

/** 협업 공유 원본은 DB 컬럼 — payload 값은 쓰지 않고, 누락은 OFF */
function enrichCustomer(row: RowMeta): Customer {
  const payload = row.payload as Customer;
  return {
    ...payload,
    createdBy: row.created_by || payload.createdBy,
    createdByName:
      row.created_by_name || payload.createdByName || "",
    workspaceId: row.workspace_id || payload.workspaceId,
    workspaceShared:
      row.workspace_shared ?? payload.workspaceShared ?? false,
    networkShared: row.network_shared === true,
  };
}

function enrichProperty(row: RowMeta): ListedProperty {
  const payload = row.payload as ListedProperty;
  return {
    ...payload,
    createdBy: row.created_by || payload.createdBy,
    createdByName:
      row.created_by_name || payload.createdByName || "",
    workspaceId: row.workspace_id || payload.workspaceId,
    workspaceShared:
      row.workspace_shared ?? payload.workspaceShared ?? false,
    networkShared: row.network_shared === true,
  };
}

function isCompletedPayload(payload: unknown): boolean {
  return (
    (payload as { contractCompleted?: boolean } | null)?.contractCompleted ===
    true
  );
}

type ShareEntityTable = "customers" | "listed_properties";

/** RPC 가 돌려준 jsonb 행 → RowMeta (없거나 형식이 다르면 null) */
function rowFromRpc(data: unknown): RowMeta | null {
  if (!data || typeof data !== "object") return null;
  const row = data as RowMeta;
  if (typeof row.id !== "string" || typeof row.user_id !== "string") return null;
  return row;
}

async function callOwnerRpc(
  fn: "set_entity_all_sharing_off" | "complete_entity_contract",
  table: ShareEntityTable,
  id: string,
  label: string
): Promise<RowMeta> {
  const actor = await resolveActor();
  if (isDemoEntityId(id)) {
    throw new Error(`${label}: 데모 항목은 변경할 수 없습니다.`);
  }
  const supabase = createClient();
  const { data, error } = await supabase.rpc(fn, { p_table: table, p_id: id });
  throwIfError(error, label);
  const row = rowFromRpc(data);
  if (!row || row.user_id !== actor.userId) {
    throw new Error(`${label}: 변경할 수 있는 항목이 없습니다.`);
  }
  return row;
}

/** 소유자 미삭제 행의 network_shared 만 갱신 — 반환 행이 없으면 실패 */
async function updateOwnNetworkShared(
  table: ShareEntityTable,
  id: string,
  next: boolean,
  label: string
): Promise<RowMeta> {
  const actor = await resolveActor();
  if (isDemoEntityId(id)) {
    throw new Error(`${label}: 데모 항목은 변경할 수 없습니다.`);
  }
  const supabase = createClient();
  const { data, error } = await supabase
    .from(table)
    .update({ network_shared: next })
    .eq("user_id", actor.userId)
    .eq("id", id)
    .is("deleted_at", null)
    .select(baseSelectCols(true, table))
    .maybeSingle();
  throwIfError(error, label);
  if (!data) {
    throw new Error(`${label}: 변경할 수 있는 항목이 없습니다.`);
  }
  return data as unknown as RowMeta;
}

function enrichSchedule(row: RowMeta): Schedule {
  const payload = row.payload as Schedule;
  return {
    ...payload,
    createdBy: row.created_by || payload.createdBy,
    createdByName:
      row.created_by_name || payload.createdByName || "",
    workspaceId: row.workspace_id || payload.workspaceId,
    workspaceShared:
      row.workspace_shared ?? payload.workspaceShared ?? false,
  };
}

function persistDueCustomers(original: Customer[], next: Customer[]) {
  const changed = next.filter(
    (c, i) => c.contractCompleted && !original[i]?.contractCompleted
  );
  if (changed.length === 0) return;
  void Promise.all(
    changed.map((c) =>
      upsertCustomer(c, { autoComplete: true }).catch(() => undefined)
    )
  );
}

function persistDueProperties(
  original: ListedProperty[],
  next: ListedProperty[]
) {
  const changed = next.filter(
    (p, i) => p.contractCompleted && !original[i]?.contractCompleted
  );
  if (changed.length === 0) return;
  void Promise.all(
    changed.map((p) =>
      upsertListedProperty(p, { autoComplete: true }).catch(() => undefined)
    )
  );
}

export type EntityListLoadResult<T> = {
  ok: boolean;
  items: T[];
  /** 같은 계정에서 세대 변경(저장·Realtime 등)으로 버려진 응답 — 최초 목록이면 제한 재시도 대상 */
  stale?: boolean;
};

const FIRST_LOAD_MAX_RETRIES = 2;

/** 캐시가 없는 최초 목록 조회가 세대 변경으로 버려지면 최신 세대로 최대 2회 재시도(무한 로딩 방지) */
async function retryStaleFirstLoad<T>(
  bucket: EntityBucket,
  fetchOnce: () => Promise<EntityListLoadResult<T>>
): Promise<EntityListLoadResult<T>> {
  let result = await fetchOnce();
  for (
    let i = 0;
    i < FIRST_LOAD_MAX_RETRIES && !result.ok && result.stale && !isEntityListComplete(bucket);
    i++
  ) {
    result = await fetchOnce();
  }
  return result;
}

/** 계정+인증 세대 키 — 다른 계정/세대의 진행 중 조회 합류·캐시 쓰기 금지 */
function entityFetchKey(): string | null {
  const id = peekCurrentUser()?.id;
  return id ? `${id}:${getAuthEpoch()}` : null;
}

type EntityInflight<T> = { key: string | null; promise: Promise<EntityListLoadResult<T>> };

function joinEntityInflight<T>(
  bucket: "customers" | "properties" | "schedules",
  cur: EntityInflight<T> | null,
  start: () => Promise<EntityListLoadResult<T>>,
  assign: (v: EntityInflight<T> | null, only?: EntityInflight<T>) => void
): Promise<EntityListLoadResult<T>> {
  // 동일 계정·인증 세대·버킷 조회 세대만 합류
  const key = `${entityFetchKey()}:${getEntityGen(bucket)}`;
  if (cur && cur.key === key) return cur.promise;
  const entry: EntityInflight<T> = { key, promise: null as never };
  entry.promise = start().finally(() => {
    assign(null, entry);
  });
  assign(entry);
  return entry.promise;
}
/** 화면 진입용: 같은 계정 캐시가 TTL 안이면 서버 요청 없이 캐시 반환 */
function entryLoad<T>(
  bucket: "customers" | "properties" | "schedules",
  peek: () => T[] | null,
  load: () => Promise<EntityListLoadResult<T>>
): Promise<EntityListLoadResult<T>> {
  const cached = peek();
  if (cached !== null && isEntityFresh(bucket, peekCurrentUser()?.id)) {
    return Promise.resolve({ ok: true, items: cached });
  }
  return load();
}

let customersInflight: EntityInflight<Customer> | null = null;

async function fetchCustomersList(): Promise<EntityListLoadResult<Customer>> {
  const fetchKey = entityFetchKey();
  const fetchGen = getEntityGen("customers");
  const userId = await getSessionUserId();
  if (userId) ensureEntityCacheUser(userId);
  const result = await listActivePayloads("customers", enrichCustomer);
  // 계정·인증 세대가 바뀐 뒤 도착한 응답은 캐시에 쓰지 않음
  if (
    (fetchKey !== null && fetchKey !== entityFetchKey()) ||
    !isEntityGenCurrent("customers", fetchGen)
  ) {
    // 저장·삭제·Realtime으로 더 새로운 상태가 있음 — 늦은 응답은 캐시에 쓰지 않음
    const sameAccount = fetchKey !== null && fetchKey === entityFetchKey();
    return { ok: false, stale: sameAccount, items: sameAccount ? (peekCustomers() ?? []) : [] };
  }
  if (!result.ok) {
    const cached = peekCustomers();
    if (cached === null) return { ok: false, items: [] };
    return {
      ok: false,
      items: cached.map(applyCustomerDueComplete),
    };
  }
  const next = result.items.map(applyCustomerDueComplete);
  persistDueCustomers(result.items, next);
  markEntityFetched("customers");
  setCustomersCache(next);
  return { ok: true, items: next };
}

export async function loadCustomersList(): Promise<
  EntityListLoadResult<Customer>
> {
  return joinEntityInflight(
    "customers",
    customersInflight,
    () => retryStaleFirstLoad("customers", fetchCustomersList),
    (v, only) => {
      if (only && customersInflight !== only) return;
      customersInflight = v;
    }
  );
}

/** 화면 진입용 조회 — 15초 TTL 안이면 요청 생략. 강제 조회는 loadCustomersList */
export function loadCustomersListForEntry(): Promise<EntityListLoadResult<Customer>> {
  return entryLoad("customers", peekCustomers, loadCustomersList);
}

export async function getCustomers(): Promise<Customer[]> {
  const result = await loadCustomersList();
  return result.items;
}

export async function saveCustomers(customers: Customer[]): Promise<void> {
  const actor = await resolveActor();
  const supabase = createClient();

  const { data: existing, error: readError } = await supabase
    .from("customers")
    .select("id, user_id")
    .eq("user_id", actor.userId)
    .is("deleted_at", null);
  throwIfError(readError, "고객 목록 조회 실패");

  const nextIds = new Set(customers.map((c) => c.id));
  const toSoftDelete = (existing ?? []).filter(
    (r) => !nextIds.has(r.id as string)
  );

  for (const row of toSoftDelete) {
    await softDeleteRow("customers", row.id as string, "고객");
  }

  if (customers.length === 0) return;

  for (const c of customers) {
    await upsertCustomer(c);
  }
}

/** 저장 옵션 — 계약완료 복구는 소유자의 명시적 동작으로만 한다 */
export type UpsertEntityOptions = EntityWriteOptions;

function throwIfRestoreRejected(
  reason: EntityWritePlan["rejectReason"],
  label: string
): void {
  if (reason === "restore_not_completed") {
    throw new Error(`${label} 복구 저장 실패: 계약완료 상태가 아니거나 이미 복구되었습니다.`);
  }
  if (reason === "restore_not_owner") {
    throw new Error(`${label} 복구 저장 실패: 등록자만 복구할 수 있습니다.`);
  }
}

function existingEntityState(row: RowMeta | null): ExistingEntityState | null {
  if (!row) return null;
  const payload = (row.payload ?? {}) as { contractCompletedAt?: string };
  return {
    ownerId: row.user_id,
    contractCompleted: isCompletedPayload(row.payload),
    contractCompletedAt: payload.contractCompletedAt,
  };
}

/** 복구/수정 저장 — 028 RPC 한 번으로 완료 해제·편집 내용·공유 OFF 를 원자적으로 반영 */
async function callRestoreRpc(
  table: ShareEntityTable,
  id: string,
  payload: unknown,
  label: string,
  actorId: string,
  share: { networkShared: boolean; workspaceShared: boolean }
): Promise<RowMeta> {
  const supabase = createClient();
  // 029: 공유 범위를 함께 보내 완료 해제·편집값·공유를 한 트랜잭션으로 저장한다
  const { data, error } = await supabase.rpc("restore_entity_contract", {
    p_table: table,
    p_id: id,
    p_payload: payload,
    p_network_shared: share.networkShared,
    p_workspace_shared: share.workspaceShared,
  });
  throwIfError(error, label);
  const row = rowFromRpc(data);
  if (!row || row.user_id !== actorId) {
    throw new Error(`${label}: 변경할 수 있는 항목이 없습니다.`);
  }
  return row;
}

export async function upsertCustomer(
  customer: Customer,
  opts?: UpsertEntityOptions
): Promise<Customer[]> {
  const actor = await resolveActor();
  const workspaceId = await getWorkspaceId(actor.userId);
  // 조회 실패는 "없는 행"으로 보고 INSERT 하지 않는다
  const existing = await findRowOrThrow("customers", customer.id);
  const ownerId = existing?.user_id || actor.userId;
  const demo = isDemoEntityId(customer.id);
  const state = planEntityWrite({
    incoming: customer,
    existing: existingEntityState(existing),
    actorId: actor.userId,
    opts,
  });
  throwIfRestoreRejected(state.rejectReason, "고객");
  if (state.skipWrite) return peekCustomers() ?? [customer];
  const boundWorkspace = demo
    ? null
    : workspaceId || existing?.workspace_id || null;
  // 복구에서 고른 팀 공유는 팀 자격(워크스페이스 소속)이 없으면 OFF
  const shared = state.useRestoreRpc
    ? state.workspaceShared && Boolean(boundWorkspace)
    : state.workspaceShared;
  // 협업 공유 원본은 DB 컬럼 — payload 에 저장하지 않는다
  const { networkShared: _networkShared, ...customerBody } = customer;
  const payload = withCreatorMeta(
    {
      ...customerBody,
      ...state.completion,
      workspaceShared: shared,
    },
    actor,
    boundWorkspace,
    existing
      ? {
          created_by: existing.created_by,
          created_by_name: existing.created_by_name,
        }
      : undefined
  );

  const rowBody = {
    id: payload.id,
    user_id: ownerId,
    workspace_id: existing?.workspace_id || boundWorkspace,
    created_by: payload.createdBy,
    created_by_name: payload.createdByName,
    workspace_shared: shared,
    // 신규 INSERT 에서만 — 기존 행 UPDATE 는 network_shared 를 건드리지 않는다
    ...(existing ? {} : { network_shared: state.insertNetworkShared }),
    payload,
    created_at: payload.createdAt,
    updated_at: payload.updatedAt,
    deleted_at: null,
  };
  const row = state.useRestoreRpc
    ? await callRestoreRpc(
        "customers",
        payload.id,
        payload,
        "고객 복구 저장 실패",
        actor.userId,
        { networkShared: state.restoreNetworkShared, workspaceShared: shared }
      )
    : await writeEntityRow("customers", existing, rowBody, "고객 저장 실패");
  // DB 가 돌려준 행(트리거 반영 후)을 기준으로 캐시를 갱신한다
  const saved = enrichCustomer(row);
  // 방금 쓴 값만 캐시에 반영 — 저장 직후 전체 재조회 생략
  upsertCustomerInCache(saved);
  if (saved.contractCompleted) {
    emitMatchPoolEvent({ type: "removed", table: "customers", id: saved.id });
  }
  invalidateMatchPoolCache();
  postImmediateAlertDispatch({
    entityKind: "customer",
    entityId: saved.id,
    label: saved.name?.trim() || "고객",
    workspaceId: saved.workspaceId ?? boundWorkspace,
    workspaceShared: saved.workspaceShared === true,
  });
  return peekCustomers() ?? [saved];
}

/** 협업업체 공유만 변경 (팀 공유·알림 불변). 반환 행이 없으면 실패 */
export async function setCustomerNetworkShared(
  id: string,
  next: boolean
): Promise<Customer> {
  const row = await updateOwnNetworkShared(
    "customers",
    id,
    next,
    "고객 협업 공유 변경 실패"
  );
  const item = enrichCustomer(row);
  upsertCustomerInCache(item);
  invalidateMatchPoolCache();
  return item;
}

/** 팀·협업 공유를 한 번에 해제 (028 RPC) */
export async function clearCustomerAllSharing(id: string): Promise<Customer> {
  const row = await callOwnerRpc(
    "set_entity_all_sharing_off",
    "customers",
    id,
    "고객 공유 해제 실패"
  );
  const item = enrichCustomer(row);
  upsertCustomerInCache(item);
  invalidateMatchPoolCache();
  return item;
}

/** 계약완료 (028 RPC) — 서버 시각 기록, 두 공유 OFF. 재요청해도 최초 완료 시각 유지 */
export async function completeCustomerContract(id: string): Promise<Customer> {
  const row = await callOwnerRpc(
    "complete_entity_contract",
    "customers",
    id,
    "고객 계약완료 실패"
  );
  const item = enrichCustomer(row);
  upsertCustomerInCache(item);
  emitMatchPoolEvent({ type: "removed", table: "customers", id: item.id });
  invalidateMatchPoolCache();
  return item;
}

/** 본인 소유 항목이 공유 중이면 삭제를 막는다 — 현재 저장 상태 기준 */
async function assertNotSharedBeforeDelete(
  table: ShareEntityTable,
  id: string,
  label: string
): Promise<void> {
  const actor = await resolveActor();
  const row = await findRowOrThrow(table, id);
  if (
    row &&
    row.user_id === actor.userId &&
    (row.workspace_shared === true || row.network_shared === true)
  ) {
    throw new Error(`${label}: 공유를 모두 끈 후 삭제할 수 있습니다.`);
  }
}

export async function deleteCustomer(id: string): Promise<void> {
  if (await hideForeignSharedRow("customers", id)) return;
  // 연결 일정 삭제 전에 먼저 확인한다
  await assertNotSharedBeforeDelete("customers", id, "고객 삭제 실패");
  const related = await getSchedulesByCustomer(id);
  for (const s of related) {
    await softDeleteRow("schedules", s.id, "일정");
    removeScheduleFromCache(s.id);
  }
  await softDeleteRow("customers", id, "고객");
  removeCustomerFromCache(id);
  emitMatchPoolEvent({ type: "removed", table: "customers", id });
  invalidateMatchPoolCache();

  try {
    const actor = await resolveActor();
    const supabase = createClient();
    const { data } = await supabase
      .from("profiles")
      .select("recent_customer_ids")
      .eq("id", actor.userId)
      .maybeSingle();
    const ids = ((data?.recent_customer_ids as string[] | null) ?? []).filter(
      (x) => x !== id
    );
    await supabase
      .from("profiles")
      .update({ recent_customer_ids: ids })
      .eq("id", actor.userId);
  } catch {
    /* ignore */
  }
}

function isHiddenFromMe(table: EntityTable, id: string, ownerUserId?: string | null) {
  const myId = peekCurrentUser()?.id;
  if (!myId || !ownerUserId || ownerUserId === myId) return false;
  ensureTeamShareHidesUser(myId);
  return isSharedEntityHidden(hideBucketForTable(table), id);
}

export async function getCustomerById(
  id: string
): Promise<Customer | undefined> {
  const cached = findCustomerInCache(id);
  if (cached && isHiddenFromMe("customers", id, cached.createdBy)) {
    removeCustomerFromCache(id);
    return undefined;
  }
  if (cached) {
    void (async () => {
      try {
        const row = await findRow("customers", id);
        if (!row || row.deleted_at) {
          removeCustomerFromCache(id);
          return;
        }
        if (isDemoEntityId(id)) {
          const userId = await requireUserId();
          if (row.user_id !== userId) {
            removeCustomerFromCache(id);
            return;
          }
        }
        const item = applyCustomerDueComplete(enrichCustomer(row));
        upsertCustomerInCache(item);
        if (item.contractCompleted && !cached.contractCompleted) {
          void upsertCustomer(item, { autoComplete: true }).catch(() => undefined);
        }
      } catch {
        /* ignore background refresh */
      }
    })();
    return applyCustomerDueComplete(cached);
  }
  try {
    const row = await findRow("customers", id);
    if (!row || row.deleted_at) return undefined;
    if (isHiddenFromMe("customers", id, row.user_id)) return undefined;
    if (isDemoEntityId(id)) {
      const userId = await requireUserId();
      if (row.user_id !== userId) return undefined;
    }
    const item = applyCustomerDueComplete(enrichCustomer(row));
    upsertCustomerInCache(item);
    if (item.contractCompleted && !(row.payload as Customer).contractCompleted) {
      void upsertCustomer(item, { autoComplete: true }).catch(() => undefined);
    }
    return item;
  } catch {
    return undefined;
  }
}

let propertiesInflight: EntityInflight<ListedProperty> | null = null;

async function fetchListedPropertiesList(): Promise<
  EntityListLoadResult<ListedProperty>
> {
  const fetchKey = entityFetchKey();
  const fetchGen = getEntityGen("properties");
  const userId = await getSessionUserId();
  if (userId) ensureEntityCacheUser(userId);
  const result = await listActivePayloads(
    "listed_properties",
    enrichProperty
  );
  // 계정·인증 세대가 바뀐 뒤 도착한 응답은 캐시에 쓰지 않음
  if (
    (fetchKey !== null && fetchKey !== entityFetchKey()) ||
    !isEntityGenCurrent("properties", fetchGen)
  ) {
    // 저장·삭제·Realtime으로 더 새로운 상태가 있음 — 늦은 응답은 캐시에 쓰지 않음
    const sameAccount = fetchKey !== null && fetchKey === entityFetchKey();
    return { ok: false, stale: sameAccount, items: sameAccount ? (peekProperties() ?? []) : [] };
  }
  if (!result.ok) {
    const cached = peekProperties();
    if (cached === null) return { ok: false, items: [] };
    return {
      ok: false,
      items: cached.map(applyPropertyDueComplete),
    };
  }
  const next = result.items.map(applyPropertyDueComplete);
  persistDueProperties(result.items, next);
  markEntityFetched("properties");
  setPropertiesCache(next);
  return { ok: true, items: next };
}

export async function loadListedPropertiesList(): Promise<
  EntityListLoadResult<ListedProperty>
> {
  return joinEntityInflight(
    "properties",
    propertiesInflight,
    () => retryStaleFirstLoad("properties", fetchListedPropertiesList),
    (v, only) => {
      if (only && propertiesInflight !== only) return;
      propertiesInflight = v;
    }
  );
}

/** 화면 진입용 조회 — 15초 TTL 안이면 요청 생략. 강제 조회는 loadListedPropertiesList */
export function loadListedPropertiesListForEntry(): Promise<EntityListLoadResult<ListedProperty>> {
  return entryLoad("properties", peekProperties, loadListedPropertiesList);
}

export async function getListedProperties(): Promise<ListedProperty[]> {
  const result = await loadListedPropertiesList();
  return result.items;
}

type MatchPoolData = { customers: Customer[]; properties: ListedProperty[] };

/** 계정·세대(로그인/로그아웃)별로 격리된 캐시와 진행 중 조회 */
const matchPoolStore = createMatchPoolStore<MatchPoolData>({ ttlMs: MATCH_POOL_CACHE_TTL_MS });

/** 현재 계정·세대 키 — 로그아웃이면 null */
async function currentMatchPoolKey(): Promise<string | null> {
  const { peekCurrentUser, getAuthEpoch } = await import("./auth");
  const id = peekCurrentUser()?.id;
  return id ? `${id}:${getAuthEpoch()}` : null;
}

async function fetchMatchPoolFromApi(force = false): Promise<MatchPoolData | null> {
  const key = await currentMatchPoolKey();
  if (!key) return null;
  const data = await matchPoolStore.fetch(
    key,
    async () => {
      const { getAccessToken } = await import("./auth");
      const token = await getAccessToken();
      if (!token) return null;
      try {
        const res = await fetch("/api/match-pool", {
          headers: { Authorization: `Bearer ${token}` },
          credentials: "same-origin",
        });
        if (!res.ok) return null;
        const body = (await res.json()) as {
          ok?: boolean;
          customers?: Customer[];
          properties?: ListedProperty[];
        };
        if (!body.ok || !Array.isArray(body.customers) || !Array.isArray(body.properties)) {
          return null;
        }
        return { customers: body.customers, properties: body.properties };
      } catch {
        return null;
      }
    },
    force
  );
  // 응답을 기다리는 동안 계정이 바뀌었으면 이전 계정의 응답은 쓰지 않는다
  if (data && (await currentMatchPoolKey()) !== key) return null;
  return data;
}

export async function getMatchPoolCustomers(): Promise<Customer[]> {
  const key = await currentMatchPoolKey();
  if (!key) return [];
  const result = await matchPoolStore.join<Customer[]>("customers", key, async (isCurrent) => {
    const fromApi = await fetchMatchPoolFromApi();
    if (fromApi) {
      return fromApi.customers.map(applyCustomerDueComplete);
    }
    if (!isCurrent()) return []; // 무효화된 세대 — 일반 조회 fallback 을 시작하지 않는다
    const result = await listWorkspaceMatchPoolPayloads(
      "customers",
      enrichCustomer
    );
    if (!result.ok || !isCurrent()) return [];
    try {
      const userId = await requireUserId();
      const redacted = applyMatchPoolRedaction({
        customers: result.items,
        properties: [],
        viewerUserId: userId,
      });
      return redacted.customers.map(applyCustomerDueComplete);
    } catch {
      return [];
    }
  }, []);
  return (await currentMatchPoolKey()) === key ? result : [];
}

export async function getMatchPoolProperties(): Promise<ListedProperty[]> {
  const key = await currentMatchPoolKey();
  if (!key) return [];
  const result = await matchPoolStore.join<ListedProperty[]>("properties", key, async (isCurrent) => {
    const fromApi = await fetchMatchPoolFromApi();
    if (fromApi) {
      return fromApi.properties.map(applyPropertyDueComplete);
    }
    if (!isCurrent()) return []; // 무효화된 세대 — 일반 조회 fallback 을 시작하지 않는다
    const result = await listWorkspaceMatchPoolPayloads(
      "listed_properties",
      enrichProperty
    );
    if (!result.ok || !isCurrent()) return [];
    try {
      const userId = await requireUserId();
      const redacted = applyMatchPoolRedaction({
        customers: [],
        properties: result.items,
        viewerUserId: userId,
      });
      return redacted.properties.map(applyPropertyDueComplete);
    } catch {
      return [];
    }
  }, []);
  return (await currentMatchPoolKey()) === key ? result : [];
}

/**
 * 열린 매칭 목록용 한 번에 읽기. 조회 실패(ok:false)를 빈 목록과 구별해
 * 일시 오류가 카드를 지우지 않게 한다. 변환은 getMatchPool*와 같다.
 */
export async function loadMatchPool(options?: { force?: boolean }): Promise<
  | { ok: true; customers: Customer[]; properties: ListedProperty[] }
  | { ok: false }
> {
  // force: 캐시(TTL)를 건너뛰고 새로 읽는다. 같은 계정의 진행 중 요청과는 합쳐 중복 조회를 줄인다.
  const fromApi = await fetchMatchPoolFromApi(options?.force === true);
  // 서버 오류를 권한이 더 좁은 일반 조회 성공으로 바꾸지 않는다 — 그러면 상대 매물이
  // 삭제된 것처럼 보인다. 인증된 매칭 풀 응답이 없으면 실패로 돌려 기존 카드를 유지한다.
  if (!fromApi) return { ok: false };
  return {
    ok: true,
    customers: fromApi.customers.map(applyCustomerDueComplete),
    properties: fromApi.properties.map(applyPropertyDueComplete),
  };
}

/** 캐시와 진행 중 조회를 비우고 열린 상세가 다시 읽도록 알린다. */
export function invalidateMatchPoolCache(notify = true): void {
  matchPoolStore.invalidate();
  if (notify) emitMatchPoolEvent({ type: "changed" });
}

export async function saveListedProperties(
  properties: ListedProperty[]
): Promise<void> {
  const actor = await resolveActor();
  const supabase = createClient();
  const { data: existing, error: readError } = await supabase
    .from("listed_properties")
    .select("id, user_id")
    .eq("user_id", actor.userId)
    .is("deleted_at", null);
  throwIfError(readError, "매물 목록 조회 실패");

  const nextIds = new Set(properties.map((p) => p.id));
  for (const row of existing ?? []) {
    if (!nextIds.has(row.id as string)) {
      await softDeleteRow("listed_properties", row.id as string, "매물");
    }
  }
  for (const p of properties) {
    await upsertListedProperty(p);
  }
}

export async function upsertListedProperty(
  property: ListedProperty,
  opts?: UpsertEntityOptions
): Promise<ListedProperty[]> {
  const actor = await resolveActor();
  const workspaceId = await getWorkspaceId(actor.userId);
  const existing = await findRowOrThrow("listed_properties", property.id);
  const ownerId = existing?.user_id || actor.userId;
  const demo = isDemoEntityId(property.id);
  const state = planEntityWrite({
    incoming: property,
    existing: existingEntityState(existing),
    actorId: actor.userId,
    opts,
  });
  throwIfRestoreRejected(state.rejectReason, "매물");
  if (state.skipWrite) return peekProperties() ?? [property];
  const boundWorkspace = demo
    ? null
    : workspaceId || existing?.workspace_id || null;
  // 복구에서 고른 팀 공유는 팀 자격(워크스페이스 소속)이 없으면 OFF
  const shared = state.useRestoreRpc
    ? state.workspaceShared && Boolean(boundWorkspace)
    : state.workspaceShared;
  // 협업 공유 원본은 DB 컬럼 — payload 에 저장하지 않는다
  const { networkShared: _networkShared, ...propertyBody } = property;
  const folded = foldDoorPasswordsIntoNotes(propertyBody);
  const sanitized: ListedProperty = folded.hasPartnerAgency
    ? {
        ...folded,
        tenantPhone: "",
        landlordPhone: "",
        partnerAgencyShared: false,
      }
    : folded;
  const payload = withCreatorMeta(
    {
      ...sanitized,
      ...state.completion,
      workspaceShared: shared,
      partnerAgencyShared: sanitized.hasPartnerAgency
        ? false
        : Boolean(sanitized.partnerAgencyShared === true),
    },
    actor,
    boundWorkspace,
    existing
      ? {
          created_by: existing.created_by,
          created_by_name: existing.created_by_name,
        }
      : undefined
  );

  const rowBody = {
    id: payload.id,
    user_id: ownerId,
    workspace_id: existing?.workspace_id || boundWorkspace,
    created_by: payload.createdBy,
    created_by_name: payload.createdByName,
    workspace_shared: shared,
    // 신규 INSERT 에서만 — 기존 행 UPDATE 는 network_shared 를 건드리지 않는다
    ...(existing ? {} : { network_shared: state.insertNetworkShared }),
    payload,
    created_at: payload.createdAt,
    updated_at: payload.updatedAt,
    deleted_at: null,
  };
  const row = state.useRestoreRpc
    ? await callRestoreRpc(
        "listed_properties",
        payload.id,
        payload,
        "매물 복구 저장 실패",
        actor.userId,
        { networkShared: state.restoreNetworkShared, workspaceShared: shared }
      )
    : await writeEntityRow(
        "listed_properties",
        existing,
        rowBody,
        "매물 저장 실패"
      );
  // DB 가 돌려준 행(트리거 반영 후)을 기준으로 캐시를 갱신한다
  const saved = enrichProperty(row);
  upsertPropertyInCache(saved);
  if (saved.contractCompleted) {
    emitMatchPoolEvent({ type: "removed", table: "listed_properties", id: saved.id });
  }
  invalidateMatchPoolCache();
  postImmediateAlertDispatch({
    entityKind: "property",
    entityId: saved.id,
    label: saved.address?.trim() || saved.roomType?.trim() || "매물",
    workspaceId: saved.workspaceId ?? boundWorkspace,
    workspaceShared: saved.workspaceShared === true,
  });
  return peekProperties() ?? [saved];
}

/** 협업업체 공유만 변경 (팀 공유·알림 불변). 반환 행이 없으면 실패 */
export async function setListedPropertyNetworkShared(
  id: string,
  next: boolean
): Promise<ListedProperty> {
  const row = await updateOwnNetworkShared(
    "listed_properties",
    id,
    next,
    "매물 협업 공유 변경 실패"
  );
  const item = enrichProperty(row);
  upsertPropertyInCache(item);
  invalidateMatchPoolCache();
  return item;
}

/** 팀·협업 공유를 한 번에 해제 (028 RPC) */
export async function clearListedPropertyAllSharing(
  id: string
): Promise<ListedProperty> {
  const row = await callOwnerRpc(
    "set_entity_all_sharing_off",
    "listed_properties",
    id,
    "매물 공유 해제 실패"
  );
  const item = enrichProperty(row);
  upsertPropertyInCache(item);
  invalidateMatchPoolCache();
  return item;
}

/** 계약완료 (028 RPC) — 서버 시각 기록, 두 공유 OFF. 재요청해도 최초 완료 시각 유지 */
export async function completeListedPropertyContract(
  id: string
): Promise<ListedProperty> {
  const row = await callOwnerRpc(
    "complete_entity_contract",
    "listed_properties",
    id,
    "매물 계약완료 실패"
  );
  const item = enrichProperty(row);
  upsertPropertyInCache(item);
  emitMatchPoolEvent({ type: "removed", table: "listed_properties", id: item.id });
  invalidateMatchPoolCache();
  return item;
}

export async function deleteListedProperty(id: string): Promise<void> {
  if (await hideForeignSharedRow("listed_properties", id)) return;
  await assertNotSharedBeforeDelete("listed_properties", id, "매물 삭제 실패");
  await softDeleteRow("listed_properties", id, "매물");
  removePropertyFromCache(id);
  emitMatchPoolEvent({ type: "removed", table: "listed_properties", id });
  invalidateMatchPoolCache();
}

export async function getListedPropertyById(
  id: string
): Promise<ListedProperty | undefined> {
  const cached = findPropertyInCache(id);
  if (cached && isHiddenFromMe("listed_properties", id, cached.createdBy)) {
    removePropertyFromCache(id);
    return undefined;
  }
  if (cached) {
    try {
      const row = await findRow("listed_properties", id);
      if (!row || row.deleted_at) {
        removePropertyFromCache(id);
        return undefined;
      }
      if (isDemoEntityId(id)) {
        const userId = await requireUserId();
        if (row.user_id !== userId) {
          removePropertyFromCache(id);
          return undefined;
        }
      }
      const item = applyPropertyDueComplete(enrichProperty(row));
      upsertPropertyInCache(item);
      if (item.contractCompleted && !cached.contractCompleted) {
        void upsertListedProperty(item, { autoComplete: true }).catch(() => undefined);
      }
      return item;
    } catch {
      return applyPropertyDueComplete(cached);
    }
  }
  try {
    const row = await findRow("listed_properties", id);
    if (!row || row.deleted_at) return undefined;
    if (isHiddenFromMe("listed_properties", id, row.user_id)) return undefined;
    if (isDemoEntityId(id)) {
      const userId = await requireUserId();
      if (row.user_id !== userId) return undefined;
    }
    const item = applyPropertyDueComplete(enrichProperty(row));
    upsertPropertyInCache(item);
    if (
      item.contractCompleted &&
      !(row.payload as ListedProperty).contractCompleted
    ) {
      void upsertListedProperty(item, { autoComplete: true }).catch(() => undefined);
    }
    return item;
  } catch {
    return undefined;
  }
}

function persistDueSchedules(original: Schedule[], next: Schedule[]) {
  const changed = next.filter(
    (s, i) => s.visitCompleted && !original[i]?.visitCompleted
  );
  if (changed.length === 0) return;
  void Promise.all(
    changed.map((s) => upsertSchedule(s).catch(() => undefined))
  );
}

let schedulesInflight: EntityInflight<Schedule> | null = null;

async function fetchSchedulesList(): Promise<EntityListLoadResult<Schedule>> {
  const fetchKey = entityFetchKey();
  const fetchGen = getEntityGen("schedules");
  const userId = await getSessionUserId();
  if (userId) ensureEntityCacheUser(userId);
  const result = await listActivePayloads("schedules", enrichSchedule);
  // 계정·인증 세대가 바뀐 뒤 도착한 응답은 캐시에 쓰지 않음
  if (
    (fetchKey !== null && fetchKey !== entityFetchKey()) ||
    !isEntityGenCurrent("schedules", fetchGen)
  ) {
    // 저장·삭제·Realtime으로 더 새로운 상태가 있음 — 늦은 응답은 캐시에 쓰지 않음
    const sameAccount = fetchKey !== null && fetchKey === entityFetchKey();
    return { ok: false, stale: sameAccount, items: sameAccount ? (peekSchedules() ?? []) : [] };
  }
  if (!result.ok) {
    const cached = peekSchedules();
    if (cached === null) return { ok: false, items: [] };
    return {
      ok: false,
      items: cached.map(applyScheduleDueComplete),
    };
  }
  const next = result.items.map(applyScheduleDueComplete);
  persistDueSchedules(result.items, next);
  markEntityFetched("schedules");
  setSchedulesCache(next);
  return { ok: true, items: next };
}

export async function loadSchedulesList(): Promise<
  EntityListLoadResult<Schedule>
> {
  return joinEntityInflight(
    "schedules",
    schedulesInflight,
    () => retryStaleFirstLoad("schedules", fetchSchedulesList),
    (v, only) => {
      if (only && schedulesInflight !== only) return;
      schedulesInflight = v;
    }
  );
}

/** 화면 진입용 조회 — 15초 TTL 안이면 요청 생략. 강제 조회는 loadSchedulesList */
export function loadSchedulesListForEntry(): Promise<EntityListLoadResult<Schedule>> {
  return entryLoad("schedules", peekSchedules, loadSchedulesList);
}

export async function getSchedules(): Promise<Schedule[]> {
  const result = await loadSchedulesList();
  return result.items;
}

/** 세 버킷 모두 완전한 목록 조회에 성공했는지 반환 */
async function refreshAllEntityListsOk(): Promise<boolean> {
  const rs = await Promise.all([
    loadCustomersList(),
    loadListedPropertiesList(),
    loadSchedulesList(),
  ]);
  return rs.every((r) => r.ok);
}

export async function refreshAllEntityLists(): Promise<void> {
  await refreshAllEntityListsOk();
}

/** 재포커스·pageshow·Realtime 재연결 — 동시에 몰려도 한 번만 강제 조회(진행 중이면 합류, 직후 1.5초 내 생략) */
export const refreshEntityListsOnResume = createCoalescedRunner(
  async () => {
    if (!peekCurrentUser()?.id) return true;
    return refreshAllEntityListsOk();
  },
  1500,
  Date.now,
  // 계정·인증 세대·버킷 세대가 같을 때만 합류/생략
  () =>
    `${entityFetchKey()}:${getEntityGen("customers")}:${getEntityGen("properties")}:${getEntityGen("schedules")}`
);

function asRealtimeRow(
  record: Record<string, unknown> | null | undefined
): RowMeta | null {
  if (!record || typeof record.id !== "string" || !record.id) return null;
  return {
    id: record.id,
    user_id: String(record.user_id ?? ""),
    workspace_id: (record.workspace_id as string | null) ?? null,
    created_by: (record.created_by as string | null) ?? null,
    created_by_name: String(record.created_by_name ?? ""),
    deleted_at: (record.deleted_at as string | null) ?? null,
    workspace_shared: Boolean(record.workspace_shared),
    network_shared: record.network_shared === true,
    payload: record.payload,
  };
}

function removeRealtimeId(table: EntityTable, id: string) {
  if (table === "customers") removeCustomerFromCache(id);
  else if (table === "listed_properties") removePropertyFromCache(id);
  else removeScheduleFromCache(id);
}

/** 실시간 행 변경 → entityCache만 고침 (화면별 재조회 없음) */
export async function applyRealtimeEntityChange(input: {
  table: string;
  eventType: string;
  newRecord?: Record<string, unknown> | null;
  oldRecord?: Record<string, unknown> | null;
}): Promise<void> {
  const table = input.table as EntityTable;
  if (
    table !== "customers" &&
    table !== "listed_properties" &&
    table !== "schedules"
  ) {
    return;
  }

  bumpEntityGen(
    table === "customers"
      ? "customers"
      : table === "listed_properties"
        ? "properties"
        : "schedules"
  );
  const event = input.eventType.toUpperCase();
  const id =
    (typeof input.newRecord?.id === "string" && input.newRecord.id) ||
    (typeof input.oldRecord?.id === "string" && input.oldRecord.id) ||
    "";
  if (!id) return;

  // 고객·매물의 상태 변경(삭제·계약완료 포함)은 열린 매칭 목록에 반영한다.
  // 비공개 원본은 전달하지 않고 매칭 풀을 다시 읽게만 한다.
  if (table === "customers" || table === "listed_properties") {
    if (
      isRemovalChange({
        eventType: event,
        deletedAt: (input.newRecord?.deleted_at as string | null | undefined) ?? null,
        payload: input.newRecord?.payload,
      })
    ) {
      emitMatchPoolEvent({ type: "removed", table, id });
    }
    invalidateMatchPoolCache();
  }

  if (event === "DELETE") {
    unhideSharedEntity(hideBucketForTable(table), id);
    removeRealtimeId(table, id);
    return;
  }

  const row = asRealtimeRow(input.newRecord);
  if (!row) {
    removeRealtimeId(table, id);
    return;
  }

  if (row.deleted_at) {
    unhideSharedEntity(hideBucketForTable(table), id);
    removeRealtimeId(table, id);
    return;
  }

  if (isDemoEntityId(row.id)) {
    const userId = await getSessionUserId();
    if (
      !userId ||
      row.user_id !== userId ||
      isDemoHiddenForUser(peekCurrentUser())
    ) {
      removeRealtimeId(table, id);
      return;
    }
  }

  if (!(await canAccessEntityRow(row))) {
    unhideSharedEntity(hideBucketForTable(table), id);
    removeRealtimeId(table, id);
    return;
  }

  const viewerId = await getSessionUserId();
  if (
    viewerId &&
    row.user_id !== viewerId &&
    isSharedEntityHidden(hideBucketForTable(table), id)
  ) {
    removeRealtimeId(table, id);
    return;
  }

  if (!row.payload || typeof row.payload !== "object") return;

  if (table === "customers") {
    upsertCustomerInCache(applyCustomerDueComplete(enrichCustomer(row)));
  } else if (table === "listed_properties") {
    upsertPropertyInCache(applyPropertyDueComplete(enrichProperty(row)));
  } else {
    upsertScheduleInCache(applyScheduleDueComplete(enrichSchedule(row)));
  }
}

export async function saveSchedules(schedules: Schedule[]): Promise<void> {
  const actor = await resolveActor();
  const supabase = createClient();
  const { data: existing, error: readError } = await supabase
    .from("schedules")
    .select("id")
    .eq("user_id", actor.userId)
    .is("deleted_at", null);
  throwIfError(readError, "일정 목록 조회 실패");

  const nextIds = new Set(schedules.map((s) => s.id));
  for (const row of existing ?? []) {
    if (!nextIds.has(row.id as string)) {
      await softDeleteRow("schedules", row.id as string, "일정");
    }
  }
  for (const s of schedules) {
    await upsertSchedule(s);
  }
}

export async function upsertSchedule(schedule: Schedule): Promise<Schedule[]> {
  const actor = await resolveActor();
  const workspaceId = await getWorkspaceId(actor.userId);
  const existing = await findRow("schedules", schedule.id);
  const ownerId = existing?.user_id || actor.userId;
  const demo = isDemoEntityId(schedule.id);
  const boundWorkspace = demo
    ? null
    : workspaceId || existing?.workspace_id || null;
  const payload = withCreatorMeta(
    {
      ...schedule,
      workspaceShared: schedule.workspaceShared ?? false,
    },
    actor,
    boundWorkspace,
    existing
      ? {
          created_by: existing.created_by,
          created_by_name: existing.created_by_name,
        }
      : undefined
  );

  const rowBody = {
    id: payload.id,
    user_id: ownerId,
    workspace_id: existing?.workspace_id || boundWorkspace,
    created_by: payload.createdBy,
    created_by_name: payload.createdByName,
    workspace_shared: Boolean(payload.workspaceShared),
    payload,
    created_at: payload.createdAt,
    updated_at: payload.updatedAt,
    deleted_at: null,
  };
  await writeEntityRow("schedules", existing, rowBody, "일정 저장 실패");
  const saved: Schedule = {
    ...payload,
    workspaceId: boundWorkspace || undefined,
  };
  upsertScheduleInCache(saved);
  const shared = Boolean(payload.workspaceShared);
  postImmediateAlertDispatch({
    entityKind: "schedule",
    entityId: saved.id,
    label:
      saved.guestName?.trim() ||
      saved.title?.trim() ||
      "방문 일정",
    workspaceId: boundWorkspace,
    workspaceShared: shared,
  });
  return peekSchedules() ?? [saved];
}

export async function deleteSchedule(id: string): Promise<void> {
  if (await hideForeignSharedRow("schedules", id)) return;
  await softDeleteRow("schedules", id, "일정");
  removeScheduleFromCache(id);
}

export async function getScheduleById(
  id: string
): Promise<Schedule | undefined> {
  const cached = findScheduleInCache(id);
  if (cached && isHiddenFromMe("schedules", id, cached.createdBy)) {
    removeScheduleFromCache(id);
    return undefined;
  }
  if (cached) {
    void (async () => {
      try {
        const row = await findRow("schedules", id);
        if (!row || row.deleted_at) {
          removeScheduleFromCache(id);
          return;
        }
        if (isDemoEntityId(id)) {
          const userId = await requireUserId();
          if (row.user_id !== userId) {
            removeScheduleFromCache(id);
            return;
          }
        }
        const item = applyScheduleDueComplete(enrichSchedule(row));
        upsertScheduleInCache(item);
        if (item.visitCompleted && !cached.visitCompleted) {
          void upsertSchedule(item).catch(() => undefined);
        }
      } catch {
        /* ignore */
      }
    })();
    return applyScheduleDueComplete(cached);
  }
  try {
    const row = await findRow("schedules", id);
    if (!row || row.deleted_at) return undefined;
    if (isHiddenFromMe("schedules", id, row.user_id)) return undefined;
    if (isDemoEntityId(id)) {
      const userId = await requireUserId();
      if (row.user_id !== userId) return undefined;
    }
    const item = applyScheduleDueComplete(enrichSchedule(row));
    upsertScheduleInCache(item);
    if (item.visitCompleted && !(row.payload as Schedule).visitCompleted) {
      void upsertSchedule(item).catch(() => undefined);
    }
    return item;
  } catch {
    return undefined;
  }
}

export async function getSchedulesByCustomer(
  customerId: string
): Promise<Schedule[]> {
  const all = await getSchedules();
  return all.filter((s) => s.customerId === customerId);
}

export async function setScheduleWorkspaceShared(
  id: string,
  shared: boolean
): Promise<Schedule | undefined> {
  const schedule = await getScheduleById(id);
  if (!schedule) return undefined;
  const next = {
    ...schedule,
    workspaceShared: shared,
    updatedAt: new Date().toISOString(),
  };
  await upsertSchedule(next);
  return next;
}

/** 네비 앱 '항상 사용' 유지 기간 */
export const NAVI_REMEMBER_DAYS = 15;

const VALID_NAVI_APPS = new Set([
  "kakaonavi",
  "tmap",
  "navermap",
  "kakaomap",
]);

export function isActiveNaviPreference(
  pref: NaviPreference | null | undefined
): pref is NaviPreference {
  if (!pref?.remember || !pref.app) return false;
  if (!VALID_NAVI_APPS.has(pref.app)) return false;
  if (pref.app === "kakaonavi") return false;
  if (!pref.savedAt) return false;
  const saved = Date.parse(pref.savedAt);
  if (!Number.isFinite(saved)) return false;
  const ttlMs = NAVI_REMEMBER_DAYS * 24 * 60 * 60 * 1000;
  return Date.now() - saved < ttlMs;
}

export async function getNaviPreference(): Promise<NaviPreference | null> {
  try {
    const userId = await requireUserId();
    const supabase = createClient();
    const { data, error } = await supabase
      .from("profiles")
      .select("navi_preference")
      .eq("id", userId)
      .maybeSingle();

    if (error || !data?.navi_preference) return null;
    const pref = data.navi_preference as NaviPreference;
    if (!isActiveNaviPreference(pref)) {
      void supabase
        .from("profiles")
        .update({ navi_preference: null })
        .eq("id", userId);
      return null;
    }
    return pref;
  } catch {
    return null;
  }
}

export async function setNaviPreference(
  app: NaviApp,
  remember: boolean
): Promise<void> {
  const userId = await requireUserId();
  const supabase = createClient();
  const { error } = await supabase
    .from("profiles")
    .update({
      navi_preference: remember
        ? {
            app,
            remember: true,
            savedAt: new Date().toISOString(),
          }
        : null,
    })
    .eq("id", userId);
  throwIfError(error, "네비 설정 저장 실패");
}

export async function clearNaviPreference(): Promise<void> {
  const userId = await requireUserId();
  const supabase = createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ navi_preference: null })
    .eq("id", userId);
  throwIfError(error, "네비 설정 초기화 실패");
}

export async function touchRecentCustomer(customerId: string): Promise<void> {
  try {
    const userId = await requireUserId();
    const supabase = createClient();
    const { data } = await supabase
      .from("profiles")
      .select("recent_customer_ids")
      .eq("id", userId)
      .maybeSingle();

    const ids = (
      (data?.recent_customer_ids as string[] | null) ?? []
    ).filter((id) => id !== customerId);
    ids.unshift(customerId);

    await supabase
      .from("profiles")
      .update({ recent_customer_ids: ids.slice(0, 20) })
      .eq("id", userId);
  } catch {
    /* ignore */
  }
}

export async function getRecentCustomers(): Promise<Customer[]> {
  try {
    const userId = await requireUserId();
    const supabase = createClient();
    const { data } = await supabase
      .from("profiles")
      .select("recent_customer_ids")
      .eq("id", userId)
      .maybeSingle();

    const ids = (data?.recent_customer_ids as string[] | null) ?? [];
    const customers = await getCustomers();
    const map = new Map(customers.map((c) => [c.id, c]));
    const recent = ids.map((id) => map.get(id)).filter(Boolean) as Customer[];
    if (recent.length > 0) return recent;
    return customers.slice(0, 10);
  } catch {
    return [];
  }
}

export async function getDemoSeedVersion(): Promise<string | null> {
  try {
    const userId = await requireUserId();
    const supabase = createClient();
    const { data } = await supabase
      .from("profiles")
      .select("demo_seed_version")
      .eq("id", userId)
      .maybeSingle();

    return data?.demo_seed_version ?? null;
  } catch {
    return null;
  }
}

export async function setDemoSeedVersion(version: string): Promise<void> {
  try {
    const userId = await requireUserId();
    const supabase = createClient();
    await supabase
      .from("profiles")
      .update({ demo_seed_version: version })
      .eq("id", userId);
  } catch {
    /* ignore */
  }
}
