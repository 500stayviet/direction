import type { createAdminClient } from "@/lib/supabase/admin";
import {
  applyHidesToMatchPool,
  computeWorkspaceMatchPairs,
  pairKeysToCandidates,
  type PushCandidate,
} from "@/lib/serverAlertScan";
import {
  computeSharePushCandidates,
  type SharePushCandidate,
} from "@/lib/serverShareAlertScan";
import { loadRemoteUiPrefsForUser } from "@/lib/serverUiPrefs";
import {
  loadForeignSharedEntitiesForUser,
  MatchPoolLoadError,
  loadMatchPoolCustomersForUser,
  loadMatchPoolPropertiesForUser,
  loadWorkspaceMemberIds,
} from "@/lib/serverWorkspaceEntities";
import {
  isWebPushConfigured,
  sendMatchWebPush,
  sendShareWebPush,
} from "@/lib/webPushSend";
import type { AlertTab } from "@/lib/teamAlerts";
import { RESHARE_PUSH_ENABLED } from "./resharePush";
import { dispatchReshares } from "./serverResharePush";

export type AlertDispatchStats = {
  sent: number;
  skipped: number;
  shareSent: number;
  shareSkipped: number;
};

type SubRow = { endpoint: string; p256dh: string; auth: string };

async function loadSentKeys(
  admin: ReturnType<typeof createAdminClient>,
  userId: string
): Promise<Set<string>> {
  // 구독 단위의 공유 로그가 많아져도 매칭 기록이 조회 상한 밖으로 밀리지 않게 한다.
  if (RESHARE_PUSH_ENABLED) {
    const keys = new Set<string>();
    for (let offset = 0; ; ) {
      const { data, count } = await admin.from("alert_push_log").select("pair_key,kind", { count: "exact" })
        .eq("user_id", userId).neq("kind", "share").order("id").range(offset, offset + 499).throwOnError();
      if (count == null || (!data.length && offset < count)) throw new MatchPoolLoadError();
      for (const row of data) keys.add(row.kind + ":" + row.pair_key);
      offset += data.length;
      if (offset >= count) return keys;
    }
  }
  const { data } = await admin
    .from("alert_push_log")
    .select("pair_key, kind")
    .eq("user_id", userId);
  const set = new Set<string>();
  for (const row of data ?? []) {
    set.add(`${row.kind as string}:${row.pair_key as string}`);
  }
  return set;
}

export async function pruneStaleAlertPushLogs(
  admin: ReturnType<typeof createAdminClient>,
  userId: string,
  activeKeys: Set<string>
) {
  const { data } = await admin
    .from("alert_push_log")
    .select("id, pair_key, kind")
    .eq("user_id", userId);
  for (const row of data ?? []) {
    // 공유 후보 누락은 발송·선점·전환 기준을 삭제할 근거가 아니다.
    if (row.kind === "share") continue;
    const key = `${row.kind as string}:${row.pair_key as string}`;
    if (!activeKeys.has(key)) {
      await admin.from("alert_push_log").delete().eq("id", row.id as string);
    }
  }
}

async function sendToSubscriptions(
  admin: ReturnType<typeof createAdminClient>,
  userId: string,
  subs: SubRow[],
  send: (sub: SubRow) => Promise<boolean>
): Promise<boolean> {
  let anySent = false;
  for (const sub of subs) {
    const ok = await send(sub).catch(() => false);
    if (ok === false) {
      await admin
        .from("push_subscriptions")
        .delete()
        .eq("user_id", userId)
        .eq("endpoint", String(sub.endpoint));
      continue;
    }
    anySent = true;
  }
  return anySent;
}

function pairTouchesEntity(pairKey: string, entityId: string): boolean {
  return pairKey.startsWith(`${entityId}::`) || pairKey.endsWith(`::${entityId}`);
}

async function dispatchMatchCandidates(
  admin: ReturnType<typeof createAdminClient>,
  userId: string,
  origin: string,
  subs: SubRow[],
  sentKeys: Set<string>,
  candidates: PushCandidate[],
  pool?: {
    customers: Awaited<ReturnType<typeof loadMatchPoolCustomersForUser>>;
    properties: Awaited<ReturnType<typeof loadMatchPoolPropertiesForUser>>;
  }
): Promise<{ sent: number; skipped: number }> {
  const customers =
    pool?.customers ?? (await loadMatchPoolCustomersForUser(admin, userId));
  const properties =
    pool?.properties ?? (await loadMatchPoolPropertiesForUser(admin, userId));
  const customerById = new Map(customers.map((c) => [c.id, c]));
  const propertyById = new Map(properties.map((p) => [p.id, p]));

  let sent = 0;
  let skipped = 0;

  for (const candidate of candidates) {
    const dedupeKey = `${candidate.kind}:${candidate.pairKey}`;
    if (sentKeys.has(dedupeKey)) {
      skipped += 1;
      continue;
    }

    const customer = customerById.get(candidate.customerId);
    const property = propertyById.get(candidate.propertyId);
    if (!customer || !property) continue;

    const anySent = await sendToSubscriptions(admin, userId, subs, (sub) =>
      sendMatchWebPush({
        subscription: sub,
        kind: candidate.kind,
        customer,
        property,
        customerId: candidate.customerId,
        propertyId: candidate.propertyId,
        side: candidate.side,
        userId,
        origin,
      })
    );

    if (anySent) {
      await admin.from("alert_push_log").upsert(
        {
          user_id: userId,
          pair_key: candidate.pairKey,
          kind: candidate.kind,
          sent_at: new Date().toISOString(),
        },
        { onConflict: "user_id,pair_key,kind" }
      );
      sentKeys.add(dedupeKey);
      sent += 1;
    }
  }

  return { sent, skipped };
}

async function dispatchShareCandidates(
  admin: ReturnType<typeof createAdminClient>,
  userId: string,
  origin: string,
  subs: SubRow[],
  sentKeys: Set<string>,
  candidates: SharePushCandidate[]
): Promise<{ shareSent: number; shareSkipped: number }> {
  let shareSent = 0;
  let shareSkipped = 0;

  for (const candidate of candidates) {
    const dedupeKey = `share:${candidate.pairKey}`;
    if (sentKeys.has(dedupeKey)) {
      shareSkipped += 1;
      continue;
    }

    const anySent = await sendToSubscriptions(admin, userId, subs, (sub) =>
      sendShareWebPush({
        subscription: sub,
        tab: candidate.tab,
        entityId: candidate.entityId,
        label: candidate.label,
        userId,
        origin,
      })
    );

    if (anySent) {
      await admin.from("alert_push_log").upsert(
        {
          user_id: userId,
          pair_key: candidate.pairKey,
          kind: "share",
          sent_at: new Date().toISOString(),
        },
        { onConflict: "user_id,pair_key,kind" }
      );
      sentKeys.add(dedupeKey);
      shareSent += 1;
    }
  }

  return { shareSent, shareSkipped };
}

/** cron용 — 사용자 전체 매칭·팀공유 스캔 */
export async function dispatchAllAlertsForUser(
  admin: ReturnType<typeof createAdminClient>,
  userId: string,
  origin: string,
  opts?: { pruneStale?: boolean }
): Promise<AlertDispatchStats> {
  const [customers, properties, foreignShared, uiPrefs, subsRes, sentKeys] =
    await Promise.all([
      loadMatchPoolCustomersForUser(admin, userId, { strict: true }),
      loadMatchPoolPropertiesForUser(admin, userId, { strict: true }),
      RESHARE_PUSH_ENABLED ? [] : loadForeignSharedEntitiesForUser(admin, userId),
      loadRemoteUiPrefsForUser(admin, userId),
      admin
        .from("push_subscriptions")
        .select("endpoint, p256dh, auth")
        .eq("user_id", userId),
      loadSentKeys(admin, userId),
    ]);

  const subs = (subsRes.data ?? []) as SubRow[];
  if (subs.length === 0) {
    return { sent: 0, skipped: 0, shareSent: 0, shareSkipped: 0 };
  }

  // 숨김을 확인할 수 없으면(설정 읽기 오류) 매칭 발송과 로그 정리를 보류한다
  if (uiPrefs.failed) {
    return { sent: 0, skipped: 0, shareSent: 0, shareSkipped: 0 };
  }
  const visible = applyHidesToMatchPool(customers, properties, userId, uiPrefs.hides);
  const matchPairs = computeWorkspaceMatchPairs(visible.customers, visible.properties, userId);
  const matchCandidates = pairKeysToCandidates(matchPairs);
  // 숨김으로만 빠진 쌍의 발송 기록은 정리하지 않는다 — 숨김을 풀어도 같은 매칭을 다시 알리지 않는다
  const allCandidates = pairKeysToCandidates(
    computeWorkspaceMatchPairs(customers, properties, userId)
  );
  const shareCandidates = computeSharePushCandidates({
    foreign: foreignShared,
    alerts: uiPrefs.alerts,
    hides: uiPrefs.hides,
  });

  if (opts?.pruneStale !== false) {
    const activeKeys = new Set([
      ...allCandidates.map((c) => `${c.kind}:${c.pairKey}`),
      ...shareCandidates.map((c) => `share:${c.pairKey}`),
    ]);
    await pruneStaleAlertPushLogs(admin, userId, activeKeys);
  }

  const matchStats = await dispatchMatchCandidates(
    admin,
    userId,
    origin,
    subs,
    sentKeys,
    matchCandidates,
    { customers: visible.customers, properties: visible.properties }
  );
  if (RESHARE_PUSH_ENABLED) {
    const shares = await dispatchReshares(admin, userId);
    return { sent: matchStats.sent, skipped: matchStats.skipped, ...shares };
  }
  const shareStats = await dispatchShareCandidates(
    admin,
    userId,
    origin,
    subs,
    sentKeys,
    shareCandidates
  );

  return {
    sent: matchStats.sent,
    skipped: matchStats.skipped,
    shareSent: shareStats.shareSent,
    shareSkipped: shareStats.shareSkipped,
  };
}

/** cron용 — 여러 수신자를 순서대로 처리. 매칭 풀 조회에 실패한 수신자는 건너뛰고 나머지는 계속한다 */
export async function dispatchAllAlertsForUsers(
  admin: ReturnType<typeof createAdminClient>,
  userIds: string[],
  origin: string
): Promise<AlertDispatchStats & { skippedUsers: number }> {
  const total = { sent: 0, skipped: 0, shareSent: 0, shareSkipped: 0, skippedUsers: 0 };
  for (const userId of userIds) {
    let result: AlertDispatchStats;
    try {
      result = await dispatchAllAlertsForUser(admin, userId, origin);
    } catch (e) {
      // 매칭 풀 조회 실패 — 이 사용자는 건너뛴다(발송 이력 정리도 하지 않는다)
      if (e instanceof MatchPoolLoadError) {
        total.skippedUsers += 1;
        continue;
      }
      throw e;
    }
    total.sent += result.sent;
    total.skipped += result.skipped;
    total.shareSent += result.shareSent;
    total.shareSkipped += result.shareSkipped;
  }
  return total;
}

/** 저장 직후 — 변경 entity와 관련된 매칭만 */
export async function dispatchMatchAlertsForEntity(
  admin: ReturnType<typeof createAdminClient>,
  userId: string,
  entityId: string,
  origin: string
): Promise<AlertDispatchStats> {
  const subsRes = await admin
    .from("push_subscriptions")
    .select("endpoint, p256dh, auth")
    .eq("user_id", userId);
  const subs = (subsRes.data ?? []) as SubRow[];
  if (subs.length === 0) {
    return { sent: 0, skipped: 0, shareSent: 0, shareSkipped: 0 };
  }

  const [rawCustomers, rawProperties, sentKeys, uiPrefs] = await Promise.all([
    loadMatchPoolCustomersForUser(admin, userId, { strict: true }),
    loadMatchPoolPropertiesForUser(admin, userId, { strict: true }),
    loadSentKeys(admin, userId),
    loadRemoteUiPrefsForUser(admin, userId),
  ]);
  // 숨김을 확인할 수 없으면 이 수신자의 매칭 발송을 보류한다
  if (uiPrefs.failed) {
    return { sent: 0, skipped: 0, shareSent: 0, shareSkipped: 0 };
  }
  const { customers, properties } = applyHidesToMatchPool(
    rawCustomers,
    rawProperties,
    userId,
    uiPrefs.hides
  );

  const matchPairs = computeWorkspaceMatchPairs(customers, properties, userId);
  const matchCandidates = pairKeysToCandidates(matchPairs).filter((c) =>
    pairTouchesEntity(c.pairKey, entityId)
  );

  const matchStats = await dispatchMatchCandidates(
    admin,
    userId,
    origin,
    subs,
    sentKeys,
    matchCandidates,
    { customers, properties }
  );

  return {
    sent: matchStats.sent,
    skipped: matchStats.skipped,
    shareSent: 0,
    shareSkipped: 0,
  };
}

/** 저장 직후 — 팀공유 1건 */
export async function dispatchShareAlertForEntity(
  admin: ReturnType<typeof createAdminClient>,
  userId: string,
  input: {
    tab: AlertTab;
    entityId: string;
    label: string;
    generation?: number;
  },
  origin: string
): Promise<AlertDispatchStats> {
  const [uiPrefs, subsRes, sentKeys] = await Promise.all([
    loadRemoteUiPrefsForUser(admin, userId),
    admin
      .from("push_subscriptions")
      .select("endpoint, p256dh, auth")
      .eq("user_id", userId),
    loadSentKeys(admin, userId),
  ]);

  const subs = (subsRes.data ?? []) as SubRow[];
  if (subs.length === 0) {
    return { sent: 0, skipped: 0, shareSent: 0, shareSkipped: 0 };
  }

  const shareCandidates = computeSharePushCandidates({
    foreign: [
      {
        id: input.entityId,
        tab: input.tab,
        label: input.label,
        generation: input.generation,
      },
    ],
    alerts: uiPrefs.alerts,
    hides: uiPrefs.hides,
  });

  const shareStats = await dispatchShareCandidates(
    admin,
    userId,
    origin,
    subs,
    sentKeys,
    shareCandidates
  );

  return {
    sent: 0,
    skipped: 0,
    shareSent: shareStats.shareSent,
    shareSkipped: shareStats.shareSkipped,
  };
}

export async function dispatchImmediateEntityAlerts(
  admin: ReturnType<typeof createAdminClient>,
  input: {
    actorUserId: string;
    workspaceId: string | null | undefined;
    entityKind: "customer" | "property" | "schedule";
    entityId: string;
    label: string;
    workspaceShared: boolean;
    /** 소유자·등록자 — 팀공유 알림 수신자에서 제외(없으면 요청자만 제외) */
    ownerUserIds?: string[];
    /** 고객 공유 세대(내부용) */
    generation?: number;
    origin: string;
  }
): Promise<AlertDispatchStats> {
  if (!isWebPushConfigured()) {
    return { sent: 0, skipped: 0, shareSent: 0, shareSkipped: 0 };
  }

  const tab: AlertTab =
    input.entityKind === "customer"
      ? "customers"
      : input.entityKind === "property"
        ? "properties"
        : "navi";

  const userIds = input.workspaceId
    ? await loadWorkspaceMemberIds(admin, input.workspaceId)
    : [input.actorUserId];

  let sent = 0;
  let skipped = 0;
  let shareSent = 0;
  let shareSkipped = 0;

  for (const userId of userIds) {
    let matchStats;
    try {
      matchStats = await dispatchMatchAlertsForEntity(
        admin,
        userId,
        input.entityId,
        input.origin
      );
    } catch (e) {
      if (!(e instanceof MatchPoolLoadError)) throw e;
      matchStats = { sent: 0, skipped: 0, shareSent: 0, shareSkipped: 0 };
    }
    sent += matchStats.sent;
    skipped += matchStats.skipped;

    if (
      input.workspaceShared &&
      input.workspaceId &&
      userId !== input.actorUserId &&
      !(input.ownerUserIds ?? []).includes(userId)
    ) {
      if (RESHARE_PUSH_ENABLED) {
        const shares = await dispatchReshares(admin, userId, {
          tab, entityId: input.entityId, ownerId: input.ownerUserIds?.[0],
        });
        shareSent += shares.shareSent;
        shareSkipped += shares.shareSkipped;
        continue;
      }
      const shareStats = await dispatchShareAlertForEntity(
        admin,
        userId,
        {
          tab,
          entityId: input.entityId,
          label: input.label,
          generation: input.generation,
        },
        input.origin
      );
      shareSent += shareStats.shareSent;
      shareSkipped += shareStats.shareSkipped;
    }
  }

  return { sent, skipped, shareSent, shareSkipped };
}

export { isWebPushConfigured };
