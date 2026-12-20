import type { createAdminClient } from "./supabase/admin";
import type { AlertTab } from "./teamAlerts";
import { sharePairKey } from "./alertMessaging";
import { isHiddenByState } from "./teamShareHideGens";
import { loadRemoteUiPrefsForUser, type RemoteUiPrefs } from "./serverUiPrefs";
import { pushAccountKey, SubscriptionExpired, type sendShareWebPush, type PushSubscriptionRow } from "./webPushSend";
import { shareScope, shareWindow, validGeneration, type ShareIdentity } from "./resharePush";

type Admin = ReturnType<typeof createAdminClient>;
type Target = { tab: AlertTab; entityId: string; ownerId?: string };
type Sender = (input: Parameters<typeof sendShareWebPush>[0], entity: ShareIdentity) => Promise<boolean>;
const tables = { customers: "customers", properties: "listed_properties", navi: "schedules" };
const READY = "rs2:ready";
const LEASE_MS = 120_000;
const keyOf = (e: ShareIdentity) => "rs2:" + pushAccountKey(shareScope(e));
const eventKey = (e: ShareIdentity) => keyOf(e) + ":" + e.generation;

function log(admin: Admin, user: string, key: string) {
  return admin.from("alert_push_log").select("id,sent_at")
    .eq("user_id", user).eq("kind", "share").eq("pair_key", key).maybeSingle()
    .throwOnError();
}

function record(user: string, key: string, now: number) {
  return { user_id: user, kind: "share", pair_key: key, sent_at: new Date(now).toISOString() };
}

// 기존 목록은 일정 세대가 없고, 동명 ID의 소유자를 구분하지 못한다.
// 여기서는 세 종류 모두 payload를 읽지 않고 회원·소유자·공유 세대를 서버에서 확인한다.
async function listShares(admin: Admin, user: string, target?: Target, retry = true): Promise<ShareIdentity[]> {
  const { data: member } = await admin.from("workspace_members").select("workspace_id")
    .eq("user_id", user).maybeSingle().throwOnError();
  if (!member?.workspace_id) return [];
  const rows: ShareIdentity[] = [];
  for (const tab of target ? [target.tab] : Object.keys(tables) as AlertTab[]) {
    for (let offset = 0; ; ) {
      let query = admin.from(tables[tab]).select("id,user_id,created_by,workspace_share_generation", {count:"exact"})
        .eq("workspace_id", member.workspace_id).eq("workspace_shared", true).is("deleted_at", null)
        .neq("user_id", user);
      if (target) query = query.eq("id", target.entityId);
      if (target?.ownerId) query = query.eq("user_id", target.ownerId);
      const { data, count } = await query.order("user_id").order("id")
        .range(offset, offset + 499).throwOnError();
      if (count == null || (!data.length && offset < count)) throw Error("공유 조회 불완전");
      for (const row of data) {
        if (!row.id || !row.user_id || row.created_by === user || row.user_id === user) continue;
        const raw = row.workspace_share_generation;
        const generation = typeof raw === "string" && /^\d+$/.test(raw) ? Number(raw) : raw;
        if (!validGeneration(generation)) {
          // 알 수 없는 세대는 0이 아니다. 한 번 더 조회하고 여전히 불명인 경우 보류한다.
          if (retry) rows.push(...await listShares(admin, user, {tab, entityId:row.id, ownerId:row.user_id}, false));
          continue;
        }
        rows.push({ tab, id: row.id, ownerId: row.user_id, generation });
      }
      offset += data.length;
      if (offset >= count) break;
    }
  }
  return rows;
}

export function shouldDeliverShare(e: ShareIdentity, prefs: RemoteUiPrefs) {
  if (prefs.failed || !prefs.alerts?.shareSeeded[e.tab] || !validGeneration(e.generation)) return false;
  if ((prefs.alerts.shareReadThrough?.[shareScope(e)] ?? -1) >= e.generation) return false;
  return !isHiddenByState(prefs.hides, e.tab === "navi" ? "schedules" : e.tab, e.id, e.generation);
}

// 긴 GET URL 및 PostgREST 행 제한을 피한다. 후보별 재확인은 선점 뒤 별도로 한다.
async function recordedKeys(admin: Admin, user: string, keys: string[]) {
  const found = new Set<string>();
  for (let i = 0; i < keys.length; i += 32) {
    const { data } = await admin.from("alert_push_log").select("pair_key")
      .eq("user_id", user).eq("kind", "share").in("pair_key", keys.slice(i, i + 32)).throwOnError();
    for (const row of data) found.add(row.pair_key);
  }
  return found;
}

// 전환 전 한 번 실행. 조회한 세대만 동결하고 준비 표시와 함께 단일 INSERT한다.
// 경합 시 unique(user_id,pair_key,kind)로 한 스냅샷만 채택한다. 구 키는 지우지 않는다.
export async function prepareReshareCutover(admin: Admin, user: string) {
  if ((await log(admin, user, READY)).data) return;
  const rows = await listShares(admin, user);
  const prefs = await loadRemoteUiPrefsForUser(admin, user);
  if (prefs.failed) throw Error("공유 기준 조회 실패");
  const legacy = await recordedKeys(admin, user, rows.map(e => sharePairKey(e.tab, e.id)));
  const now = Date.now();
  const markers = [record(user, READY, now)];
  for (const e of rows) {
    const known = prefs.alerts?.knownShare[e.tab].includes(e.id);
    const unread = prefs.alerts?.unseenShare[e.tab].includes(e.id);
    if (!prefs.alerts?.shareSeeded[e.tab] || (known && !unread) ||
        legacy.has(sharePairKey(e.tab, e.id))) {
      markers.push(record(user, eventKey(e), now));
    }
  }
  const { error } = await admin.from("alert_push_log").insert(markers);
  if (error && (error.code !== "23505" || !(await log(admin, user, READY)).data)) throw error;
}

// 한 수신자의 같은 항목만 직렬화한다. 프로세스가 중단된 경우 만료된 선점만 회수한다.
async function claim(admin: Admin, user: string, key: string, now: number) {
  const take = () => admin.from("alert_push_log").insert(record(user, key, now)).select("id").single();
  let result = await take();
  if (result.error?.code === "23505") {
    const expired = await admin.from("alert_push_log").delete().eq("user_id", user).eq("kind", "share")
      .eq("pair_key", key).lt("sent_at", new Date(now-LEASE_MS).toISOString()).select("id").throwOnError();
    if (!expired.data.length) return null;
    result = await take();
  }
  if (result.error?.code === "23505") return null;
  if (result.error) throw result.error;
  return result.data!.id as string;
}

async function deliver(admin: Admin, user: string, e: ShareIdentity, subs: PushSubscriptionRow[],
  send: Sender, clock: () => number) {
  const key = eventKey(e);
  const lock = keyOf(e) + ":lock";
  let lease = await claim(admin, user, lock, clock());
  for (let retry = 0; !lease && retry < 4; retry++) {
    if ((await log(admin, user, key)).data) return false;
    await new Promise(resolve => setTimeout(resolve, 50 * 2 ** retry));
    lease = await claim(admin, user, lock, clock());
  }
  if (!lease) return false; // 다음 정기 조회에서도 미완료 세대는 남는다.
  let delivered = false;
  try {
    if ((await log(admin, user, key)).data) return false;
    const windowKey = keyOf(e) + ":window";
    const previous = (await log(admin, user, windowKey)).data;
    const lastStart = previous ? Date.parse(previous.sent_at) : undefined;
    let anchor = lastStart;
    let complete = true;
    for (const sub of subs) {
      const receipt = key + ":" + pushAccountKey(sub.endpoint);
      if ((await log(admin, user, receipt)).data) continue;
      // 발송 직전에는 초기 스캔의 권한·확인 상태나 이미 해지된 구독을 신뢰하지 않는다.
      const [current, prefs, active, holder] = await Promise.all([
        listShares(admin, user,{tab:e.tab, entityId:e.id, ownerId:e.ownerId}),
        loadRemoteUiPrefsForUser(admin, user),
        admin.from("push_subscriptions").select("endpoint").eq("user_id", user)
          .eq("endpoint", sub.endpoint).eq("p256dh", sub.p256dh).eq("auth", sub.auth).maybeSingle().throwOnError(),
        log(admin, user, lock),
      ]);
      if (holder.data?.id !== lease || current.length !== 1 || current[0].generation !== e.generation ||
          !shouldDeliverShare(e, prefs)) return delivered;
      if (!active.data) { complete = false; continue; }
      const now = clock();
      if (now - Date.parse(holder.data.sent_at) >= LEASE_MS) return delivered;
      const { start, replace } = shareWindow(now, anchor);
      let ok: boolean;
      try {
        ok = await send({
          userId: user, subscription: sub, tab: e.tab, entityId: e.id, label: "",
          display: {
            tag: "rs2:" + pushAccountKey(user) + ":" + pushAccountKey(shareScope(e)) + ":" + start,
            generation: e.generation,
            replace: replace && lastStart === start,
          },
        }, e);
      } catch (error) {
        if (error instanceof SubscriptionExpired) {
          await admin.from("push_subscriptions").delete().eq("user_id", user).eq("endpoint", sub.endpoint)
            .eq("p256dh", sub.p256dh).eq("auth", sub.auth).throwOnError();
        } else {
          complete = false;
        }
        continue;
      }
      // 확인·철회·유효 시간 만료는 구독 만료가 아니다.
      if (!ok) { complete = false; continue; }
      const writes = [record(user, receipt, now)];
      if (!replace) writes.push(record(user, windowKey, start));
      await admin.from("alert_push_log").upsert(writes,{onConflict:"user_id,pair_key,kind"}).throwOnError();
      anchor = start;
      delivered = true;
    }
    if (complete) await admin.from("alert_push_log").insert(record(user, key, clock())).throwOnError();
    return delivered;
  } finally {
    await admin.from("alert_push_log").delete().eq("id", lease).eq("user_id", user)
      .eq("kind", "share").eq("pair_key", lock).throwOnError();
  }
}

export async function dispatchReshares(admin: Admin, user: string, target: Target | undefined,
  send: Sender, clock = Date.now) {
  const result = { shareSent: 0, shareSkipped: 0 };
  const prefs = await loadRemoteUiPrefsForUser(admin, user);
  if (prefs.failed || !prefs.alerts) return result;
  if (target && !prefs.alerts.shareSeeded[target.tab]) return result;
  const subs: PushSubscriptionRow[] = [];
  for (;;) {
    const {data, count} = await admin.from("push_subscriptions").select("endpoint,p256dh,auth", {count:"exact"})
      .eq("user_id", user).order("id").range(subs.length, subs.length + 499).throwOnError();
    if (count == null || (!data.length && subs.length < count)) return result;
    subs.push(...data);
    if (subs.length >= count) break;
  }
  if (!subs.length) return result;
  await prepareReshareCutover(admin, user);
  const shares = await listShares(admin, user, target);
  const processed = await recordedKeys(admin, user, shares.map(eventKey));
  for (const e of shares) {
    if (!processed.has(eventKey(e)) && shouldDeliverShare(e, prefs) &&
        await deliver(admin, user, e, subs, send, clock)) result.shareSent++;
    else result.shareSkipped++;
  }
  return result;
}
