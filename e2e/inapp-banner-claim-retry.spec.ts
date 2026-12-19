import { isAlertD1BuildEnabled } from "../src/lib/alertAcknowledgements";
import { randomUUID } from "crypto";
import { expect, test, type Browser, type Page, type Route } from "@playwright/test";
import {
  getAppAuth,
  insertCustomer,
  insertSharedProperty,
  loginViaUi,
  purgeE2eUser,
  requireE2eBackendEnv,
  serviceSupabase,
  signupViaUi,
  uniqueUser,
} from "./helpers";
import { createTeamPair } from "./teamHelpers";

/**
 * 2-C — 선점 오류(시간 초과·미도달) 뒤 같은 사건의 재시도에서 받은 유효한 lost 는 이 기기에서 한 번 표시한다.
 * 로컬 DB·실제 API 를 쓰고 전달 시점만 제어한다(Playwright route). 서버 결과는 바꾸지 않는다.
 *  - delay    : 첫 요청을 2.5초 늦춰 전달 → 정상 won, 표시 1회
 *  - unreached: 첫 요청이 서버에 닿지 못함(abort) → 재시도 won, 표시 1회
 *  - withhold : 서버는 처리(won)했지만 응답을 9.5초 보류 → 클라이언트 8초 제한 오류 → 5초 뒤 재시도 lost → 복구 표시 1회
 * 표시 합계는 실제 DOM 입장 기록(MutationObserver)으로, 서버 결과는 이 탭의 응답으로 센다.
 */

test.beforeEach(({ page: _page }, testInfo) => {
  requireE2eBackendEnv(testInfo);
});

const CLAIM_URL = "/api/alerts/banner-claim";
const UNREAD_URL = /\/api\/property-inquiries\/unread(?:\?|$)/;
const REPEAT = 3;

type Mode = "delay" | "unreached" | "withhold";
type ClaimLog = { status: number; result: string | null; type: string | null };

async function instrument(page: Page): Promise<ClaimLog[]> {
  await page.addInitScript(() => {
    const key = "e2e-claim-retry-displays";
    const seen = JSON.parse(sessionStorage.getItem(key) ?? "[]") as Array<{ id: string; kind: string }>;
    const mounted = new WeakSet<HTMLElement>();
    const record = () => {
      let changed = false;
      document.querySelectorAll<HTMLElement>("[data-alert-id]").forEach((el) => {
        const id = el.dataset.alertId;
        if (!id || mounted.has(el)) return;
        mounted.add(el);
        seen.push({ id, kind: el.dataset.alertKind ?? "" });
        changed = true;
      });
      if (changed) sessionStorage.setItem(key, JSON.stringify(seen));
    };
    new MutationObserver(record).observe(document, { childList: true, subtree: true });
  });
  // 서버 결과는 route 핸들러에서 route.fetch 직후 한 번만 계측한다(보류된 첫 won 은 page 'response' 이벤트에 잡히지 않고, 이중 계수도 막는다)
  return [];
}

async function seenIds(page: Page, kind: "share" | "chat"): Promise<string[]> {
  return page.evaluate((k) => {
    const seen = JSON.parse(sessionStorage.getItem("e2e-claim-retry-displays") ?? "[]") as Array<{ id: string; kind: string }>;
    return seen.filter((entry) => entry.kind === k).map((entry) => entry.id);
  }, kind);
}

async function shownHistory(page: Page, uid: string): Promise<Record<string, number>> {
  return page.evaluate((u) => {
    try { return JSON.parse(localStorage.getItem(`realty_inapp_alert_shown_v1:${u}`) ?? "{}") as Record<string, number>; } catch { return {}; }
  }, uid);
}

function count(claims: ClaimLog[], type: "share" | "chat", result: string): number {
  return claims.filter((c) => c.type === type && c.result === result).length;
}

/** 사건 식별자 — 실제 앱 요청 본문의 필드 순서에 의존하지 않고 파싱한 값으로 만든다 */
function eventIdent(c: { type?: string; messageId?: string; itemId?: string; generation?: number } | null): string {
  return `${c?.type ?? ""}|${c?.messageId ?? c?.itemId ?? ""}|${c?.generation ?? ""}`;
}

/**
 * 사건별 첫 요청에만 모드를 적용하고, 이후 요청은 그대로 전달한다. 모든 요청은 route.fetch 로 실제 API 에 보내고
 * 그 직후(보류 전) 서버 결과를 claims 에 한 번만 기록한다. 미도달(abort)은 서버에 닿지 않으므로 기록하지 않는다.
 * withhold 는 응답 전체를 9.5초 보류(헤더 보류 모의) — 본문 단계 보류는 별도 HTTP 프록시 검증 대상이다.
 */
async function controlClaims(page: Page, claims: ClaimLog[], getMode: () => Mode | null, attempts: Map<string, number>) {
  await page.route(`**${CLAIM_URL}`, async (route: Route) => {
    let parsed: { type?: string; messageId?: string; itemId?: string; generation?: number } | null = null;
    try { parsed = JSON.parse(route.request().postData() ?? "{}"); } catch { parsed = null; }
    const ident = eventIdent(parsed);
    const n = (attempts.get(ident) ?? 0) + 1;
    attempts.set(ident, n);
    const mode = n === 1 ? getMode() : null;
    if (mode === "unreached") return route.abort().catch(() => undefined);
    if (mode === "delay") await new Promise((r) => setTimeout(r, 2_500));
    let res;
    try { res = await route.fetch(); } catch { return route.abort().catch(() => undefined); }
    const json = (await res.json().catch(() => null)) as { result?: string } | null;
    claims.push({ status: res.status(), result: json?.result ?? null, type: parsed?.type ?? null });
    if (mode === "withhold") await new Promise((r) => setTimeout(r, 9_500));
    return route.fulfill({ response: res }).catch(() => undefined);
  });
}

function toMicroZ(ts: string): string {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})(?:\.(\d+))?(?:Z|\+00:00)$/.exec(ts);
  if (!m) throw new Error(`unexpected timestamp: ${ts}`);
  return `${m[1]}T${m[2]}.${(m[3] ?? "").padEnd(6, "0").slice(0, 6)}Z`;
}

async function insertThread(ownerId: string, memberId: string): Promise<string> {
  const id = randomUUID();
  const { error } = await serviceSupabase().from("property_inquiry_threads").insert({
    id, customer_owner_id: ownerId, property_owner_id: memberId, initiator_kind: "customer", initiator_id: ownerId,
  });
  if (error) throw new Error(`insert thread: ${error.message}`);
  return id;
}

async function insertMessage(threadId: string, senderId: string): Promise<{ id: string; at: string }> {
  const admin = serviceSupabase();
  const id = randomUUID();
  const { data, error } = await admin
    .from("property_inquiry_messages")
    .insert({ id, thread_id: threadId, sender_id: senderId, body: "e2e", client_request_id: randomUUID().replace(/-/g, "") })
    .select("created_at")
    .single();
  if (error || !data) throw new Error(`insert message: ${error?.message}`);
  await admin
    .from("property_inquiry_threads")
    .update({ last_message_id: id, last_message_sender_id: senderId, last_message_at: data.created_at })
    .eq("id", threadId);
  return { id, at: toMicroZ(String(data.created_at)) };
}

test("채팅: 지연·미도달·응답 보류(8초 오류→재시도 lost)를 각 3회 — 사건당 화면 1회, 복귀·새로고침 재등장 0회, 새 메시지는 별도 1회", async ({ browser }) => {
  test.skip(isAlertD1BuildEnabled({
    NEXT_PUBLIC_ALERT_D1_TEST_ENABLED: process.env.NEXT_PUBLIC_ALERT_D1_TEST_ENABLED,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  }), "채팅 2-C는 기존 049 선점 모드 전용");
  test.setTimeout(900_000);
  const pair = await createTeamPair(browser);
  let ownerId: string | undefined, memberId: string | undefined;
  let ctx: Awaited<ReturnType<typeof browser.newContext>> | null = null;
  const tally: Record<string, { events: number; errorThenLost: number; shown: number[] }> = {};
  try {
    ownerId = (await getAppAuth(pair.ownerPage))?.user?.id;
    memberId = (await getAppAuth(pair.memberPage))?.user?.id;
    if (!ownerId || !memberId) throw new Error("team auth missing");
    await pair.memberCtx.close();
    const threadId = await insertThread(ownerId, memberId);
    await insertMessage(threadId, ownerId); // 초기 미읽음 — 기준만 잡고 배너를 만들지 않는다

    ctx = await browser.newContext();
    const page = await ctx.newPage();
    const claims = await instrument(page);
    let mode: Mode | null = null;
    const attempts = new Map<string, number>();
    await controlClaims(page, claims, () => mode, attempts);
    await loginViaUi(page, pair.member);
    await page.setViewportSize({ width: 390, height: 820 });
    await Promise.all([
      page.waitForResponse((r) => UNREAD_URL.test(r.url()) && r.status() === 200, { timeout: 40_000 }),
      page.goto("/properties"),
    ]);
    await page.waitForTimeout(7_000);
    expect((await seenIds(page, "chat")).length, "초기 미읽음은 배너가 아니다").toBe(0);

    for (const m of ["delay", "unreached", "withhold"] as const) {
      tally[m] = { events: 0, errorThenLost: 0, shown: [] };
      for (let i = 0; i < REPEAT; i += 1) {
        mode = m;
        const shownBefore = (await seenIds(page, "chat")).length;
        const lostBefore = count(claims, "chat", "lost");
        const wonBefore = count(claims, "chat", "won");
        const msg = await insertMessage(threadId, ownerId);
        const body = eventIdent({ type: "chat", messageId: msg.id });
        await expect.poll(() => seenIds(page, "chat").then((x) => x.length), {
          timeout: 60_000,
          message: `${m} #${i + 1} 표시`,
        }).toBe(shownBefore + 1);
        // 같은 사건은 더 이상 표시되지 않는다(숨김·복귀·잔여 재시도 포함)
        await page.waitForTimeout(7_000);
        const ids = await seenIds(page, "chat");
        expect(ids.length, `${m} #${i + 1}: 사건당 화면 1회`).toBe(shownBefore + 1);
        const id = ids[ids.length - 1];
        expect(id).toContain(msg.id);
        expect((await shownHistory(page, memberId))[id], "실제 입장한 카드만 로컬 표시 이력").toBeDefined();
        const wonDelta = count(claims, "chat", "won") - wonBefore;
        const lostDelta = count(claims, "chat", "lost") - lostBefore;
        if (m === "withhold") {
          expect(wonDelta, "서버는 첫 요청에서 won").toBe(1);
          expect(lostDelta, "재시도 결과는 서버에서 lost 로 유지").toBeGreaterThanOrEqual(1);
          tally[m].errorThenLost += 1;
        } else {
          expect(lostDelta, `${m}: 첫 lost 없음`).toBe(0);
        }
        expect(attempts.get(body) ?? 0, `${m}: 요청 수`).toBeGreaterThanOrEqual(m === "delay" ? 1 : 2);
        tally[m].events += 1;
        tally[m].shown.push(ids.length - shownBefore);
      }
    }

    // 숨김·복귀·새로고침 — 이미 표시한 사건은 다시 나타나지 않는다
    const total = (await seenIds(page, "chat")).length;
    await page.goto("/customers");
    await page.goto("/properties");
    await page.reload();
    await page.waitForTimeout(12_000);
    expect((await seenIds(page, "chat")).length, "복귀·새로고침 뒤 재등장 0회").toBe(total);

    // 새 메시지는 별도 사건 1회(오류 상태 비승계)
    mode = null;
    const next = await insertMessage(threadId, ownerId);
    await expect.poll(() => seenIds(page, "chat").then((x) => x.length), { timeout: 60_000 }).toBe(total + 1);
    expect((await seenIds(page, "chat")).at(-1)).toContain(next.id);
    console.log("[2-C chat tally]", JSON.stringify(tally));
  } finally {
    await Promise.all([pair.ownerCtx.close(), pair.memberCtx.close(), ctx?.close()].map((p) => p?.catch(() => undefined)));
    await purgeE2eUser(memberId);
    await purgeE2eUser(ownerId);
  }
});

test("공유: 응답 보류(오류→재시도 lost)는 1회 표시, 첫 lost 와 재공유는 각각 규칙대로, 새로고침 재등장 0회", async ({ browser }) => {
  test.setTimeout(600_000);
  const pair = await createTeamPair(browser);
  let ownerId: string | undefined, memberId: string | undefined;
  try {
    ownerId = (await getAppAuth(pair.ownerPage))?.user?.id;
    memberId = (await getAppAuth(pair.memberPage))?.user?.id;
    if (!ownerId || !memberId) throw new Error("team auth missing");
    const page = pair.memberPage;
    const claims = await instrument(page);
    let mode: Mode | null = null;
    const attempts = new Map<string, number>();
    await controlClaims(page, claims, () => mode, attempts);
    await page.setViewportSize({ width: 390, height: 820 });
    await page.goto("/properties");
    await page.waitForFunction((uid) => {
      try { return JSON.parse(localStorage.getItem(`realty_team_alerts_v2:${uid}`) ?? "{}").shareSeeded?.properties === true; } catch { return false; }
    }, memberId, { timeout: 30_000 });

    const attemptsOf = (itemId: string) => [...attempts].filter(([k]) => k.includes(itemId)).reduce((s, [, n]) => s + n, 0);
    const tally: Record<string, { events: number; errorThenLost: number; shown: number[] }> = {};
    let lastPropId = "";
    for (const m of ["delay", "unreached", "withhold"] as const) {
      tally[m] = { events: 0, errorThenLost: 0, shown: [] };
      for (let i = 0; i < REPEAT; i += 1) {
        mode = m;
        const shownBefore = (await seenIds(page, "share")).length;
        const wonBefore = count(claims, "share", "won");
        const lostBefore = count(claims, "share", "lost");
        const prop = await insertSharedProperty({ ownerUserId: ownerId, workspaceId: pair.ws.workspaceId, shared: true, marker: `retry-${m}-${i}-${Date.now()}` });
        lastPropId = prop.id;
        await expect.poll(() => seenIds(page, "share").then((x) => x.length), { timeout: 60_000, message: `${m} #${i + 1} 표시` }).toBe(shownBefore + 1);
        await page.waitForTimeout(7_000);
        const ids = await seenIds(page, "share");
        expect(ids.length, `${m} #${i + 1}: 사건당 화면 1회`).toBe(shownBefore + 1);
        expect((await shownHistory(page, memberId))[ids[ids.length - 1]], "실제 입장한 카드만 로컬 표시 이력").toBeDefined();
        const wonDelta = count(claims, "share", "won") - wonBefore;
        const lostDelta = count(claims, "share", "lost") - lostBefore;
        if (m === "withhold") {
          expect(wonDelta, "서버는 첫 요청에서 won").toBe(1);
          expect(lostDelta, "재시도 결과는 서버에서 lost 로 유지").toBeGreaterThanOrEqual(1);
          tally[m].errorThenLost += 1;
        } else {
          expect(lostDelta, `${m}: 첫 lost 없음`).toBe(0);
        }
        expect(attemptsOf(prop.id), `${m}: 요청 수`).toBeGreaterThanOrEqual(m === "delay" ? 1 : 2);
        tally[m].events += 1;
        tally[m].shown.push(ids.length - shownBefore);
      }
    }

    // 재공유(새 세대)는 별도 사건 — 이번에는 오류 없이 한 번 표시
    mode = null;
    const total = (await seenIds(page, "share")).length;
    const admin = serviceSupabase();
    await admin.from("listed_properties").update({ workspace_shared: false }).eq("id", lastPropId);
    await page.waitForTimeout(2_500);
    await admin.from("listed_properties").update({ workspace_shared: true }).eq("id", lastPropId);
    await expect.poll(() => seenIds(page, "share").then((x) => x.length), { timeout: 60_000 }).toBe(total + 1);
    await page.waitForTimeout(5_000);
    expect((await seenIds(page, "share")).length, "재공유 1회").toBe(total + 1);

    await page.reload();
    await page.waitForTimeout(10_000);
    expect((await seenIds(page, "share")).length, "새로고침 뒤 재등장 0회").toBe(total + 1);
    console.log("[2-C share tally]", JSON.stringify(tally));
  } finally {
    await Promise.all([pair.ownerCtx.close(), pair.memberCtx.close()].map((p) => p.catch(() => undefined)));
    await purgeE2eUser(memberId);
    await purgeE2eUser(ownerId);
  }
});

type MatchMode = "delay" | "drop" | "read";

/** 서버의 profiles.ui_prefs 에서 이 쌍을 "읽음"으로 바꾼다(service role 픽스처) — 표시 기록(matchBanner)은 그대로 둔다 */
async function markPairReadOnServer(uid: string, pair: string) {
  const admin = serviceSupabase();
  const { data } = await admin.from("profiles").select("ui_prefs").eq("id", uid).single();
  const prefs = (data?.ui_prefs ?? {}) as { alerts?: Record<string, unknown> };
  const alerts = (prefs.alerts ?? {}) as Record<string, unknown>;
  const strip = (v: unknown) => (Array.isArray(v) ? v.filter((x) => x !== pair) : []);
  const known = (v: unknown) => [...new Set([...(Array.isArray(v) ? (v as string[]) : []), pair])];
  const next = {
    ...prefs,
    alerts: {
      ...alerts,
      matchSeeded: true,
      knownMatch: known(alerts.knownMatch),
      knownNewMatch: known(alerts.knownNewMatch),
      unseenMatchCustomer: strip(alerts.unseenMatchCustomer),
      unseenMatchProperty: strip(alerts.unseenMatchProperty),
      unseenNewMatchCustomer: strip(alerts.unseenNewMatchCustomer),
      unseenNewMatchProperty: strip(alerts.unseenNewMatchProperty),
    },
  };
  const { data: updated, error } = await admin.from("profiles").update({ ui_prefs: next }).eq("id", uid).select("id");
  if (error || !updated || updated.length !== 1) throw new Error(`읽음 픽스처 갱신 실패: ${error?.message ?? "행 없음"}`);
}

/**
 * 실제 내부 매칭(고객·매물 저장으로 발생)에서 ui_prefs 저장 응답만 제어한다. 개인 데이터는 출력하지 않고 수치만 반환한다.
 *  - delay: 선점 쓰기는 반영되고 응답이 9.4초 늦게 도착 → 정상 won, 표시 1회
 *  - drop : 선점 쓰기는 반영됐지만 응답이 유실 → 오류 → 재시도에서 미확인+이미 선점 → 복구 표시 1회
 *  - read : drop 과 같지만 그 사이 서버에서 읽음 처리 → 읽음 우선, 표시 0회
 */
async function runMatchScenario(browser: Browser, mode: MatchMode): Promise<{ screen: number; intercepted: boolean; recorded: boolean; retryReads: number }> {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  let uid: string | undefined;
  try {
    await instrument(page);
    const user = uniqueUser("e2e");
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    uid = (await getAppAuth(page))?.user?.id;
    if (!uid) throw new Error("auth missing");
    await page.setViewportSize({ width: 390, height: 820 });
    // 초기 설정·매칭 기준이 잡힌 뒤(matchSeeded)에만 새 매칭을 만든다
    await page.goto("/about");
    await page.waitForFunction((u) => {
      try { return JSON.parse(localStorage.getItem(`realty_team_alerts_v2:${u}`) ?? "{}").matchSeeded === true; } catch { return false; }
    }, uid, { timeout: 25_000 });
    await page.waitForTimeout(1_000);
    const prop = await insertSharedProperty({ ownerUserId: uid, workspaceId: null, marker: "match-retry", shared: false });
    await page.waitForTimeout(1_800);

    let intercepted = false;
    let key = "";
    let retryReads = 0;
    const ownerUid = uid;
    await page.route("**/rest/v1/profiles*", async (route) => {
      const req = route.request();
      if (req.method() === "PATCH" && !intercepted) {
        let shown: Record<string, number> = {};
        try { shown = (req.postDataJSON()?.ui_prefs?.matchBanner?.shown ?? {}) as Record<string, number>; } catch { shown = {}; }
        const k = Object.keys(shown).find((x) => x.includes(prop.id));
        if (k) {
          intercepted = true;
          key = k;
          const res = await route.fetch(); // 선점 쓰기는 실제로 반영된다
          if (mode === "delay") {
            await new Promise((r) => setTimeout(r, 9_400));
            return route.fulfill({ response: res }).catch(() => undefined);
          }
          if (mode === "read") await markPairReadOnServer(ownerUid, k.replace(/^pair:/, ""));
          return route.abort("failed").catch(() => undefined);
        }
      }
      if (intercepted && req.method() === "GET" && new URL(req.url()).searchParams.get("select") === "ui_prefs") retryReads += 1;
      return route.continue();
    });
    await insertCustomer({ ownerUserId: uid, name: "검수", preferredDongs: ["강동구|천호동"] });
    await expect.poll(() => intercepted, { timeout: 20_000, message: "매칭 선점 쓰기 관측" }).toBe(true);
    await page.waitForTimeout(mode === "delay" ? 12_500 : 12_000);
    const screen = await page.evaluate(() => {
      const seen = JSON.parse(sessionStorage.getItem("e2e-claim-retry-displays") ?? "[]") as unknown[];
      return seen.length;
    });
    // 실제 로컬 표시 이력 길이 == 화면 표시 수 (표시하지 않은 카드는 이력 0건)
    const history = Object.keys(await shownHistory(page, uid));
    expect(history.length, `${mode}: 로컬 표시 이력 길이 == 화면 표시`).toBe(screen);
    const { data } = await serviceSupabase().from("profiles").select("ui_prefs").eq("id", uid).single();
    const recorded = Boolean((data?.ui_prefs as { matchBanner?: { shown?: Record<string, number> } } | null)?.matchBanner?.shown?.[key]);
    return { screen, intercepted, recorded, retryReads };
  } finally {
    await ctx.close().catch(() => undefined);
    await purgeE2eUser(uid);
  }
}

test("매칭: 저장 응답 지연·유실 뒤 유효한 재시도는 각 1회 표시, 읽음 우선·이미 읽은 건은 0회", async ({ browser }) => {
  test.setTimeout(600_000);
  const delayed = await runMatchScenario(browser, "delay");
  expect(delayed.recorded, "지연: 선점 기록 반영").toBe(true);
  expect(delayed.screen, "정상 지연: 1회").toBe(1);

  const dropped = await runMatchScenario(browser, "drop");
  expect(dropped.recorded, "유실: 서버에는 선점 기록이 있다").toBe(true);
  expect(dropped.retryReads, "유실: 최신 설정 재조회").toBeGreaterThanOrEqual(1);
  expect(dropped.screen, "유실 뒤 유효한 재시도(미확인+이미 선점): 1회").toBe(1);

  const read = await runMatchScenario(browser, "read");
  expect(read.recorded).toBe(true);
  expect(read.screen, "읽음 우선: 0회").toBe(0);
  console.log("[2-C match tally]", JSON.stringify({ delay: delayed.screen, drop: dropped.screen, read: read.screen }));
});
