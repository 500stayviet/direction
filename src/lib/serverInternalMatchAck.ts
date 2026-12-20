import type { createAdminClient } from "@/lib/supabase/admin";
import { applyHidesToMatchPool, computeWorkspaceMatchPairs } from "@/lib/serverAlertScan";
import { loadRemoteUiPrefsForUser } from "@/lib/serverUiPrefs";
import {
  loadMatchPoolCustomersForUser,
  loadMatchPoolPropertiesForUser,
} from "@/lib/serverWorkspaceEntities";
import type { HideState } from "@/lib/teamShareHideGens";
import type { Customer, ListedProperty } from "@/lib/types";
import { internalResultKey, type InternalAckItem } from "@/lib/internalMatchAck";
import type { AckItemResult } from "@/lib/alertAcknowledgements";

/**
 * 내부 매칭 확인의 서버 검증 — 2-D1(격리 환경 전용 경로에서만 호출된다).
 * - 인증된 수신자 본인의 "현재 실제 허용 매칭"만 확인으로 인정한다: 소속 워크스페이스·팀 공유(workspace_shared)·삭제·
 *   계약완료·내가 숨긴 항목을 모두 반영한 매칭 풀(서버 푸시 발송과 같은 계산)에서 해당 쌍·종류가 지금 성립할 때만.
 * - 매칭 풀·숨김 설정을 읽지 못하면(불완전) 읽음으로 확정하지 않고 실패로 돌려준다 → 클라이언트가 나중에 다시 보낸다.
 * - 요청 한 번(배치)에 풀은 한 번만 읽는다. 고객·매물 UUID 쌍은 내부에서 같은 단위다.
 */
type Admin = ReturnType<typeof createAdminClient>;

export type AllowedInternalPairs = { own: ReadonlySet<string>; partner: ReadonlySet<string> };

/** 매칭 풀(+숨김)에서 지금 성립하는 쌍 — own=내 매칭(match), partner=사이트내(newMatch). 순수 함수 */
export function allowedPairsFromPool(
  customers: Customer[],
  properties: ListedProperty[],
  userId: string,
  hides: HideState | null | undefined
): AllowedInternalPairs {
  const visible = applyHidesToMatchPool(customers, properties, userId, hides);
  const pairs = computeWorkspaceMatchPairs(visible.customers, visible.properties, userId);
  return {
    own: new Set(pairs.own.map((k) => k.toLowerCase())),
    partner: new Set(pairs.partner.map((k) => k.toLowerCase())),
  };
}

export type AllowedPairsLoad = { ok: true; pairs: AllowedInternalPairs } | { ok: false };

type PoolLoaders = {
  customers: (admin: Admin, userId: string) => Promise<Customer[]>;
  properties: (admin: Admin, userId: string) => Promise<ListedProperty[]>;
  prefs: (admin: Admin, userId: string) => ReturnType<typeof loadRemoteUiPrefsForUser>;
};

const DEFAULT_LOADERS: PoolLoaders = {
  customers: (admin, userId) => loadMatchPoolCustomersForUser(admin, userId, { strict: true }),
  properties: (admin, userId) => loadMatchPoolPropertiesForUser(admin, userId, { strict: true }),
  prefs: (admin, userId) => loadRemoteUiPrefsForUser(admin, userId),
};

/** 풀·설정을 한 번 읽어 허용 쌍을 만든다. 어느 하나라도 실패하면 ok:false(빈 결과로 대신하지 않는다) */
export async function loadAllowedInternalPairs(
  admin: Admin,
  userId: string,
  loaders: PoolLoaders = DEFAULT_LOADERS
): Promise<AllowedPairsLoad> {
  try {
    const [customers, properties, prefs] = await Promise.all([
      loaders.customers(admin, userId),
      loaders.properties(admin, userId),
      loaders.prefs(admin, userId),
    ]);
    // 숨김을 확인할 수 없으면 허용 여부를 판단하지 않는다(숨긴 쌍을 읽음으로 확정할 수 있다)
    if (prefs.failed) return { ok: false };
    return { ok: true, pairs: allowedPairsFromPool(customers, properties, userId, prefs.hides) };
  } catch {
    return { ok: false };
  }
}

/** 허용 여부 — 종류에 맞는 집합에 쌍이 있어야 한다(own 쌍을 newMatch 로, 사이트내 쌍을 match 로 확인할 수 없다) */
export function isInternalAckAllowed(item: InternalAckItem, allowed: AllowedInternalPairs): boolean {
  const pair = `${item.customerId}::${item.propertyId}`.toLowerCase();
  return (item.kind === "match" ? allowed.own : allowed.partner).has(pair);
}

type RpcClient = {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>;
};

export type InternalAckOutcome =
  | { ok: true; results: AckItemResult[] }
  | { ok: false; status: 400 | 503 | 500 };

/**
 * 항목별 확인 기록. 허용되지 않은 항목은 DB 를 건드리지 않고 rejected 로 돌려준다.
 * 풀 조회 실패·DB 미적용·네트워크 오류는 503(같은 요청은 멱등이라 다시 보내도 된다).
 */
export async function ackInternalItems(
  admin: Admin,
  userId: string,
  items: readonly InternalAckItem[],
  deps: { load?: () => Promise<AllowedPairsLoad>; rpc?: RpcClient } = {}
): Promise<InternalAckOutcome> {
  const loaded = await (deps.load ? deps.load() : loadAllowedInternalPairs(admin, userId));
  if (!loaded.ok) return { ok: false, status: 503 };
  const rpc = deps.rpc ?? (admin as unknown as RpcClient);
  const results: AckItemResult[] = [];
  for (const item of items) {
    const key = internalResultKey(item);
    if (!isInternalAckAllowed(item, loaded.pairs)) {
      results.push({ key, result: "rejected", seq: null });
      continue;
    }
    const { data, error } = await rpc.rpc("ack_alert_pair", {
      p_user: userId,
      p_kind: item.kind,
      p_customer: item.customerId,
      p_property: item.propertyId,
    });
    if (error) {
      if (error.code === "PA002") {
        results.push({ key, result: "rejected", seq: null });
        continue;
      }
      if (error.code === "PA001") return { ok: false, status: 400 };
      return { ok: false, status: 503 };
    }
    const row = (Array.isArray(data) ? data[0] : data) as { seq?: unknown; created?: unknown } | null;
    const seq = row && typeof row.seq === "number" ? row.seq : row && typeof row.seq === "string" ? Number(row.seq) : NaN;
    if (!Number.isSafeInteger(seq)) return { ok: false, status: 500 };
    results.push({ key, result: row?.created === true ? "acked" : "duplicate", seq });
  }
  return { ok: true, results };
}
