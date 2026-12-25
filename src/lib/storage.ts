"use client";

import { verifyNetworkAppointment } from "./scheduleNetworkSave";
import { assertScheduleEditBase, assertScheduleWrite, privateNetworkSchedule, scheduleRowShared, SCHEDULE_CHANGED } from "./scheduleNetworkPolicy";
import { networkScheduleKind } from "./scheduleNetworkProperties";
import { canPreviewOwnDetail } from "./detailLoad";
import { SCHEDULE_LABEL, scheduleUpcomingFilter, validDate } from "@/lib/scheduleAgenda";
import { todayISO } from "./date";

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
  subscribeAuthChange,
} from "./auth";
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
  commitEntityServerList,
  markEntityFetchFailed,
  peekCustomers,
  peekProperties,
  peekSchedules,
  removeCustomerFromCache,
  removePropertyFromCache,
  removeScheduleFromCache,
  upsertCustomerInCache,
  upsertPropertyInCache,
  upsertScheduleInCache,
} from "./entityCache";
import { isFullResponse, rowShareGenerationOrUndefined } from "./listCompleteness";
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
import { emitMatchCountsDiscard, emitMatchPoolEvent, getMatchPoolAuthLossGen, isRemovalChange } from "./matchPoolFreshness";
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
  /** 038 — 고객만. 서버가 공유가 켜질 때마다 올리는 세대 (bigint 는 문자열일 수 있음) */
  workspace_share_generation?: number | string | null;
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

async function getWorkspaceId(userId: string, strict = false): Promise<string | null> {
  if (
    workspaceIdCache &&
    workspaceIdCache.userId === userId &&
    Date.now() - workspaceIdCache.at < WORKSPACE_ID_TTL_MS
  ) {
    return workspaceIdCache.workspaceId;
  }
  try {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("workspace_members")
      .select("workspace_id")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throwIfError(error, "팀 확인 실패");
    const workspaceId = (data?.workspace_id as string | undefined) ?? null;
    workspaceIdCache = { userId, workspaceId, at: Date.now() };
    return workspaceId;
  } catch (error) {
    if (strict) throw error;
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
  const createdByName =
    existing?.created_by_name?.trim() ||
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
    preserveAgencySnapshots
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

/** 038·040 미적용 DB — 세대 컬럼 없이 조회 (한 번 감지하면 세션 동안 유지) */
let genColumnMissing = false;
/** 047 미적용 DB — 일정의 세대 컬럼만 빼고 조회한다(고객·매물의 038·040 세대는 그대로 유지) */
let scheduleGenColumnMissing = false;

async function withGenFallback<R extends { error: { message?: string } | null }>(
  fn: () => PromiseLike<R>,
  table?: EntityTable
): Promise<R> {
  const isSchedule = table === "schedules";
  const first = await fn();
  if (
    first.error &&
    !(isSchedule ? scheduleGenColumnMissing : genColumnMissing) &&
    (first.error.message || "").includes("workspace_share_generation")
  ) {
    if (isSchedule) scheduleGenColumnMissing = true;
    else genColumnMissing = true;
    return await fn();
  }
  return first;
}

export function rowShareGeneration(row: {
  workspace_share_generation?: number | string | null;
}): number {
  const n =
    typeof row.workspace_share_generation === "string"
      ? Number(row.workspace_share_generation)
      : row.workspace_share_generation;
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function baseSelectCols(withShared: boolean, table: EntityTable) {
  return (
    "id, user_id, workspace_id, created_by, created_by_name, deleted_at, payload" +
    (withShared ? ", workspace_shared" : "") +
    (withShared && !(table === "schedules" ? scheduleGenColumnMissing : genColumnMissing)
      ? ", workspace_share_generation"
      : "") +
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
  id: string,
  strictAccess = false
): Promise<RowMeta | null> {
  const supabase = createClient();
  const trySelect = (withShared: boolean) =>
    withGenFallback(() =>
      supabase
        .from(table)
        .select(
          baseSelectCols(withShared && hasWorkspaceSharedColumn(table), table)
        )
        .eq("id", id)
        .maybeSingle(),
      table
    );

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
  if (!(await canAccessEntityRow(table, row, strictAccess))) return null;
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
  const run = (body: Record<string, unknown>, withShared: boolean) =>
    withGenFallback(() => runOnce(body, withShared), table);
  const runOnce = async (body: Record<string, unknown>, withShared: boolean) => {
    const cols = baseSelectCols(withShared && hasWorkspaceSharedColumn(table), table);
    if (existing) {
      const {
        user_id: _userId,
        id: _id,
        workspace_id: _workspaceId,
        created_at: _createdAt,
        ...patch
      } = body;
      const update = supabase.from(table).update(patch)
        .eq("user_id", existing.user_id).eq("id", existing.id);
      if (table === "schedules" && (networkScheduleKind((existing.payload as Schedule).scheduleKind) ||
          networkScheduleKind((body.payload as Schedule).scheduleKind))) {
        // A concurrent share or edit must not publish or overwrite a private copy.
        const stamp = (existing.payload as Schedule).updatedAt;
        if (stamp != null) update.eq("payload->>updatedAt", stamp);
        else update.is("payload->>updatedAt", null);
        update.is("deleted_at", null);
        if (existing.workspace_shared != null) update.eq("workspace_shared", existing.workspace_shared);
      }
      return update.select(cols).maybeSingle();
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
async function canAccessEntityRow(table: EntityTable, row: RowMeta, strict = false): Promise<boolean> {
  try {
    const userId = await getSessionUserId();
    if (!userId) { if (strict) throw new Error("세션 확인 실패"); return false; }
    if (row.user_id === userId) return true;
    const payloadShared = Boolean(
      (row.payload as { workspaceShared?: boolean } | null)?.workspaceShared
    );
    const shared = table === "schedules"
      ? scheduleRowShared(row.workspace_shared, payloadShared)
      : row.workspace_shared === true || payloadShared;
    if (!shared || !row.workspace_id) return false;
    const myWorkspace = await getWorkspaceId(userId, strict);
    return Boolean(myWorkspace && myWorkspace === row.workspace_id);
  } catch (error) {
    if (strict) throw error;
    return false;
  }
}

/**
 * 소유자 영구 삭제 — DB RPC(permanent_delete_entity)가 소유자 검증, 공유 중 차단,
 * 연결 일정 원자적 삭제, 최소 메타 삭제 로그 기록을 한 트랜잭션으로 처리한다.
 * 반환값은 실제 삭제된 행 수(고객이면 연결 일정 포함).
 */
/** 방금 내가 삭제한 항목 id — 삭제 직후 화면이 다시 조회해도 "삭제된 항목" 안내를 띄우지 않기 위함 */
const justDeletedIds = new Map<string, number>();
const JUST_DELETED_MS = 15_000;

function markJustDeleted(id: string) {
  justDeletedIds.set(id, Date.now());
}

export function wasJustDeletedByMe(id: string): boolean {
  const at = justDeletedIds.get(id);
  if (at == null) return false;
  if (Date.now() - at > JUST_DELETED_MS) {
    justDeletedIds.delete(id);
    return false;
  }
  return true;
}

/** 삭제되었거나 볼 수 없는 항목으로 들어왔을 때 안내 문구 */
export const ENTITY_GONE_NOTICE = "삭제되었거나 볼 수 없는 항목입니다.";

/** 확인한 연결 일정 수와 실제가 달라 삭제하지 않았다 — 호출부가 재확인을 띄운다 */
export const LINKED_SCHEDULES_CHANGED =
  "연결된 방문 일정이 변경되었습니다. 다시 확인해 주세요.";

async function permanentDeleteRow(
  table: EntityTable,
  id: string,
  entityLabel: string,
  expectedLinkedIds?: string[]
): Promise<number> {
  const supabase = createClient();
  const { data, error } = await supabase.rpc("permanent_delete_entity", {
    p_table: table,
    p_id: id,
    p_expected_linked_ids: expectedLinkedIds ?? null,
  });
  if (error) {
    const msg = error.message ?? "";
    if (msg.includes("linked schedules changed")) {
      throw new Error(LINKED_SCHEDULES_CHANGED);
    }
    if (msg.includes("daily delete limit")) {
      throw new Error(
        `${entityLabel} 삭제 실패: ${entityLabel}은(는) 하루에 3건까지만 삭제할 수 있어요. 내일 다시 해 주세요.`
      );
    }
    if (msg.includes("linked schedule is shared")) {
      throw new Error(
        `${entityLabel} 삭제 실패: 연결된 방문 일정의 공유를 먼저 해제해 주세요.`
      );
    }
    if (msg.includes("shared")) {
      throw new Error(
        `${entityLabel} 삭제 실패: 공유를 모두 끈 후 삭제할 수 있습니다.`
      );
    }
    if (msg.includes("not found") || error.code === "P0002") {
      throw new Error(`${entityLabel} 삭제 권한이 없거나 이미 삭제되었습니다.`);
    }
    throwIfError(error, `${entityLabel} 삭제 실패`);
  }
  markJustDeleted(id);
  return typeof data === "number" ? data : 1;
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
  hideSharedEntity(
    hideBucketForTable(table),
    id,
    table !== "schedules" ? rowShareGeneration(row) : 0
  );
  if (table === "customers") removeCustomerFromCache(id);
  else if (table === "listed_properties") removePropertyFromCache(id);
  else removeScheduleFromCache(id);
  return true;
}

type ListFetchResult<T> =
  | {
      ok: true;
      items: T[];
      /**
       * false: 팀 확인 실패(workspace 조회 오류)·공유 결과가 정확한 전체 건수보다 적음(PostgREST 최대 행 절단 등).
       * 목록과 캐시는 기존대로 쓰되, 이 결과로 '공유 대상 없음'(알림 이력 정리)을 판단하지 않는다.
       */
      complete: boolean;
    }
  | { ok: false };


async function listActivePayloads<T>(
  table: EntityTable,
  mapRow: (row: RowMeta) => T,
  options: { ownScheduleFrom?: string; readOnly?: boolean } = {}
): Promise<ListFetchResult<T>> {
  const ownScheduleFrom =
    table === "schedules" && options.ownScheduleFrom && validDate(options.ownScheduleFrom)
      ? options.ownScheduleFrom
      : null;
  try {
    // anon 폴백 방지 — 토큰을 세션에 올린 뒤 조회
    const { getAccessToken } = await import("./auth");
    const token = await getAccessToken();
    // 토큰·네트워크 실패 시 빈 배열로 덮어쓰지 않음 (호출부에서 이전 캐시 유지)
    if (!token) return { ok: false };

    const userId = await requireUserId();
    // 팀 확인 오류(null 로 바뀜)는 '팀 없음'과 다르다 — 목록은 기존대로 쓰되 완전한 목록으로 보지 않는다
    let complete = true;
    let workspaceId: string | null = null;
    try {
      workspaceId = await getWorkspaceId(userId, true);
    } catch {
      complete = false;
    }
    const supabase = createClient();
    const canSharedCol = hasWorkspaceSharedColumn(table);

    const selectOwn = (withSharedCol: boolean) =>
      withGenFallback(() => {
        const base = supabase
          .from(table)
          .select(baseSelectCols(withSharedCol && canSharedCol, table), { count: "exact" })
          .eq("user_id", userId)
          .is("deleted_at", null);
        return (ownScheduleFrom ? base.or(scheduleUpcomingFilter(ownScheduleFrom)) : base).order(
          "updated_at",
          { ascending: false }
        );
      }, table);

    let { data, error, count: ownCount } = await selectOwn(canSharedCol);
    if (
      error &&
      (table === "listed_properties" || table === "customers") &&
      isMissingWorkspaceSharedColumn(error)
    ) {
      ({ data, error, count: ownCount } = await selectOwn(false));
    }
    if (error || !data) return { ok: false };
    if (!isFullResponse(ownCount, data.length)) complete = false;

    const ownRows = data as unknown as RowMeta[];
    const byId = new Map(ownRows.map((r) => [r.id, r]));

    // 팀 공유 행 (다른 회원) — workspace_shared = true 만
    if (workspaceId && canSharedCol) {
      const shared = await withGenFallback(() =>
        supabase
          .from(table)
          .select(baseSelectCols(true, table), { count: "exact" })
          .eq("workspace_id", workspaceId)
          .eq("workspace_shared", true)
          .is("deleted_at", null)
          .order("updated_at", { ascending: false }),
        table
      );
      // 팀 조회 실패를 성공으로 처리하지 않음 — 공유 항목이 빠진 부분 목록이 캐시되지 않게
      if (shared.error || !shared.data) return { ok: false };
      // 최대 행 수에서 잘린 공유 결과는 목록은 쓰되 부재 판단 근거로는 쓰지 않는다
      if (!isFullResponse(shared.count, shared.data.length)) complete = false;
      for (const row of shared.data as unknown as RowMeta[]) {
        if (!byId.has(row.id)) byId.set(row.id, row);
      }
    }

    const rows = [...byId.values()];

    ensureTeamShareHidesUser(userId);
    const bucket = hideBucketForTable(table);
    const liveForeignIds = rows
      .filter((row) => row.user_id !== userId)
      .map((row) => row.id);
    // 완전한 목록일 때만 정리 — 팀 조회 실패·부분 목록이면 누락된 숨김 기록을 지우지 않는다
    if (complete && !options.readOnly) pruneHiddenToLiveIds(bucket, liveForeignIds);
    const visible = rows.filter(
      (row) =>
        row.user_id === userId ||
        !isSharedEntityHidden(
          bucket,
          row.id,
          table !== "schedules" ? rowShareGeneration(row) : 0
        )
    );

    return { ok: true, items: visible.map(mapRow), complete };
  } catch {
    return { ok: false };
  }
}

/** 매칭 풀 — 본인 진행 건 + 팀 공유 건만(API 실패 시 대체 경로). 리스트 표시용 아님 */
async function listWorkspaceMatchPoolPayloads<T>(
  table: EntityTable,
  mapRow: (row: RowMeta) => T
): Promise<ListFetchResult<T>> {
  if (table === "schedules") return { ok: true, items: [], complete: true };
  try {
    const { getAccessToken } = await import("./auth");
    const token = await getAccessToken();
    if (!token) return { ok: false };

    const userId = await requireUserId();
    const workspaceId = await getWorkspaceId(userId);
    const supabase = createClient();
    const canSharedCol = hasWorkspaceSharedColumn(table);

    const selectOwn = (withSharedCol: boolean) =>
      withGenFallback(() =>
        supabase
          .from(table)
          .select(baseSelectCols(withSharedCol && canSharedCol, table))
          .eq("user_id", userId)
          .is("deleted_at", null)
          .order("updated_at", { ascending: false })
      );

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
      const workspaceRows = await withGenFallback(() =>
        supabase
          .from(table)
          .select(baseSelectCols(true, table))
          .eq("workspace_id", workspaceId)
          .eq("workspace_shared", true)
          .is("deleted_at", null)
          .order("updated_at", { ascending: false })
      );
      // 팀 공유 조회 실패를 부분 결과로 숨기지 않는다
      if (workspaceRows.error || !workspaceRows.data) return { ok: false };
      for (const row of workspaceRows.data as unknown as RowMeta[]) {
        if (!byId.has(row.id)) byId.set(row.id, row);
      }
    }

    const rows = [...byId.values()].filter((row) =>
      canEnterMatchPool(row, userId)
    );

    return { ok: true, items: rows.map(mapRow), complete: true };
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
    workspaceShareGeneration: rowShareGenerationOrUndefined(row),
    ownerUserId: row.user_id,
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
    workspaceShareGeneration: rowShareGenerationOrUndefined(row),
    ownerUserId: row.user_id,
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

function omitServerScheduleFields<T extends Schedule>(s: T): T {
  const { workspaceShareGeneration: _g, ownerUserId: _o, ...rest } = s;
  void _g;
  void _o;
  return rest as T;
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
    // 047 — 서버가 관리하는 세대·소유자. payload 값이 아니라 항상 DB 행에서 읽는다(미적용 DB 는 세대 미확정/소유자만)
    workspaceShareGeneration: rowShareGenerationOrUndefined(row),
    ownerUserId: row.user_id,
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
    markEntityFetchFailed("customers");
    const cached = peekCustomers();
    if (cached === null) return { ok: false, items: [] };
    return {
      ok: false,
      items: cached.map(applyCustomerDueComplete),
    };
  }
  const next = result.items.map(applyCustomerDueComplete);
  persistDueCustomers(result.items, next);
  commitEntityServerList("customers", next, undefined, result.complete);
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
  // 목록 차집합으로 행을 삭제하지 않는다 — 삭제는 deleteCustomer(영구 삭제 확인) 로만.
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
  const state = planEntityWrite({
    incoming: customer,
    existing: existingEntityState(existing),
    actorId: actor.userId,
    opts,
  });
  throwIfRestoreRejected(state.rejectReason, "고객");
  if (state.skipWrite) return peekCustomers() ?? [customer];
  const boundWorkspace = workspaceId || existing?.workspace_id || null;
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
  if (existing?.workspace_shared === true && saved.workspaceShared !== true) emitMatchCountsDiscard("access");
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
  if (!next) emitMatchCountsDiscard("access");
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
  emitMatchCountsDiscard("access");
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
  table: EntityTable,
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

export async function deleteCustomer(
  id: string,
  expectedLinkedIds?: string[]
): Promise<void> {
  if (await hideForeignSharedRow("customers", id)) return;
  // 연결 일정 삭제 전에 먼저 확인한다
  await assertNotSharedBeforeDelete("customers", id, "고객 삭제 실패");
  // 연결 일정은 DB 함수가 같은 트랜잭션에서 함께 삭제한다(공유 중 일정이 있으면 전체 차단).
  const related = await getSchedulesByCustomer(id);
  const me = (await resolveActor()).userId;
  // 확인 목록이 없으면 현재 본인 연결 일정 id 로 채운다(DB 는 목록 없이 삭제하지 않는다)
  const confirmed =
    expectedLinkedIds ??
    related.filter((s) => !s.createdBy || s.createdBy === me).map((s) => s.id);
  await permanentDeleteRow("customers", id, "고객", confirmed);
  // DB 가 실제로 지운 본인 연결 일정만 캐시에서 제거(타인 일정은 그대로 유지)
  const removed = new Set(confirmed);
  for (const s of related) if (removed.has(s.id)) removeScheduleFromCache(s.id);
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

function isHiddenFromMe(
  table: EntityTable,
  id: string,
  ownerUserId?: string | null,
  generation = 0
) {
  const myId = peekCurrentUser()?.id;
  if (!myId || !ownerUserId || ownerUserId === myId) return false;
  ensureTeamShareHidesUser(myId);
  return isSharedEntityHidden(hideBucketForTable(table), id, generation);
}

/** 상세 화면의 캐시는 최근 서버 목록 조회로 확인된 현재 계정의 원본만 미리 표시한다. */
export function peekOwnCustomerDetail(id: string, userId: string | null): Customer | undefined {
  const item = findCustomerInCache(id);
  return canPreviewOwnDetail(item, userId, isEntityFresh("customers", userId)) ? item : undefined;
}

export function peekOwnPropertyDetail(id: string, userId: string | null): ListedProperty | undefined {
  const item = findPropertyInCache(id);
  return canPreviewOwnDetail(item, userId, isEntityFresh("properties", userId)) ? item : undefined;
}

/** 상세 조회는 기존 getById와 달리 네트워크 실패를 부재로 처리하지 않는다. */
export async function loadCustomerDetail(id: string, userId: string): Promise<Customer | undefined> {
  const epoch = getAuthEpoch();
  const generation = getEntityGen("customers");
  const row = await findRowOrThrow("customers", id, true);
  if (getAuthEpoch() !== epoch || peekCurrentUser()?.id !== userId) throw new Error("계정 변경");
  if (!row || row.deleted_at || isHiddenFromMe("customers", id, row.user_id, rowShareGeneration(row))) {
    if (isEntityGenCurrent("customers", generation)) removeCustomerFromCache(id);
    return undefined;
  }
  const item = applyCustomerDueComplete(enrichCustomer(row));
  if (isEntityGenCurrent("customers", generation)) {
    upsertCustomerInCache(item);
    if (item.contractCompleted && !(row.payload as Customer).contractCompleted) {
      void upsertCustomer(item, { autoComplete: true }).catch(() => undefined);
    }
  }
  return item;
}

/**
 * 일정에 연결된 원본 매물의 상태. missing 은 서버에서 없음·접근 불가를 확인한 것만이며,
 * 내가 목록에서 숨긴 팀원 매물은 hidden 이다. 조회·세션 확인에 실패하면 throw 한다.
 */
export async function checkPropertySource(id: string, userId: string): Promise<"found" | "hidden" | "missing"> {
  const epoch = getAuthEpoch();
  const generation = getEntityGen("properties");
  const row = await findRowOrThrow("listed_properties", id, true);
  // 세션이 풀리면 오류 없이 빈값이 올 수 있어, 없음으로 판단하기 전에 확인한다.
  const sessionUser = await getSessionUserId();
  if (getAuthEpoch() !== epoch || sessionUser !== userId || peekCurrentUser()?.id !== userId) throw new Error("계정 변경");
  if (!row || row.deleted_at) {
    if (isEntityGenCurrent("properties", generation)) removePropertyFromCache(id);
    return "missing";
  }
  return isHiddenFromMe("listed_properties", id, row.user_id, rowShareGeneration(row)) ? "hidden" : "found";
}

export async function loadPropertyDetail(id: string, userId: string): Promise<ListedProperty | undefined> {
  const epoch = getAuthEpoch();
  const generation = getEntityGen("properties");
  const row = await findRowOrThrow("listed_properties", id, true);
  if (getAuthEpoch() !== epoch || peekCurrentUser()?.id !== userId) throw new Error("계정 변경");
  if (!row || row.deleted_at || isHiddenFromMe("listed_properties", id, row.user_id, rowShareGeneration(row))) {
    if (isEntityGenCurrent("properties", generation)) removePropertyFromCache(id);
    return undefined;
  }
  const item = applyPropertyDueComplete(enrichProperty(row));
  if (isEntityGenCurrent("properties", generation)) {
    upsertPropertyInCache(item);
    if (item.contractCompleted && !(row.payload as ListedProperty).contractCompleted) {
      void upsertListedProperty(item, { autoComplete: true }).catch(() => undefined);
    }
  }
  return item;
}

export async function getCustomerById(
  id: string
): Promise<Customer | undefined> {
  let cached = findCustomerInCache(id);
  if (
    cached &&
    isHiddenFromMe(
      "customers",
      id,
      cached.ownerUserId ?? cached.createdBy,
      cached.workspaceShareGeneration ?? 0
    )
  ) {
    // 캐시의 세대가 오래됐을 수 있다(재공유) — 서버 행의 세대로 다시 판단한다
    removeCustomerFromCache(id);
    cached = undefined;
  }
  if (cached) {
    const cachedBefore = cached;
    void (async () => {
      try {
        const row = await findRow("customers", id);
        if (!row || row.deleted_at) {
          removeCustomerFromCache(id);
          return;
        }
        const item = applyCustomerDueComplete(enrichCustomer(row));
        upsertCustomerInCache(item);
        if (item.contractCompleted && !cachedBefore.contractCompleted) {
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
    if (isHiddenFromMe("customers", id, row.user_id, rowShareGeneration(row))) return undefined;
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

/** 등록 전 중복 확인만 수행한다. 캐시 반영·계약 자동 완료·숨김 기록 정리를 하지 않는다. */
/** 저장한 원본에 직접 입력한 항목이 남아 있는지 다시 확인한다. */
export async function assertVisitRegistrationSource(userId: string, scheduleId: string, visitId: string) {
  const row = await findRowOrThrow("schedules", scheduleId, true);
  const schedule = row?.payload as Schedule | undefined;
  const visit = schedule?.properties?.find(p => p.id === visitId);
  if (!row || row.deleted_at || row.user_id !== userId || peekCurrentUser()?.id !== userId ||
      schedule?.scheduleKind !== "visit" || !visit?.visitScheduleOnly || visit.listedFromId || visit.visitExternalId) {
    throw new Error("원래 방문 일정을 확인할 수 없어요. 일정 목록에서 다시 확인해 주세요.");
  }
}

export async function readVisitRegistrationListings(userId: string): Promise<ListedProperty[] | null> {
  const key = entityFetchKey();
  const gen = getEntityGen("properties");
  if (!key || peekCurrentUser()?.id !== userId) return null;
  const result = await listActivePayloads("listed_properties", enrichProperty, { readOnly: true });
  if (!result.ok || !result.complete || key !== entityFetchKey() ||
      !isEntityGenCurrent("properties", gen)) return null;
  return result.items;
}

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
    markEntityFetchFailed("properties");
    const cached = peekProperties();
    if (cached === null) return { ok: false, items: [] };
    return {
      ok: false,
      items: cached.map(applyPropertyDueComplete),
    };
  }
  const next = result.items.map(applyPropertyDueComplete);
  persistDueProperties(result.items, next);
  commitEntityServerList("properties", next, undefined, result.complete);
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
if (typeof window !== "undefined") subscribeAuthChange(() => matchPoolStore.invalidate());

/** 현재 계정·인증 세대 키 — 확인된 401 이전 풀은 재사용하지 않는다. */
async function currentMatchPoolKey(): Promise<string | null> {
  const { peekCurrentUser, getAuthEpoch } = await import("./auth");
  const id = peekCurrentUser()?.id;
  return id ? `${id}:${getAuthEpoch()}:${getMatchPoolAuthLossGen()}` : null;
}

/** 목록 재진입: 같은 현재 계정·인증 세대의 신선한 풀만 화면 진입에 재사용한다. */
export function peekMatchPoolForCounts(userId: string | null | undefined): MatchPoolData | null {
  if (!userId || peekCurrentUser()?.id !== userId) return null;
  const data = matchPoolStore.cached(`${userId}:${getAuthEpoch()}:${getMatchPoolAuthLossGen()}`);
  return data ? {
    customers: data.customers.map(applyCustomerDueComplete),
    properties: data.properties.map(applyPropertyDueComplete),
  } : null;
}

async function fetchMatchPoolFromApi(force = false): Promise<MatchPoolData | null> {
  const key = await currentMatchPoolKey();
  if (!key) return null;
  const data = await matchPoolStore.fetch(
    key,
    async () => {
      if ((await currentMatchPoolKey()) !== key) return null;
      const { getAccessToken } = await import("./auth");
      const token = await getAccessToken();
      if (!token || (await currentMatchPoolKey()) !== key) return null;
      try {
        const res = await fetch("/api/match-pool", {
          headers: { Authorization: `Bearer ${token}` },
          credentials: "same-origin",
        });
        if (res.status === 401) {
          // 확인된 인증 실패 — 표시 숫자를 버린다(풀 이벤트가 아니므로 재조회 루프를 만들지 않는다)
          if ((await currentMatchPoolKey()) === key) emitMatchCountsDiscard("auth");
          return null;
        }
        if (!res.ok) return null;
        const body = (await res.json()) as {
          ok?: boolean;
          customers?: Customer[];
          properties?: ListedProperty[];
        };
        if (!body.ok || !Array.isArray(body.customers) || !Array.isArray(body.properties)) {
          return null;
        }
        if ((await currentMatchPoolKey()) !== key) return null;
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
  // 목록 차집합으로 행을 삭제하지 않는다 — 삭제는 deleteListedProperty 로만.
  for (const p of properties) {
    await upsertListedProperty(p);
  }
}

export async function upsertListedProperty(
  property: ListedProperty,
  opts?: UpsertEntityOptions & { createForVisit?: string }
): Promise<ListedProperty[]> {
  const actor = await resolveActor();
  const workspaceId = await getWorkspaceId(actor.userId);
  const existing = await findRowOrThrow("listed_properties", property.id);
  // 방문 등록은 기존 매물 수정·복구 경로로 절대 전환하지 않는다.
  if (opts?.createForVisit) {
    if (actor.userId !== opts.createForVisit || peekCurrentUser()?.id !== actor.userId ||
        property.workspaceShared || property.networkShared || property.partnerAgencyShared) {
      throw new Error("비공개 매물의 저장 계정을 확인해 주세요.");
    }
    if (existing) throw new Error("이미 처리된 방문 매물입니다. 기존 매물을 확인해 주세요.");
  }
  const ownerId = existing?.user_id || actor.userId;
  const state = planEntityWrite({
    incoming: property,
    existing: existingEntityState(existing),
    actorId: actor.userId,
    opts,
  });
  throwIfRestoreRejected(state.rejectReason, "매물");
  if (state.skipWrite) return peekProperties() ?? [property];
  // 팀 공유 매물은 등록한 사람만 고친다(DB 055 와 같은 기준).
  if (existing && existing.user_id !== actor.userId) throw new Error("팀원의 매물은 등록한 사람만 수정할 수 있어요.");
  const boundWorkspace = workspaceId || existing?.workspace_id || null;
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
  if (existing?.workspace_shared === true && saved.workspaceShared !== true) emitMatchCountsDiscard("access");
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
  if (!next) emitMatchCountsDiscard("access");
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
  emitMatchCountsDiscard("access");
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
  await permanentDeleteRow("listed_properties", id, "매물");
  removePropertyFromCache(id);
  emitMatchPoolEvent({ type: "removed", table: "listed_properties", id });
  invalidateMatchPoolCache();
}

export async function getListedPropertyById(
  id: string
): Promise<ListedProperty | undefined> {
  const cached = findPropertyInCache(id);
  if (
    cached &&
    isHiddenFromMe(
      "listed_properties",
      id,
      cached.ownerUserId ?? cached.createdBy,
      cached.workspaceShareGeneration ?? 0
    )
  ) {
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
    if (isHiddenFromMe("listed_properties", id, row.user_id, rowShareGeneration(row))) return undefined;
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
let upcomingSchedulesInflight: EntityInflight<Schedule> | null = null;

async function fetchSchedulesList(
  upcomingOnly = false
): Promise<EntityListLoadResult<Schedule>> {
  const fetchKey = entityFetchKey();
  const fetchGen = getEntityGen("schedules");
  const userId = await getSessionUserId();
  if (userId) ensureEntityCacheUser(userId);
  const result = await listActivePayloads(
    "schedules",
    enrichSchedule,
    upcomingOnly ? { ownScheduleFrom: todayISO() } : {}
  );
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
    markEntityFetchFailed("schedules");
    const cached = peekSchedules();
    if (cached === null) return { ok: false, items: [] };
    return {
      ok: false,
      items: cached.map(applyScheduleDueComplete),
    };
  }
  const next = result.items.map(applyScheduleDueComplete);
  persistDueSchedules(result.items, next);
  commitEntityServerList("schedules", next, undefined, result.complete);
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

/**
 * 화면 진입·워밍업·복귀용 공용 조회 — 본인 일정은 오늘 이후와 날짜 미정만 요청한다(팀 공유 목록은 전체).
 * 충돌 확인·고객 연결 일정 등 전체가 필요한 곳은 loadSchedulesList/getSchedules 를 쓴다.
 */
export async function loadUpcomingSchedulesList(): Promise<
  EntityListLoadResult<Schedule>
> {
  return joinEntityInflight(
    "schedules",
    upcomingSchedulesInflight,
    () => retryStaleFirstLoad("schedules", () => fetchSchedulesList(true)),
    (v, only) => {
      if (only && upcomingSchedulesInflight !== only) return;
      upcomingSchedulesInflight = v;
    }
  );
}

/** 화면 진입용 조회 — 15초 TTL 안이면 요청 생략. 강제 조회는 loadUpcomingSchedulesList */
export function loadSchedulesListForEntry(): Promise<EntityListLoadResult<Schedule>> {
  return entryLoad("schedules", peekSchedules, loadUpcomingSchedulesList);
}

/** 이전 일정 조회 — 날짜 경계(before 이전)에서 데이터가 있는 최근 날짜 최대 7개. 캐시를 읽거나 쓰지 않는다. */
export const SCHEDULE_HISTORY_DATES = 7;
const HISTORY_CHUNK_ROWS = 100;

export type ScheduleHistoryPage =
  | { ok: true; items: Schedule[]; hasMore: boolean; nextBefore: string }
  | { ok: false };

function historyRowDate(row: RowMeta): string {
  const d = (row.payload as { visitDate?: unknown } | null)?.visitDate;
  return typeof d === "string" && validDate(d) ? d : "";
}

export async function loadScheduleHistoryPage(
  before: string
): Promise<ScheduleHistoryPage> {
  if (!validDate(before)) return { ok: false };
  const fetchKey = entityFetchKey();
  try {
    const { getAccessToken } = await import("./auth");
    if (!(await getAccessToken())) return { ok: false };
    const userId = await requireUserId();
    const workspaceId = await getWorkspaceId(userId, true);
    const supabase = createClient();
    const col = "payload->>visitDate";
    ensureTeamShareHidesUser(userId);
    const bucket = hideBucketForTable("schedules");
    // 숨긴 팀 행은 날짜 그룹을 세기 전에 뺀다
    const visible = (row: RowMeta) =>
      row.user_id === userId || !isSharedEntityHidden(bucket, row.id, 0);
    const collect = async (
      scope: ReadonlyArray<readonly [string, string | boolean]>
    ): Promise<RowMeta[] | null> => {
      const rows: RowMeta[] = [];
      const dates = new Set<string>();
      for (let from = 0; ; from += HISTORY_CHUNK_ROWS) {
        const res = await withGenFallback(
          () => {
            let q = supabase.from("schedules").select(baseSelectCols(true, "schedules"));
            for (const [column, value] of scope) q = q.eq(column, value);
            return q
              .is("deleted_at", null)
              .lt(col, before)
              .order(col, { ascending: false })
              .order("id", { ascending: false })
              .range(from, from + HISTORY_CHUNK_ROWS - 1);
          },
          "schedules"
        );
        if (res.error || !res.data || (fetchKey !== null && fetchKey !== entityFetchKey())) return null;
        const part = res.data as unknown as RowMeta[];
        for (const row of part) {
          const date = historyRowDate(row);
          if (!date || !visible(row)) continue;
          rows.push(row);
          dates.add(date);
        }
        // 8번째 날짜까지 봤으면 7개 날짜는 같은 날짜 행까지 모두 확보됨
        if (part.length < HISTORY_CHUNK_ROWS || dates.size > SCHEDULE_HISTORY_DATES) return rows;
      }
    };

    const own = await collect([["user_id", userId]]);
    if (!own) return { ok: false };
    let shared: RowMeta[] = [];
    if (workspaceId) {
      const res = await collect([
        ["workspace_id", workspaceId],
        ["workspace_shared", true],
      ]);
      if (!res) return { ok: false };
      shared = res;
    }

    const byId = new Map<string, RowMeta>();
    for (const row of [...own, ...shared]) if (!byId.has(row.id)) byId.set(row.id, row);
    const sorted = [...byId.values()].sort(
      (a, b) => historyRowDate(b).localeCompare(historyRowDate(a)) || b.id.localeCompare(a.id)
    );
    const allDates = [...new Set(sorted.map(historyRowDate))];
    const pageDates = new Set(allDates.slice(0, SCHEDULE_HISTORY_DATES));
    const hasMore = allDates.length > SCHEDULE_HISTORY_DATES;
    const lastIncluded = allDates[Math.min(allDates.length, SCHEDULE_HISTORY_DATES) - 1];
    const nextBefore = lastIncluded ?? before;

    // 읽기 전용 — 시간 지난 방문 일정을 완료로 바꿔 저장하지 않고 '시간 지남'으로 둔다
    const items = sorted
      .filter((row) => pageDates.has(historyRowDate(row)))
      .map(enrichSchedule);

    // 조회 중 계정이 바뀌면 결과를 버린다
    if (fetchKey !== null && fetchKey !== entityFetchKey()) return { ok: false };
    return { ok: true, items, hasMore, nextBefore };
  } catch {
    return { ok: false };
  }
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
    loadUpcomingSchedulesList(),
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
    workspace_share_generation:
      (record.workspace_share_generation as number | string | null | undefined) ??
      null,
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

  if (!(await canAccessEntityRow(table, row))) {
    // 상대가 공유를 해제해 더 볼 수 없게 된 항목 — 그 항목이 만든 매칭 숫자를 버린다
    if (table !== "schedules") emitMatchCountsDiscard("access");
    unhideSharedEntity(hideBucketForTable(table), id);
    removeRealtimeId(table, id);
    return;
  }

  const viewerId = await getSessionUserId();
  if (
    viewerId &&
    row.user_id !== viewerId &&
    isSharedEntityHidden(
      hideBucketForTable(table),
      id,
      table !== "schedules" ? rowShareGeneration(row) : 0
    )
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
  // 목록 차집합으로 행을 삭제하지 않는다 — 삭제는 deleteSchedule 로만.
  for (const s of schedules) {
    await upsertSchedule(s);
  }
}

export async function upsertSchedule(schedule: Schedule, visitSave?: { userId: string; editing: boolean; expectedUpdatedAt?: string; shareOnly?: boolean; networkEpoch?: number }, editBase?: Schedule): Promise<Schedule[]> {
  const actor = await resolveActor();
  const workspaceId = await getWorkspaceId(actor.userId);
  const existing = visitSave || editBase || networkScheduleKind(schedule.scheduleKind)
    ? await findRowOrThrow("schedules", schedule.id, true) : await findRow("schedules", schedule.id);
  const prior = existing ? enrichSchedule(existing) : undefined;
  if (editBase) assertScheduleEditBase(editBase, existing?.deleted_at ? undefined : prior);
  if (visitSave?.expectedUpdatedAt !== undefined && prior?.updatedAt !== visitSave.expectedUpdatedAt) throw Error(SCHEDULE_CHANGED);
  assertScheduleWrite(schedule, prior, visitSave?.expectedUpdatedAt !== undefined && !visitSave.shareOnly);
  if ((privateNetworkSchedule(schedule) || privateNetworkSchedule(prior)) &&
      (existing?.deleted_at || (existing && existing.user_id !== actor.userId) ||
       (schedule.ownerUserId && schedule.ownerUserId !== actor.userId))) throw Error(SCHEDULE_CHANGED);
  if (visitSave && (actor.userId !== visitSave.userId || peekCurrentUser()?.id !== actor.userId ||
      visitSave.editing !== Boolean(existing) || (existing && (existing.deleted_at || existing.user_id !== actor.userId)))) {
    throw new Error("저장할 일정이 변경됐어요. 일정 목록에서 확인해 주세요.");
  }
  const ownerId = existing?.user_id || actor.userId;
  const boundWorkspace = workspaceId || existing?.workspace_id || null;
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

  // 옛 방문 장소를 메모로 옮겨도 작성 당시의 상호·전화·동은 그대로 둔다.
  if (prior?.location && !schedule.location && (prior.scheduleKind ?? "visit") === "visit" &&
      (schedule.scheduleKind ?? "visit") === "visit") {
    payload.createdByShopName = prior.createdByShopName;
    payload.createdByPhone = prior.createdByPhone;
    payload.createdByDong = prior.createdByDong;
  }

  const rowBody = {
    id: payload.id,
    user_id: ownerId,
    workspace_id: existing?.workspace_id || boundWorkspace,
    created_by: payload.createdBy,
    created_by_name: payload.createdByName,
    workspace_shared: Boolean(payload.workspaceShared),
    // 서버 관리 값(세대·소유자)은 payload 에 저장하지 않는다 — 클라이언트 값은 세대의 근거가 아니다
    payload: omitServerScheduleFields(payload),
    created_at: payload.createdAt,
    updated_at: payload.updatedAt,
    deleted_at: null,
  };
  if (privateNetworkSchedule(schedule)) {
    await verifyNetworkAppointment(schedule, prior, actor.userId, visitSave?.networkEpoch);
    if (peekCurrentUser()?.id !== actor.userId) throw Error(SCHEDULE_CHANGED);
  }
  let writtenRow: RowMeta;
  try {
    writtenRow = await writeEntityRow("schedules", existing, rowBody, "일정 저장 실패");
  } catch (error) {
    if (!privateNetworkSchedule(schedule) || !visitSave) throw error;
    // An insert/update can succeed while its response is lost. Never convert a retry to an upsert.
    const found = await findRowOrThrow("schedules", schedule.id, true);
    const stored = found && enrichSchedule(found);
    if (!found || !stored || found.deleted_at || found.user_id !== actor.userId ||
        stored.workspaceShared || stored.updatedAt !== schedule.updatedAt ||
        stored.properties[0]?.id !== schedule.properties[0]?.id ||
        stored.properties[0]?.visitExternalId !== schedule.properties[0]?.visitExternalId) throw error;
    writtenRow = found;
  }
  const saved: Schedule = {
    ...payload,
    workspaceId: boundWorkspace || undefined,
    workspaceShareGeneration: rowShareGenerationOrUndefined(writtenRow),
    ownerUserId: writtenRow.user_id,
  };
  upsertScheduleInCache(saved);
  const shared = Boolean(payload.workspaceShared);
  postImmediateAlertDispatch({
    entityKind: "schedule",
    entityId: saved.id,
    label:
      saved.guestName?.trim() ||
      saved.title?.trim() ||
      (saved.scheduleKind ? SCHEDULE_LABEL[saved.scheduleKind] : "방문 일정"),
    workspaceId: boundWorkspace,
    workspaceShared: shared,
  });
  return peekSchedules() ?? [saved];
}

export async function deleteSchedule(id: string): Promise<void> {
  if (await hideForeignSharedRow("schedules", id)) return;
  await assertNotSharedBeforeDelete("schedules", id, "일정 삭제 실패");
  await permanentDeleteRow("schedules", id, "일정");
  removeScheduleFromCache(id);
}

/** 상세 진입 시에는 세션에 남아 있던 공유 상태를 확정값으로 쓰지 않는다. */
export async function loadScheduleDetail(id: string, signal: AbortSignal): Promise<Schedule | undefined> {
  const userId = await requireUserId();
  const epoch = getAuthEpoch();
  ensureEntityCacheUser(userId);
  for (let attempt = 0; attempt < 2; attempt++) {
    const generation = getEntityGen("schedules");
    const before = findScheduleInCache(id);
    const row = await findRowOrThrow("schedules", id, true);
    if (signal.aborted || getAuthEpoch() !== epoch || peekCurrentUser()?.id !== userId) {
      throw Error(SCHEDULE_CHANGED);
    }
    // 읽는 사이 이 일정의 저장·실시간 변경이 도착하면 늦은 응답으로 덮지 않는다.
    if (!isEntityGenCurrent("schedules", generation) && before !== findScheduleInCache(id)) continue;
    if (!row || row.deleted_at || isHiddenFromMe("schedules", id, row.user_id)) {
      if (findScheduleInCache(id)) removeScheduleFromCache(id);
      return undefined;
    }
    const item = applyScheduleDueComplete(enrichSchedule(row));
    upsertScheduleInCache(item);
    if (item.visitCompleted && !(row.payload as Schedule).visitCompleted) {
      void upsertSchedule(item).catch(() => undefined);
    }
    return item;
  }
  throw Error(SCHEDULE_CHANGED);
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
  const row = await findRowOrThrow("schedules", id, true);
  if (!row || row.deleted_at) return undefined;
  if (row.user_id !== await requireUserId()) throw Error(SCHEDULE_CHANGED);
  const schedule = enrichSchedule(row);
  const next = {
    ...schedule,
    workspaceShared: shared,
    updatedAt: new Date().toISOString(),
  };
  assertScheduleWrite(next, schedule);
  await upsertSchedule(next, { userId: row.user_id, editing: true, expectedUpdatedAt: schedule.updatedAt, shareOnly: true });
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
