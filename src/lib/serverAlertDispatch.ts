import { pairEventKey, ALERT_D1_BUILD_ENABLED } from "@/lib/alertAcknowledgements";
import { internalAckItemOf } from "@/lib/internalMatchAck";
import { loadAllowedInternalPairs, isInternalAckAllowed } from "@/lib/serverInternalMatchAck";
import { parseShareSnapshot, shareEventKey } from "@/lib/shareAck";
import { buildShareClaim } from "@/lib/inAppBannerClaim";
import type { PushKind } from "@/lib/pushEventIdentity";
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
  completeRows, resolveAlertDispatchTarget,
  loadForeignSharedEntitiesForUser,
  MatchPoolLoadError,
  loadMatchPoolCustomersForUser,
  loadMatchPoolPropertiesForUser,
  loadWorkspaceMemberIds,
} from "@/lib/serverWorkspaceEntities";
import {
  isWebPushConfigured,
  SubscriptionExpired, PUSH_TTL_SECONDS, type CheckedPush,
  sendMatchWebPush,
  sendShareWebPush,
} from "@/lib/webPushSend";
import type { AlertTab } from "@/lib/teamAlerts";
import { RESHARE_PUSH_ENABLED } from "./resharePush";
import { dispatchReshares, shouldDeliverShare } from "./serverResharePush";

export type AlertDispatchStats = {
  sent: number;
  skipped: number;
  shareSent: number;
  shareSkipped: number;
};

type SubRow = { endpoint: string; p256dh: string; auth: string };

type Admin = ReturnType<typeof createAdminClient>;
type Envelope = { kind: PushKind; key: string; expiresAt: number; verify: () => Promise<number> };

async function loadLog(admin: Admin, userId: string) {
  const query = () => admin.from("alert_push_log").select("id, pair_key, kind, sent_at", {count:"exact"}).eq("user_id", userId);
  return completeRows(query(), start => query().order("id").range(start, start + 499));
}

async function subscriptions(admin: Admin, userId: string) {
  const query = () => admin.from("push_subscriptions").select("endpoint, p256dh, auth", {count:"exact"}).eq("user_id", userId);
  return completeRows(query(), start => query().order("endpoint").range(start, start + 499));
}

async function loadSentKeys(admin: Admin, userId: string): Promise<Set<string>> {
  return new Set((await loadLog(admin, userId)).map(row => String(row.kind) + ":" + row.pair_key));
}

export async function pruneStaleAlertPushLogs(admin: Admin, userId: string, activeKeys: Set<string>) {
  const stale = (await loadLog(admin, userId)).filter(row =>
    row.kind !== "share" && !activeKeys.has(row.kind + ":" + row.pair_key));
  // 구 공유 키에는 소유자·세대가 없다. 철회/재공유만으로 삭제하지 않는다.
  if (!stale.length) return;
  const [customers, properties] = await Promise.all([
    loadMatchPoolCustomersForUser(admin, userId, { strict: true }),
    loadMatchPoolPropertiesForUser(admin, userId, { strict: true }),
  ]);
  const current = new Set(pairKeysToCandidates(computeWorkspaceMatchPairs(customers, properties, userId))
    .map(c => c.kind + ":" + c.pairKey));
  for (const row of stale) {
    if (current.has(row.kind + ":" + row.pair_key)) continue;
    const result = await admin.from("alert_push_log").delete().eq("id", row.id)
      .eq("user_id", userId).eq("pair_key", row.pair_key).eq("kind", row.kind).eq("sent_at", row.sent_at);
    if (result.error) throw new MatchPoolLoadError();
  }
}

async function confirmed(admin: Admin, uid: string, kind: PushKind, keys: string[]) {
  const found = new Set<string>();
  for (let i = 0; i < keys.length; i += 12) {
    const group = keys.slice(i, i + 12);
    const {data, error, count} = await admin.from("alert_acknowledgements")
      .select("event_key", {count:"exact"}).eq("user_id", uid).eq("kind", kind).in("event_key", group);
    if (error || !data || count !== data.length) throw new MatchPoolLoadError();
    for (const row of data) found.add(row.event_key);
  }
  return found;
}

function matchEnvelope(admin: Admin, uid: string, c: PushCandidate): Envelope | null {
  const item = internalAckItemOf(c.kind, c.pairKey);
  if (!item) return null;
  const expiresAt = Date.now() + PUSH_TTL_SECONDS[c.kind] * 1000;
  return {kind: c.kind, key: pairEventKey(item.customerId, item.propertyId), expiresAt,
    async verify() {
      const allowed = await loadAllowedInternalPairs(admin, uid);
      return allowed.ok && isInternalAckAllowed(item, allowed.pairs) ? expiresAt : 0;
    }};
}

function shareEnvelope(admin: Admin, uid: string, c: SharePushCandidate, reshare = false): Envelope | null {
  const claim = buildShareClaim(c.tab, c.entityId, c);
  if (!claim) return null;
  const key = shareEventKey(claim);
  const expiresAt = Math.min(c.expiresAt ?? Infinity, Date.now() + PUSH_TTL_SECONDS[c.tab] * 1000);
  return {kind: "share", key, expiresAt,
    async verify() {
      const [target, prefs, snapshot] = await Promise.all([
        resolveAlertDispatchTarget(admin, uid,
          c.tab === "navi" ? "schedule" : c.tab === "customers" ? "customer" : "property", c.entityId),
        loadRemoteUiPrefsForUser(admin, uid),
        admin.rpc("alert_share_snapshot", {p_user:uid, p_owner:claim.ownerId, p_item:c.entityId}),
      ]);
      if (!target?.workspaceShared || target.ownerId !== claim.ownerId || target.generation !== claim.generation ||
          target.ownerUserIds.includes(uid) || prefs.failed || snapshot.error ||
          !parseShareSnapshot(snapshot.data)?.some(e => e.key === key && !e.acked) ||
          (reshare
            ? !shouldDeliverShare({tab:c.tab, id:c.entityId, ownerId:claim.ownerId, generation:claim.generation}, prefs)
            : !computeSharePushCandidates({foreign:[{...c, id:c.entityId}], alerts:prefs.alerts, hides:prefs.hides}).length)) return 0;
      return Math.min(expiresAt, target.expiresAt ?? Infinity);
    }};
}

// 즉시 발송과 주기 조회 모두 구독별 전송 직전에 현재 세대와 계정 확인 기록을 검사한다.
async function dispatchCheckedReshares(admin: Admin, uid: string, target?: Parameters<typeof dispatchReshares>[2]) {
  return dispatchReshares(admin, uid, target, async (input, entity) => {
    const event = shareEnvelope(admin, uid, { ...entity, entityId: entity.id, pairKey: "", label: "" }, true);
    if (!event) return false;
    const expiresAt = await event.verify();
    if (expiresAt <= Date.now() || (await confirmed(admin, uid, "share", [event.key])).has(event.key)) return false;
    return sendShareWebPush({ ...input, checked: { expiresAt, eventKey: event.key } });
  });
}

async function prepare<T extends {pairKey:string}>(admin: Admin, uid: string, candidates: T[],
  sent: Set<string>, make: (c:T) => Envelope | null) {
  const events = new Map<T, Envelope>();
  for (const c of candidates) {
    const event = make(c);
    if (event && event.expiresAt > Date.now() && !sent.has(event.kind + ":" + c.pairKey)) events.set(c,event);
  }
  for (const kind of ["match", "newMatch", "share"] as const) {
    const keys = [...events.values()].filter(e => e.kind === kind).map(e => e.key);
    const exclude = await confirmed(admin, uid, kind, keys);
    for (const [c,e] of events) if (e.kind === kind && exclude.has(e.key)) events.delete(c);
  }
  return events;
}

async function sendToSubscriptions(
  admin: Admin, userId: string, subs: SubRow[],
  event: Envelope | undefined,
  send: (sub: SubRow, checked?: CheckedPush) => Promise<boolean>
): Promise<boolean> {
  let anySent = false;
  for (const sub of subs) {
    const subscriptionsTable = () => admin.from("push_subscriptions");
    try {
      let checked: CheckedPush | undefined;
      if (event) {
        const {data, error} = await subscriptionsTable().select("p256dh,auth").eq("user_id", userId)
          .eq("endpoint",sub.endpoint).maybeSingle();
        if (error || !data || data.auth !== sub.auth || data.p256dh !== sub.p256dh) continue;
        const expiresAt = await event.verify();
        if (expiresAt <= Date.now() || (await confirmed(admin,userId,event.kind,[event.key])).has(event.key)) break;
        checked = {eventKey:event.key, expiresAt};
      }
      if (await send(sub, checked)) anySent = true;
    } catch (error) {
      if (error instanceof SubscriptionExpired) {
        await subscriptionsTable().delete().eq("user_id",userId).eq("endpoint",sub.endpoint)
          .eq("p256dh",sub.p256dh).eq("auth",sub.auth);
      } else {
        console.warn("push deferred", event?.kind ?? "legacy");
      }
    }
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
  sync: boolean,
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

  const events = sync ? await prepare(admin, userId, candidates, sentKeys, c => matchEnvelope(admin, userId, c)) : null;
  for (const candidate of candidates) {
    const dedupeKey = `${candidate.kind}:${candidate.pairKey}`;
    if (sentKeys.has(dedupeKey) || (events && !events.has(candidate))) {
      continue;
    }

    const customer = customerById.get(candidate.customerId);
    const property = propertyById.get(candidate.propertyId);
    if (!customer || !property) continue;

    const anySent = await sendToSubscriptions(admin, userId, subs, events?.get(candidate), (sub, checked) =>
      sendMatchWebPush({
        subscription: sub,
        checked,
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
      const logged = await admin.from("alert_push_log").upsert(
        {
          user_id: userId,
          pair_key: candidate.pairKey,
          kind: candidate.kind,
          sent_at: new Date().toISOString(),
        },
        { onConflict: "user_id,pair_key,kind" }
      );
      if (logged.error) console.warn("push accepted but recording failed");
      sentKeys.add(dedupeKey);
      sent += 1;
    }
  }

  return { sent, skipped: candidates.length - sent };
}

async function dispatchShareCandidates(
  admin: ReturnType<typeof createAdminClient>,
  userId: string,
  origin: string,
  subs: SubRow[],
  sentKeys: Set<string>,
  candidates: SharePushCandidate[],
  sync: boolean
): Promise<{ shareSent: number; shareSkipped: number }> {
  let shareSent = 0;

  const events = sync ? await prepare(admin, userId, candidates, sentKeys, c => shareEnvelope(admin, userId, c)) : null;
  for (const candidate of candidates) {
    const dedupeKey = `share:${candidate.pairKey}`;
    if (sentKeys.has(dedupeKey) || (events && !events.has(candidate))) {
      continue;
    }

    const anySent = await sendToSubscriptions(admin, userId, subs, events?.get(candidate), (sub, checked) =>
      sendShareWebPush({
        subscription: sub,
        checked,
        tab: candidate.tab,
        entityId: candidate.entityId,
        label: candidate.label,
        userId,
        origin,
      })
    );

    if (anySent) {
      const logged = await admin.from("alert_push_log").upsert(
        {
          user_id: userId,
          pair_key: candidate.pairKey,
          kind: "share",
          sent_at: new Date().toISOString(),
        },
        { onConflict: "user_id,pair_key,kind" }
      );
      if (logged.error) console.warn("push accepted but recording failed");
      sentKeys.add(dedupeKey);
      shareSent += 1;
    }
  }

  return { shareSent, shareSkipped: candidates.length - shareSent };
}

/** cron용 — 사용자 전체 매칭·팀공유 스캔 */
export async function dispatchAllAlertsForUser(
  admin: ReturnType<typeof createAdminClient>,
  userId: string,
  origin: string,
  opts?: { pruneStale?: boolean; sync?: boolean }
): Promise<AlertDispatchStats> {
  const reshare = opts?.sync && RESHARE_PUSH_ENABLED;
  const [customers, properties, foreignShared, uiPrefs, subsRes, sentKeys] =
    await Promise.all([
      loadMatchPoolCustomersForUser(admin, userId, { strict: true }),
      loadMatchPoolPropertiesForUser(admin, userId, { strict: true }),
      reshare ? [] : loadForeignSharedEntitiesForUser(admin, userId),
      loadRemoteUiPrefsForUser(admin, userId),
      subscriptions(admin, userId),
      loadSentKeys(admin, userId),
    ]);

  const subs = subsRes as SubRow[];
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

  const matchStats = await dispatchMatchCandidates(
    admin,
    userId,
    origin,
    subs,
    sentKeys,
    matchCandidates,
    !!opts?.sync && ALERT_D1_BUILD_ENABLED,
    { customers: visible.customers, properties: visible.properties }
  );
  const shareStats = reshare ? await dispatchCheckedReshares(admin, userId) : await dispatchShareCandidates(
    admin,
    userId,
    origin,
    subs,
    sentKeys,
    shareCandidates,
    !!opts?.sync && ALERT_D1_BUILD_ENABLED
  );

  if (opts?.pruneStale !== false) {
    const activeKeys = new Set([
      ...allCandidates.map((c) => `${c.kind}:${c.pairKey}`),
      ...foreignShared.map(c => `share:share:${c.tab}:${c.id}`),
    ]);
    await pruneStaleAlertPushLogs(admin, userId, activeKeys);
  }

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
  origin: string,
  sync: boolean | ReadonlySet<string> = false
): Promise<AlertDispatchStats & { skippedUsers: number }> {
  const total = { sent: 0, skipped: 0, shareSent: 0, shareSkipped: 0, skippedUsers: 0 };
  for (const userId of userIds) {
    let result: AlertDispatchStats;
    try {
      result = await dispatchAllAlertsForUser(admin, userId, origin, {sync: typeof sync === "boolean" ? sync : sync.has(userId)});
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
  origin: string,
  sync = false
): Promise<AlertDispatchStats> {
  const subsRes = await subscriptions(admin, userId);
  const subs = subsRes as SubRow[];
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
    sync && ALERT_D1_BUILD_ENABLED,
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
    ownerId?: string;
    expiresAt?: number;
    generation?: number;
  },
  origin: string,
  sync = false
): Promise<AlertDispatchStats> {
  if (sync && RESHARE_PUSH_ENABLED) {
    return { sent: 0, skipped: 0, ...await dispatchCheckedReshares(admin, userId, input) };
  }
  const [uiPrefs, subsRes, sentKeys] = await Promise.all([
    loadRemoteUiPrefsForUser(admin, userId),
    subscriptions(admin, userId),
    loadSentKeys(admin, userId),
  ]);

  const subs = subsRes as SubRow[];
  if (subs.length === 0) {
    return { sent: 0, skipped: 0, shareSent: 0, shareSkipped: 0 };
  }

  const shareCandidates = computeSharePushCandidates({
    foreign: [
      {
        id: input.entityId,
        tab: input.tab,
        label: input.label,
        ownerId: input.ownerId,
        expiresAt: input.expiresAt,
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
    shareCandidates,
    sync && ALERT_D1_BUILD_ENABLED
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
    sync?: boolean;
    allowedRecipients?: ReadonlySet<string> | null;
    productionPilot?: (admin: ReturnType<typeof createAdminClient>, ids: string[]) => Promise<ReadonlySet<string> | null>;
    actorUserId: string;
    workspaceId: string | null | undefined;
    entityKind: "customer" | "property" | "schedule";
    entityId: string;
    label: string;
    workspaceShared: boolean;
    /** 소유자·등록자 — 팀공유 알림 수신자에서 제외(없으면 요청자만 제외) */
    ownerUserIds?: string[];
    /** 고객 공유 세대(내부용) */
    ownerId?: string;
    expiresAt?: number;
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

  // Preview is isolated. Production keeps the legacy path for every other recipient.
  const pilot = await input.productionPilot?.(admin, userIds);
  for (const userId of userIds) {
    const sync = pilot ? pilot.has(userId) : input.sync;
    if (input.allowedRecipients && !input.allowedRecipients.has(userId)) continue;
    let matchStats;
    try {
      matchStats = await dispatchMatchAlertsForEntity(
        admin,
        userId,
        input.entityId,
        input.origin,
        sync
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
      const shareStats = await dispatchShareAlertForEntity(
        admin,
        userId,
        {
          tab,
          entityId: input.entityId,
          label: input.label,
          ownerId: input.ownerId,
          expiresAt: input.expiresAt,
          generation: input.generation,
        },
        input.origin,
        sync
      );
      shareSent += shareStats.shareSent;
      shareSkipped += shareStats.shareSkipped;
    }
  }

  return { sent, skipped, shareSent, shareSkipped };
}

export { isWebPushConfigured };
