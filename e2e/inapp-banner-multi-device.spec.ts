import { randomUUID } from "crypto";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import {
  getAppAuth,
  futureYmd,
  insertCustomer,
  insertSchedule,
  insertSharedProperty,
  loginViaUi,
  purgeE2eUser,
  requireE2eBackendEnv,
  serviceSupabase,
  signupViaUi,
  uniqueUser,
} from "./helpers";
import { createTeamPair } from "./teamHelpers";
import { isAlertD1BuildEnabled, isLoopbackHostname } from "../src/lib/alertAcknowledgements";

const d3 = isAlertD1BuildEnabled({
  NEXT_PUBLIC_ALERT_D1_TEST_ENABLED: process.env.NEXT_PUBLIC_ALERT_D1_TEST_ENABLED,
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
});

/**
 * ALERT-MULTI 2단계 — 같은 계정의 두 세션(독립 브라우저 컨텍스트)에서 공유·채팅 배너가 서버 선점으로 한 번만 표시되는지,
 * 다른 계정은 선점할 수 없는지를 실제 API·격리 DB(service role 픽스처)로 검증한다.
 * 표시 총합은 두 세션의 실제 DOM(`[data-alert-id]`) 입장 기록을 합친 값이고, 요청 결과(won/lost)는 두 세션의 응답을 합친 값이다.
 */

test.beforeEach(({ page: _page }, testInfo) => {
  requireE2eBackendEnv(testInfo);
});

const CLAIM_URL = "/api/alerts/banner-claim";
const UNREAD_URL = /\/api\/property-inquiries\/unread(?:\?|$)/;

type ClaimLog = { status: number; result: string | null; type: string | null; messageId: string | null; at: number };

type Session = { page: Page; ctx: BrowserContext; claims: ClaimLog[] };

/** 실제 DOM 입장 기록을 탭에 보존해 같은 카드가 다시 그려져도 별개 표시로 센다. */
async function instrument(page: Page): Promise<ClaimLog[]> {
  await page.addInitScript(() => {
    const key = "e2e-alert-multi-displays";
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
  const claims: ClaimLog[] = [];
  page.on("response", (res) => {
    if (!res.url().endsWith(CLAIM_URL) || res.request().method() !== "POST") return;
    void (async () => {
      let body: { result?: string } | null = null;
      try { body = (await res.json()) as { result?: string }; } catch { body = null; }
      let type: string | null = null;
      let messageId: string | null = null;
      try {
        const sent = JSON.parse(res.request().postData() ?? "{}") as { type?: string; messageId?: string };
        type = sent.type ?? null;
        messageId = sent.messageId ?? null;
      } catch { type = null; }
      claims.push({ status: res.status(), result: body?.result ?? null, type, messageId, at: Date.now() });
    })();
  });
  return claims;
}

async function seenIds(page: Page, kind: "share" | "chat"): Promise<string[]> {
  return page.evaluate((k) => {
    const seen = JSON.parse(sessionStorage.getItem("e2e-alert-multi-displays") ?? "[]") as Array<{ id: string; kind: string }>;
    return seen.filter((entry) => entry.kind === k).map((entry) => entry.id);
  }, kind);
}

/** 두 세션의 실제 표시 총합(중복 ID 는 각 세션에서 따로 센다 — 같은 카드가 두 곳에 뜨면 2) */
async function totalShown(sessions: Session[], kind: "share" | "chat"): Promise<number> {
  let n = 0;
  for (const s of sessions) n += (await seenIds(s.page, kind)).length;
  return n;
}

function count(sessions: Session[], type: "share" | "chat", result: string): number {
  return sessions.flatMap((s) => s.claims).filter((c) => c.type === type && c.status !== 0 && c.result === result).length;
}

async function waitSeeded(page: Page, memberId: string) {
  await page.waitForFunction((uid) => {
    try {
      const s = JSON.parse(localStorage.getItem(`realty_team_alerts_v2:${uid}`) ?? "{}");
      return s.shareSeeded?.properties === true;
    } catch { return false; }
  }, memberId, { timeout: 30_000 });
}

/** 같은 계정으로 독립 세션(새 컨텍스트)을 하나 더 연다 */
async function openSecondSession(browser: Browser, user: { username: string; password: string }): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await loginViaUi(page, user);
  return { ctx, page };
}

function toMicroZ(ts: string): string {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})(?:\.(\d+))?(?:Z|\+00:00)$/.exec(ts);
  if (!m) throw new Error(`unexpected timestamp: ${ts}`);
  return `${m[1]}T${m[2]}.${(m[3] ?? "").padEnd(6, "0").slice(0, 6)}Z`;
}

/** service role 픽스처 — 소유자↔멤버 문의 방과 소유자 발신 메시지(테스트 계정 삭제 시 함께 지워진다) */
async function insertThread(ownerId: string, memberId: string): Promise<string> {
  const admin = serviceSupabase();
  const id = randomUUID();
  const { error } = await admin.from("property_inquiry_threads").insert({
    id,
    customer_owner_id: ownerId,
    property_owner_id: memberId,
    initiator_kind: "customer",
    initiator_id: ownerId,
  });
  if (error) throw new Error(`insert thread: ${error.message}`);
  return id;
}

async function insertMessage(threadId: string, senderId: string, presetId?: string): Promise<{ id: string; at: string }> {
  const admin = serviceSupabase();
  const id = presetId ?? randomUUID();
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

async function claimApi(page: Page, body: unknown): Promise<{ status: number; result: string | null }> {
  const auth = await getAppAuth(page);
  if (!auth?.access_token) throw new Error("no app auth");
  const res = await page.request.post(CLAIM_URL, {
    headers: { Authorization: `Bearer ${auth.access_token}` },
    data: body as Record<string, unknown>,
  });
  const json = (await res.json().catch(() => ({}))) as { result?: string };
  return { status: res.status(), result: json.result ?? null };
}

/** 미읽음 조회를 붙잡았다가 한꺼번에 놓는다 — 읽음 1건 + 새 수신 1건이 한 응답에 함께 반영되도록 */
async function holdUnread(page: Page): Promise<() => Promise<void>> {
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  await page.route(UNREAD_URL, async (route) => {
    await gate;
    await route.continue().catch(() => undefined);
  });
  return async () => {
    release();
    await page.unroute(UNREAD_URL);
  };
}

for (const tab of ["customers", "properties", "navi"] as const) {
  test(`D3 ${tab} • 두 기기와 추가 탭, 직접 확인·오프라인 재공유·탈퇴`, async ({ browser, baseURL }) => {
    test.skip(!d3 || !baseURL || !isLoopbackHostname(new URL(baseURL).hostname), "격리 DB 050과 로컬 D1 빌드 전용");
    test.setTimeout(180_000);
    const pair = await createTeamPair(browser);
    const ownerId = (await getAppAuth(pair.ownerPage))?.user?.id;
    const auth = await getAppAuth(pair.memberPage);
    const uid = auth?.user?.id;
    if (!ownerId || !uid || !auth?.access_token) throw Error("auth missing");
    const b = await openSecondSession(browser, pair.member);
    try {
      const pages = [pair.memberPage, await pair.memberCtx.newPage(), b.page];
      const logs = await Promise.all(pages.map(instrument));
      const path = tab === "navi" ? "/schedules" : "/" + tab;
      const table = tab === "properties" ? "listed_properties" : tab === "navi" ? "schedules" : tab;
      const admin = serviceSupabase();
      await Promise.all(pages.map(async (page) => {
        await page.goto(path);
        await page.waitForFunction((id) => localStorage.getItem(`realty_share_baseline_v1:${id}`) !== null, uid);
      }));
      const opts = { ownerUserId: ownerId, workspaceId: pair.ws.workspaceId };
      const { id } = tab === "customers" ? await insertCustomer({ ...opts, shared: true, name: "D3 확인" })
        : tab === "properties" ? await insertSharedProperty({ ...opts, shared: true, marker: "D3-" + Date.now() })
        : await insertSchedule({ ...opts, visitDate: futureYmd(10), guestName: "D3 일정" });
      const toggle = async (on: boolean) => {
        const { error } = await admin.from(table).update({ workspace_shared: on }).eq("user_id", ownerId).eq("id", id);
        if (error) throw error;
      };
      if (tab === "navi") await toggle(true);
      const event = (g: number) => `share:${tab}:${ownerId}:g${g}:${id}`;
      const entries = async (g: number) => {
        const counts = await Promise.all(pages.map(async (p) =>
          (await seenIds(p, "share")).filter((k) => k === event(g) + "@0").length));
        return [counts[0] + counts[1], counts[2]];
      };
      const badge = (p: Page) => p.evaluate(({ uid, tab, id }) =>
        JSON.parse(localStorage.getItem("realty_team_alerts_v2:" + uid) ?? "{}").unseenShare?.[tab]?.includes(id), { uid, tab, id });
      const refresh = (p: Page) => p.evaluate(() => { window.dispatchEvent(new Event("online")); });
      await Promise.all(pages.map(refresh));
      await expect.poll(() => entries(1), { timeout: 30_000 }).toEqual([1, 1]);
      const banner = b.page.locator('[data-alert-kind="share"]');
      if (tab === "customers") {
        await banner.getByRole("link").click();
        await expect(b.page).toHaveURL(new RegExp("/customers\\?scrollShare=" + id));
      } else if (tab === "properties") {
        await banner.getByRole("button", { name: "알림 닫기" }).click();
      } else {
        const box = await banner.boundingBox();
        if (!box) throw Error("missing banner");
        await b.page.mouse.move(box.x + 40, box.y + 20);
        await b.page.mouse.down();
        await b.page.mouse.move(box.x + 240, box.y + 20, { steps: 8 });
        await b.page.mouse.up();
      }
      for (const p of pages) {
        await expect.poll(() => badge(p), { timeout: 15_000 }).toBe(false);
        await expect(p.locator('[data-alert-kind="share"]')).toHaveCount(0);
      }
      await b.ctx.setOffline(true);
      await toggle(false);
      await toggle(true);
      await Promise.all(pages.slice(0, 2).map(refresh));
      await expect.poll(() => entries(2), { timeout: 20_000 }).toEqual([1, 0]);
      await b.ctx.setOffline(false);
      await expect.poll(() => entries(2), { timeout: 20_000 }).toEqual([1, 1]);
      const post = async (generation: number) => {
        // 구 세대와 탈퇴 후 검사는 독립된 요청이다. 배너 자동 닫기와 재접속 사이에
        // 만료될 수 있는 유휴 연결을 재사용하지 않는다.
        const response = await pair.memberPage.request.post("/api/alerts/acknowledgements", {
          headers: { Authorization: "Bearer " + auth.access_token, Connection: "close" },
          data: { acks: [{ kind: "share", key: event(generation) }] },
        });
        expect(response.status()).toBe(200);
        expect((await response.json()).results[0].result).toBe("rejected");
      };
      await post(1);
      await expect(banner).toHaveCount(0, { timeout: 12_000 });
      await Promise.all(pages.map((p) => p.reload()));
      for (const p of pages) await expect.poll(() => badge(p)).toBe(true);
      expect(await entries(1)).toEqual([1, 1]);
      expect(await entries(2)).toEqual([1, 1]);
      expect(logs.flat().filter((x) => x.type === "share")).toHaveLength(0);
      const { error } = await admin.from("workspace_members").delete().eq("user_id", uid).eq("workspace_id", opts.workspaceId);
      if (error) throw error;
      await Promise.all(pages.map(refresh));
      for (const p of pages) await expect.poll(() => badge(p), { timeout: 15_000 }).toBe(false);
      await post(2);
    } finally {
      await Promise.all([pair.ownerCtx.close(), pair.memberCtx.close(), b.ctx.close()]);
      await purgeE2eUser(uid);
      await purgeE2eUser(ownerId);
    }
  });
}

test("같은 계정 두 세션: 공유 신규·재공유는 각각 한 번만 표시되고 서버 결과는 won 1·lost 1, 다른 계정·지난 세대는 거절된다", async ({ browser }) => {
  test.skip(d3, "기존 049 단일 승자 모드에서 검증");
  test.setTimeout(300_000);
  const pair = await createTeamPair(browser);
  let ownerId: string | undefined, memberId: string | undefined, otherId: string | undefined;
  let second: { ctx: BrowserContext; page: Page } | null = null;
  let third: { ctx: BrowserContext; page: Page } | null = null;
  try {
    ownerId = (await getAppAuth(pair.ownerPage))?.user?.id;
    memberId = (await getAppAuth(pair.memberPage))?.user?.id;
    if (!ownerId || !memberId) throw new Error("team auth missing");

    // 같은 계정(멤버)의 두 컨텍스트 — 둘 다 /properties
    const claims1 = await instrument(pair.memberPage);
    second = await openSecondSession(browser, pair.member);
    const claims2 = await instrument(second.page);
    const s1: Session = { page: pair.memberPage, ctx: pair.memberCtx, claims: claims1 };
    const s2: Session = { page: second.page, ctx: second.ctx, claims: claims2 };
    const sessions = [s1, s2];
    await Promise.all(sessions.map((s) => s.page.setViewportSize({ width: 390, height: 820 })));
    await Promise.all(sessions.map((s) => s.page.goto("/properties")));
    await Promise.all(sessions.map((s) => waitSeeded(s.page, memberId!)));

    // 1) 신규 공유 — 두 세션 모두 같은 후보를 만들지만 서버가 한 곳만 승인한다
    const prop = await insertSharedProperty({
      ownerUserId: ownerId, workspaceId: pair.ws.workspaceId, shared: true, marker: `multi-${Date.now()}`,
    });
    await expect.poll(() => count(sessions, "share", "won"), { timeout: 40_000 }).toBe(1);
    await expect.poll(() => count(sessions, "share", "lost"), { timeout: 40_000 }).toBeGreaterThanOrEqual(1);
    await expect.poll(() => totalShown(sessions, "share"), { timeout: 20_000 }).toBe(1);
    await pair.memberPage.waitForTimeout(3_000);
    expect(await totalShown(sessions, "share"), "두 화면 합계 1").toBe(1);
    expect(count(sessions, "share", "won"), "승자 1건").toBe(1);
    // 첫 lost 쪽은 DOM 0회이고 로컬 표시 이력도 새로 남기지 않는다(표시한 쪽만 이력 보유)
    for (const s of sessions) {
      const shownHere = (await seenIds(s.page, "share")).length;
      const hist = await s.page.evaluate((uid) => {
        try { return Object.keys(JSON.parse(localStorage.getItem(`realty_inapp_alert_shown_v1:${uid}`) ?? "{}")); } catch { return []; }
      }, memberId);
      expect(hist.some((k) => k.includes(prop.id)), "로컬 표시 이력은 실제 표시한 세션에만").toBe(shownHere > 0);
    }

    // 2) 읽음·배지는 배너 표시와 독립이다 — 배너를 닫아도(자동 종료) 미확인 배지는 두 세션 모두 유지
    for (const s of sessions) {
      await expect(s.page.locator(`#list-property-${prop.id}`).getByText("신규 팀공유", { exact: true })).toBeVisible({ timeout: 30_000 });
    }

    // 3) 다른 계정·지난 세대·엉뚱한 항목은 선점할 수 없다(409), 형식 오류는 400, 인증 없음은 401
    const other = uniqueUser("oth");
    const otherCtx = await browser.newContext();
    const otherPage = await otherCtx.newPage();
    third = { ctx: otherCtx, page: otherPage };
    await signupViaUi(otherPage, other);
    await loginViaUi(otherPage, other);
    otherId = (await getAppAuth(otherPage))?.user?.id;
    const shareBody = (generation: number, itemId = prop.id) => ({ type: "share", kind: "properties", ownerId, itemId, generation });
    expect((await claimApi(otherPage, shareBody(1))).status, "다른 팀·다른 계정").toBe(409);
    expect((await claimApi(pair.memberPage, shareBody(99))).status, "현재 세대가 아닌 값").toBe(409);
    expect((await claimApi(pair.memberPage, shareBody(1, randomUUID()))).status, "없는 항목").toBe(409);
    expect((await claimApi(pair.memberPage, { type: "share", kind: "properties", ownerId, itemId: prop.id })).status, "세대 필드 없음").toBe(400);
    expect((await claimApi(pair.memberPage, shareBody(1))).result, "이미 선점된 세대는 lost").toBe("lost");
    expect((await pair.memberPage.request.post(CLAIM_URL, { data: shareBody(1) })).status(), "인증 없음").toBe(401);
    // 다른 계정의 시도가 내 기록을 바꾸지 못했다 — 같은 세대는 계속 lost
    expect((await claimApi(second.page, shareBody(1))).result).toBe("lost");

    // 4) 재공유(세대 증가) — 새 카드이므로 다시 한 번만 표시된다. 이전 세대는 더 이상 선점할 수 없다.
    const before = { shown: await totalShown(sessions, "share"), won: count(sessions, "share", "won") };
    const admin = serviceSupabase();
    await admin.from("listed_properties").update({ workspace_shared: false }).eq("id", prop.id);
    await pair.memberPage.waitForTimeout(2_500);
    await admin.from("listed_properties").update({ workspace_shared: true }).eq("id", prop.id);
    await expect.poll(() => count(sessions, "share", "won"), { timeout: 60_000 }).toBe(before.won + 1);
    await expect.poll(() => totalShown(sessions, "share"), { timeout: 30_000 }).toBe(before.shown + 1);
    await pair.memberPage.waitForTimeout(3_000);
    expect(await totalShown(sessions, "share"), "재공유도 두 화면 합계 1건 추가").toBe(before.shown + 1);
    expect((await claimApi(pair.memberPage, shareBody(1))).status, "지난 세대").toBe(409);
  } finally {
    await Promise.all([pair.ownerCtx.close(), pair.memberCtx.close(), second?.ctx.close(), third?.ctx.close()].map((p) => p?.catch(() => undefined)));
    await purgeE2eUser(otherId);
    await purgeE2eUser(memberId);
    await purgeE2eUser(ownerId);
  }
});

test("D4 채팅 • 기기별 표시·묶음 닫기·새 수신 보존·실제 열람 분리", async ({ browser, baseURL }) => {
  test.skip(!d3 || !baseURL || !isLoopbackHostname(new URL(baseURL).hostname), "로컬 D1 빌드와 격리 050·051 전용");
  test.setTimeout(180_000);
  const pair = await createTeamPair(browser);
  const owner = (await getAppAuth(pair.ownerPage))?.user?.id;
  const uid = (await getAppAuth(pair.memberPage))?.user?.id;
  const b = await openSecondSession(browser, pair.member);
  try {
    if (!owner || !uid) throw Error("auth missing");
    const pages = [pair.memberPage, await pair.memberCtx.newPage(), b.page];
    const claims = await Promise.all(pages.map(instrument));
    const db = serviceSupabase();
    const thread = await insertThread(owner, uid);
    // 미리 불러온 말풍선도 실제 열람될 수 있으므로 탭 시험 기기의 미리보기부터 차단한다.
    await b.page.route("**/api/property-inquiries/**/messages*", r => r.abort());
    const card = (page: Page) => page.locator('[data-alert-kind="chat"]');
    const badge = (page: Page) => page.locator('[data-bottom-tab-bar] a[href="/chat"] [aria-label^="새 알림"]');
    const refresh = async () => Promise.all(pages.map(p => p.evaluate(() => window.dispatchEvent(new Event("online")))));
    const receipts = async () => {
      const { data, error } = await db.from("property_inquiry_message_reads")
        .select("message_id").eq("thread_id", thread).eq("user_id", uid);
      if (error) throw error;
      return data.map(r => r.message_id).sort();
    };
    const displays = async (id: string) => {
      const counts = await Promise.all(pages.map(async p => (await seenIds(p, "chat")).filter(k => k.includes(id)).length));
      return [counts[0] + counts[1], counts[2]];
    };
    await Promise.all(pages.map(async p => {
      await p.goto("/properties");
      await p.waitForFunction(id => localStorage.getItem(`realty_chat_initial_v1:${id}`) !== null, uid);
    }));
    const release = await Promise.all(pages.map(holdUnread));
    await insertMessage(thread, owner);
    const second = await insertMessage(thread, owner);
    await Promise.all(release.map(run => run()));
    await refresh();
    await expect.poll(() => displays(second.id)).toEqual([1, 1]);
    await expect(card(b.page)).toContainText("2건");
    const third = await insertMessage(thread, owner);
    await card(b.page).getByRole("button", { name: "알림 닫기" }).click();
    await refresh();
    await expect.poll(() => displays(third.id), { timeout: 30_000 }).toEqual([1, 1]);
    for (const p of pages) await expect(badge(p)).toHaveText("1");
    expect(await receipts()).toEqual([]);
    await expect(card(b.page)).toHaveCount(0, { timeout: 10_000 }); // 자동 종료
    await expect(badge(b.page)).toHaveText("1");
    await Promise.all(pages.map(p => p.reload()));
    for (const p of pages) await expect(badge(p)).toHaveText("1");
    const fourth = await insertMessage(thread, owner);
    await refresh();
    await expect.poll(() => displays(fourth.id), { timeout: 30_000 }).toEqual([1, 1]);
    expect(await displays(third.id)).toEqual([1, 1]);
    // 탭 후 채팅방이 실제 말풍선을 그리기 전까지 영수증이 없어야 한다.
    await card(b.page).getByRole("link").click();
    await expect(b.page).toHaveURL(new RegExp("/chat/" + thread));
    await expect.poll(async () => {
      const { data, error } = await db.from("alert_acknowledgements").select("event_key").eq("user_id", uid).eq("kind", "chat");
      if (error) throw error;
      return data.length;
    }).toBe(3);
    expect(await receipts()).toEqual([]);
    await b.page.unrouteAll();
    await b.page.reload();
    await expect.poll(receipts, { timeout: 30_000 }).toContain(third.id);
    await refresh();
    for (const p of pages) await expect(badge(p)).toHaveCount(0);
    expect(claims.flat().filter(c => c.type === "chat")).toHaveLength(0);
  } finally {
    await Promise.all([pair.ownerCtx.close(), pair.memberCtx.close(), b.ctx.close()]);
    await purgeE2eUser(uid);
    await purgeE2eUser(owner);
  }
});

test("같은 계정 두 세션: 채팅은 초기 200 뒤 수신·읽음+새 수신(미읽음 수 동일)에도 한 번만 표시되고, 오프라인·차단·이전 승인은 로컬 승인으로 대신하지 않는다", async ({ browser }) => {
  test.skip(d3, "기존 049 채팅 선점 모드 전용");
  test.setTimeout(300_000);
  const pair = await createTeamPair(browser);
  let ownerId: string | undefined, memberId: string | undefined, otherId: string | undefined;
  let first: { ctx: BrowserContext; page: Page } | null = null;
  let second: { ctx: BrowserContext; page: Page } | null = null;
  let third: { ctx: BrowserContext; page: Page } | null = null;
  try {
    ownerId = (await getAppAuth(pair.ownerPage))?.user?.id;
    memberId = (await getAppAuth(pair.memberPage))?.user?.id;
    if (!ownerId || !memberId) throw new Error("team auth missing");
    const admin = serviceSupabase();
    await pair.memberCtx.close();

    // 두 세션이 열리기 전에 이미 미읽음 1건이 있다 — 첫 성공 조회(200)는 기준만 잡고 배너를 만들지 않는다
    const threadId = await insertThread(ownerId, memberId);
    const m1 = await insertMessage(threadId, ownerId);

    const firstCtx = await browser.newContext();
    const memberPage = await firstCtx.newPage();
    first = { ctx: firstCtx, page: memberPage };
    const secondCtx = await browser.newContext();
    second = { ctx: secondCtx, page: await secondCtx.newPage() };
    const claims1 = await instrument(memberPage);
    const claims2 = await instrument(second.page);
    await loginViaUi(memberPage, pair.member);
    await loginViaUi(second.page, pair.member);
    const s1: Session = { ...first, claims: claims1 };
    const s2: Session = { page: second.page, ctx: second.ctx, claims: claims2 };
    const sessions = [s1, s2];
    await Promise.all(sessions.map((s) => s.page.setViewportSize({ width: 390, height: 820 })));
    await Promise.all(sessions.map((s) => Promise.all([
      s.page.waitForResponse((r) => UNREAD_URL.test(r.url()) && r.status() === 200, { timeout: 40_000 }),
      s.page.goto("/properties"),
    ])));
    await memberPage.waitForTimeout(7_000);
    expect(await totalShown(sessions, "chat"), "초기 미읽음은 배너가 아니다").toBe(0);
    expect(count(sessions, "chat", "won") + count(sessions, "chat", "lost")).toBe(0);

    // 1) 초기 200 뒤 새 수신 — 두 세션 합계 1, 서버 결과 won 1·lost ≥1
    const m2 = await insertMessage(threadId, ownerId);
    await expect.poll(() => count(sessions, "chat", "won"), { timeout: 40_000 }).toBe(1);
    await expect.poll(() => totalShown(sessions, "chat"), { timeout: 20_000 }).toBe(1);
    await memberPage.waitForTimeout(4_000);
    expect(await totalShown(sessions, "chat"), "두 화면 합계 1").toBe(1);
    expect(count(sessions, "chat", "lost")).toBeGreaterThanOrEqual(1);
    // 정상 경쟁의 첫 lost 쪽: DOM 표시 0건, 신규 로컬 표시 이력 0건(오류가 없었으므로 복구 대상 아님)
    for (const s of sessions) {
      const shown = await seenIds(s.page, "chat");
      const history = await s.page.evaluate((uid) => {
        try { return Object.keys(JSON.parse(localStorage.getItem(`realty_inapp_alert_shown_v1:${uid}`) ?? "{}")); } catch { return []; }
      }, memberId);
      const hasHistory = history.some((k) => k.includes(m2.id));
      expect(hasHistory, "표시 이력은 실제 표시한 세션에만 있다").toBe(shown.length > 0);
    }

    // 2) 다른 계정·지난 위치·읽은 메시지는 선점할 수 없다
    const other = uniqueUser("oth");
    const otherCtx = await browser.newContext();
    const otherPage = await otherCtx.newPage();
    third = { ctx: otherCtx, page: otherPage };
    await signupViaUi(otherPage, other);
    await loginViaUi(otherPage, other);
    otherId = (await getAppAuth(otherPage))?.user?.id;
    const chatBody = (m: { id: string; at: string }) => ({ type: "chat", threadId, at: m.at, messageId: m.id });
    expect((await claimApi(otherPage, chatBody(m2))).status, "참여자가 아닌 계정").toBe(409);
    expect((await claimApi(memberPage, chatBody(m2))).result, "이미 선점된 위치").toBe("lost");
    expect((await claimApi(memberPage, chatBody(m1))).result, "이전 위치는 기록을 내리지 못한다").toBe("lost");
    expect((await claimApi(pair.ownerPage, chatBody(m2))).status, "본인이 보낸 메시지").toBe(409);
    expect((await claimApi(memberPage, { ...chatBody(m2), at: "2020-01-01T00:00:00.000000Z" })).status, "시각 불일치").toBe(409);

    // 3) 이전 메시지를 읽고 새 메시지가 들어오는 경우 — m1·m2 를 읽고 m3 가 들어오면(수 2→1, 위치 전진) 새 수신이다.
    //    이어서 기준(미읽음 1건, 위치 m3)이 잡히면, 한 번의 조회 응답에 "m3 읽음 + m4 수신"이 함께 담기게 해
    //    미읽음 수가 1→1 로 그대로여도 위치가 전진한 새 수신이 표시되는지 확인한다.
    const markRead = async (messageIds: string[]) => {
      const { data, error } = await admin.rpc("mark_property_inquiry_read", {
        p_actor: memberId, p_thread_id: threadId, p_message_ids: messageIds,
      });
      expect(error).toBeNull();
      expect(data?.unread_count).toBe(0);
    };
    await markRead([m1.id, m2.id]);
    const lostBeforeThird = count(sessions, "chat", "lost");
    const m3 = await insertMessage(threadId, ownerId);
    // 두 세션이 m3 를 기준으로 삼을 때까지 기다린다(이 건은 새 수신이므로 배너가 한 번 뜬다)
    await expect.poll(() => count(sessions, "chat", "won"), { timeout: 40_000 }).toBe(2);
    await expect.poll(() => count(sessions, "chat", "lost"), { timeout: 40_000 }).toBeGreaterThan(lostBeforeThird);
    await expect.poll(() => totalShown(sessions, "chat"), { timeout: 20_000 }).toBe(2);
    // 기준 확정 뒤: 미읽음 수 1 그대로, m3 를 읽고 m4 를 받는다(같은 응답에 반영)
    const releases = await Promise.all(sessions.map((s) => holdUnread(s.page)));
    const m4 = await (async () => {
      try {
        await markRead([m3.id]);
        return await insertMessage(threadId, ownerId);
      } finally {
        await Promise.all(releases.map((r) => r()));
      }
    })();
    await expect.poll(() => count(sessions, "chat", "won"), { timeout: 40_000 }).toBe(3);
    await expect.poll(() => totalShown(sessions, "chat"), { timeout: 20_000 }).toBe(3);
    // m4 에 대한 두 세션의 won·lost 응답이 모두 도착할 때까지 기다린다 — 뒤늦은 m4 요청이 4번 단계에 섞이지 않도록
    const m4Replies = (s: Session) => s.claims.filter((c) => c.type === "chat" && c.messageId === m4.id && c.status === 200).length;
    await expect.poll(() => Math.min(m4Replies(s1), m4Replies(s2)), { timeout: 40_000 }).toBeGreaterThanOrEqual(1);
    await expect.poll(() => count(sessions, "chat", "lost"), { timeout: 40_000 }).toBeGreaterThan(lostBeforeThird);
    expect(
      sessions.flatMap((s) => s.claims).filter((c) => c.messageId === m4.id && c.result === "won").length,
      "m4 승자 1"
    ).toBe(1);
    expect(
      sessions.flatMap((s) => s.claims).filter((c) => c.messageId === m4.id && c.result === "lost").length,
      "m4 lost 응답 도착"
    ).toBeGreaterThanOrEqual(1);
    await memberPage.waitForTimeout(4_000);
    expect(await totalShown(sessions, "chat"), "미읽음 수가 같아도 새 위치는 두 화면 합계 1건 추가").toBe(3);
    expect((await claimApi(memberPage, chatBody(m3))).status, "읽은 이전 메시지의 선점은 거절").toBe(409);

    // 4) 차단(선점 요청 실패) — 이 세션은 로컬로 승인해 표시하지 않고, 다른 세션이 표시한다. 차단을 풀면 재시도 결과는 lost 다.
    //    m5 id 를 미리 정해 요청 본문의 messageId 로만 m5 요청을 차단한다(다른 메시지 요청은 그대로 통과).
    const m5Id = randomUUID();
    const isM5 = (c: ClaimLog) => c.type === "chat" && c.messageId === m5Id;
    const dom5 = async (s: Session) => (await seenIds(s.page, "chat")).filter((id) => id.includes(m5Id)).length;
    const hist5 = (s: Session) => s.page.evaluate(([uid, mid]) => {
      try { return Object.keys(JSON.parse(localStorage.getItem(`realty_inapp_alert_shown_v1:${uid}`) ?? "{}")).filter((k) => k.includes(mid)).length; } catch { return 0; }
    }, [memberId, m5Id] as const);
    let aborted = 0;
    await second.page.route(`**${CLAIM_URL}`, (route) => {
      let sentId: string | null = null;
      try { sentId = (JSON.parse(route.request().postData() ?? "{}") as { messageId?: string }).messageId ?? null; } catch { sentId = null; }
      if (sentId !== m5Id) return route.continue();
      aborted += 1;
      return route.abort();
    });
    const wonBefore = count(sessions, "chat", "won");
    const m5 = await insertMessage(threadId, ownerId, m5Id);
    await expect.poll(() => count(sessions, "chat", "won"), { timeout: 40_000 }).toBe(wonBefore + 1);
    await expect.poll(() => dom5(s1), { timeout: 20_000 }).toBe(1);
    await second.page.waitForTimeout(7_000);
    expect(aborted, "차단 중 m5 선점 요청이 중단된 횟수").toBeGreaterThanOrEqual(1);
    expect(await dom5(s2), "차단 중 이 세션의 m5 표시 0회").toBe(0);
    expect(await hist5(s2), "차단 중 이 세션의 m5 로컬 이력 0건").toBe(0);
    expect(s2.claims.filter(isM5).filter((c) => c.status === 200).length, "차단 중 이 세션은 m5 응답을 받지 못했다").toBe(0);
    await second.page.unroute(`**${CLAIM_URL}`);
    // 2-C: 차단 중 실제 선점 오류가 있었으므로, 해제 뒤 같은 사건의 재시도 lost 는 복구 쪽에서 정확히 한 번 더 표시된다(정상 승자 1 + 복구 1).
    await expect.poll(
      () => s2.claims.filter((c) => isM5(c) && c.status === 200 && c.result === "lost").length,
      { timeout: 30_000, message: "차단 해제 뒤 이 세션이 m5 HTTP 200 lost 를 받았다" }
    ).toBeGreaterThanOrEqual(1);
    await expect.poll(() => dom5(s2), { timeout: 20_000 }).toBe(1);
    await second.page.waitForTimeout(9_000);
    expect(await dom5(s1), "정상 승자 쪽 m5 DOM 1").toBe(1);
    expect(await dom5(s2), "복구 쪽은 같은 사건을 한 번만").toBe(1);
    expect(await hist5(s1), "승자 쪽 m5 이력 1").toBe(1);
    expect(await hist5(s2), "복구 쪽 m5 이력 1").toBe(1);
    expect(sessions.flatMap((s) => s.claims).filter((c) => isM5(c) && c.result === "won").length, "m5 승자 1").toBe(1);

    // 5) 오프라인 — 두 번째 세션이 끊긴 사이의 수신을 첫 세션이 표시하고, 복구 뒤 이 세션은 같은 위치를 다시 표시하지 않는다
    const shownBeforeOffline = await totalShown(sessions, "chat");
    await second.ctx.setOffline(true);
    const m6 = await insertMessage(threadId, ownerId);
    await expect.poll(() => totalShown(sessions, "chat"), { timeout: 40_000 }).toBe(shownBeforeOffline + 1);
    await second.page.waitForTimeout(3_000);
    // 오프라인이라 이 세션은 m6 선점 요청 자체를 보내지 못했다 — 차단(요청 중단)과 달리 오류 기록이 없으므로 복귀 후 첫 lost 는 0회여야 한다
    expect(s2.claims.filter((c) => c.messageId === m6.id).length, "오프라인 중 m6 선점 응답 없음").toBe(0);
    await second.ctx.setOffline(false);
    await second.page.waitForTimeout(12_000);
    expect(await totalShown(sessions, "chat"), "복구 뒤에도 같은 위치는 다시 표시되지 않는다").toBe(shownBeforeOffline + 1);
    expect((await claimApi(memberPage, chatBody(m6))).result).toBe("lost");
    expect((await claimApi(memberPage, chatBody(m5))).result).toBe("lost");
    expect((await claimApi(memberPage, chatBody(m4))).result).toBe("lost");

    // 6) 이전 승인 — 이미 표시한 위치는 새로고침 뒤에도 다시 표시되지 않는다
    const shownBeforeReload = await totalShown(sessions, "chat");
    await memberPage.reload();
    await memberPage.waitForTimeout(10_000);
    expect(await totalShown(sessions, "chat"), "새로고침 뒤 재표시 없음").toBe(shownBeforeReload);
    // 닫기와 읽음은 분리 — 읽음 처리하지 않았으므로 미읽음 합계는 서버에 그대로 남아 있다
    const { data: unread } = await admin.rpc("property_inquiry_unread_counts", { p_user: memberId, p_thread_ids: null });
    expect((unread as { total?: number } | null)?.total ?? 0).toBeGreaterThanOrEqual(3);
  } finally {
    await Promise.all([pair.ownerCtx.close(), pair.memberCtx.close(), first?.ctx.close(), second?.ctx.close(), third?.ctx.close()].map((p) => p?.catch(() => undefined)));
    await purgeE2eUser(otherId);
    await purgeE2eUser(memberId);
    await purgeE2eUser(ownerId);
  }
});
