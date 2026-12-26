import { expect, test } from "@playwright/test";
import { getAppAuth, insertSharedProperty, requireE2eBackendEnv, purgeE2eUser } from "./helpers";
import { createTeamPair } from "./teamHelpers";
import { isAlertD1BuildEnabled } from "../src/lib/alertAcknowledgements";

// 새 방식(D1) 빌드는 직접 닫은 배너를 확인으로 보고, 매칭 배너의 기준도 다르다. 서버 빌드와 같은 환경 변수로 실행한다.
const D1 = isAlertD1BuildEnabled({
  NEXT_PUBLIC_ALERT_D1_TEST_ENABLED: process.env.NEXT_PUBLIC_ALERT_D1_TEST_ENABLED,
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
});

test.beforeEach(({ page: _page }, testInfo) => {
  if (!testInfo.tags.includes("@mock")) requireE2eBackendEnv(testInfo);
});

for (const direction of ["right", "left", "up"] as const) {
test(`상단 3개 알림: 중간 건 ${direction} 스와이프, 맨 위부터 자동 종료, 읽음과 분리`, async ({ browser }) => {
  const pair = await createTeamPair(browser);
  let ownerId: string | undefined, memberId: string | undefined;
  try {
    ownerId = (await getAppAuth(pair.ownerPage))?.user?.id;
    memberId = (await getAppAuth(pair.memberPage))?.user?.id;
    if (!ownerId || !memberId) throw new Error("team auth missing");
    const page = pair.memberPage;
    await page.setViewportSize({ width: 390, height: 820 });
    await page.goto("/properties");
    await page.waitForFunction((uid) => {
      try {
        const s = JSON.parse(localStorage.getItem(`realty_team_alerts_v2:${uid}`) ?? "{}");
        return s.shareSeeded?.properties === true;
      } catch { return false; }
    }, memberId, { timeout: 25_000 });
    // DOM에 실제 입장한 시각을 기록한다. 숨은 카드가 한꺼번에 마운트되는 경우를 검출한다.
    await page.evaluate(() => {
      const stamps: Record<string, number> = {};
      const record = () => {
        const now = performance.now();
        document.querySelectorAll<HTMLElement>("[data-alert-id]").forEach((card) => {
          const id = card.dataset.alertId;
          if (id && stamps[id] === undefined) stamps[id] = now;
        });
      };
      new MutationObserver(record).observe(document.body, { childList: true, subtree: true });
      (window as Window & { alertEntryStamps?: Record<string, number> }).alertEntryStamps = stamps;
    });
    // 첫 동기화 완료 뒤 실제 새 공유 네 건을 추가한다.
    const items = await Promise.all(Array.from({ length: 4 }, (_, i) => insertSharedProperty({
      ownerUserId: ownerId!, workspaceId: pair.ws.workspaceId, shared: true, marker: `stack-${i}-${Date.now()}`,
    })));
    const stack = page.locator("[data-alert-stack]");
    const cards = stack.locator("[data-alert-id]");
    await expect(cards).toHaveCount(3, { timeout: 25_000 });
    const first = await cards.nth(0).getAttribute("data-alert-id");
    const second = await cards.nth(1).getAttribute("data-alert-id");
    const third = await cards.nth(2).getAttribute("data-alert-id");
    expect(first && second && third && new Set([first, second, third]).size === 3).toBeTruthy();
    const times = await page.evaluate((ids) => {
      const stamps = (window as Window & { alertEntryStamps?: Record<string, number> }).alertEntryStamps ?? {};
      return ids.map((id) => stamps[id!]);
    }, [first, second, third]);
    expect(times.every(Number.isFinite)).toBeTruthy();
    expect(times[1] - times[0]).toBeGreaterThanOrEqual(220);
    expect(times[2] - times[1]).toBeGreaterThanOrEqual(220);
    const overlay = page.locator("[data-alert-overlay]");
    await expect(overlay).toHaveCSS("position","fixed");
    expect(Math.abs((await overlay.boundingBox())!.y - 8)).toBeLessThanOrEqual(1);

    await expect(cards.nth(0)).toHaveAttribute("data-alert-auto","on");
    await expect(cards.nth(1)).toHaveAttribute("data-alert-auto","off");
    await expect(cards.nth(2)).toHaveAttribute("data-alert-auto","off");
    await expect(cards.nth(0).locator('[data-alert-icon="property"]')).toBeVisible();
    await expect(cards.nth(0)).toContainText("팀원이 매물 1건을 공유했어요.");
    const middle = cards.nth(1).getByRole("link");
    const box = await middle.boundingBox();
    expect(box).not.toBeNull();
    const x=box!.x+box!.width/2, y=box!.y+box!.height/2;
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x+(direction==="right"?110:direction==="left"?-110:0),y+(direction==="up"?-50:0),{ steps: 8 });
    await page.mouse.up();
    await expect(stack.locator(`[data-alert-id="${second}"]`)).toHaveCount(0,{timeout:4000});
    await expect(page).toHaveURL(/\/properties(?:\?.*)?$/);
    await expect(cards.nth(0)).toHaveAttribute("data-alert-id",first!);
    await expect(cards.nth(1)).toHaveAttribute("data-alert-id",third!);
    await expect(cards).toHaveCount(3);
    // 시간 종료는 첫 카드부터: 다음 카드는 첫 자리에 온 뒤에만 5초가 시작된다.
    await expect(stack.locator(`[data-alert-id="${first}"]`)).toHaveCount(0,{timeout:8000});
    await expect(cards.nth(0)).toHaveAttribute("data-alert-id",third!);
    await expect(cards.nth(0)).toHaveAttribute("data-alert-auto","on");
    const listCard = (alertId: string | null) => page.locator(`#list-property-${items.find(p => alertId?.includes(`:${p.id}@`))?.id}`);
    const fresh = (alertId: string | null) => listCard(alertId).getByText("신규 팀공유",{exact:true});
    // 저절로 닫힌 배너는 확인이 아니다.
    await expect(fresh(first)).toBeVisible();
    // 직접 민 배너: 새 방식은 확인으로 보고 이름표를 내린다. 기존 방식은 배너만 지운다. 어느 쪽이든 공유는 그대로다.
    await expect(listCard(second)).toBeVisible();
    await expect(fresh(second)).toHaveCount(D1 ? 0 : 1);
    // 개별 카드 탭은 그 링크로만 이동한다.
    const nextLink = cards.nth(0).getByRole("link");
    const href = await nextLink.getAttribute("href");
    expect(href).toBeTruthy();
    await nextLink.click();
    await expect(page).toHaveURL(new RegExp(href!.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")+"$"));
  } finally {
    await pair.ownerCtx.close();
    await pair.memberCtx.close();
    await purgeE2eUser(memberId);
    await purgeE2eUser(ownerId);
  }
});

}

test("이미 보여 준 알림은 새로고침 뒤 서버 전체 조회 전에도 다시 뜨지 않고 새 공유는 계속 표시한다", async ({ browser }) => {
  const pair = await createTeamPair(browser);
  let ownerId: string | undefined, memberId: string | undefined;
  try {
    ownerId = (await getAppAuth(pair.ownerPage))?.user?.id;
    memberId = (await getAppAuth(pair.memberPage))?.user?.id;
    if (!ownerId || !memberId) throw new Error("team auth missing");
    const page = pair.memberPage;
    await page.setViewportSize({ width: 390, height: 820 });
    const seeded = () => page.waitForFunction((uid) => {
      try {
        const s = JSON.parse(localStorage.getItem(`realty_team_alerts_v2:${uid}`) ?? "{}");
        return s.shareSeeded?.properties === true;
      } catch { return false; }
    }, memberId, { timeout: 25_000 });
    await page.goto("/properties");
    await seeded();
    await insertSharedProperty({
      ownerUserId: ownerId, workspaceId: pair.ws.workspaceId, shared: true, marker: `reload-a-${Date.now()}`,
    });
    const cards = page.locator("[data-alert-stack] [data-alert-id]");
    await expect(cards).toHaveCount(1, { timeout: 25_000 });
    const shownId = await cards.first().getAttribute("data-alert-id");
    if (!shownId) throw new Error("banner id missing");
    // 시간 종료로 사라진 뒤(이력 기록) 새로고침한다.
    await expect(page.locator(`[data-alert-id="${shownId}"]`)).toHaveCount(0, { timeout: 12_000 });
    const historyKey = `realty_inapp_alert_shown_v1:${memberId}`;
    const aged = await page.evaluate(({ historyKey, shownId }) => {
      const shown = JSON.parse(localStorage.getItem(historyKey) ?? "{}");
      if (typeof shown[shownId] !== "number") return false;
      shown[shownId] = Date.now() - 2 * 60 * 60 * 1000;
      localStorage.setItem(historyKey, JSON.stringify(shown));
      return true;
    }, { historyKey, shownId });
    expect(aged).toBe(true);

    const propertyList = /\/rest\/v1\/listed_properties(?:\?|$)/;
    let allowFetch!: () => void;
    const fetchGate = new Promise<void>((resolve) => { allowFetch = resolve; });
    await page.route(propertyList, async (route) => {
      if (route.request().method() === "GET") await fetchGate;
      await route.continue();
    });
    try {
      await Promise.all([page.waitForRequest(propertyList), page.reload()]);
      await expect(page.locator(`[data-alert-id="${shownId}"]`)).toHaveCount(0);
      expect(await page.evaluate(({ historyKey, shownId }) => {
        const shown = JSON.parse(localStorage.getItem(historyKey) ?? "{}");
        return typeof shown[shownId] === "number";
      }, { historyKey, shownId })).toBe(true);
    } finally {
      allowFetch();
    }
    await page.unrouteAll({ behavior: "wait" });
    // 큐·알림 동작은 유지: 새 공유는 새 카드로 표시된다.
    await insertSharedProperty({
      ownerUserId: ownerId, workspaceId: pair.ws.workspaceId, shared: true, marker: `reload-b-${Date.now()}`,
    });
    await expect(cards).toHaveCount(1, { timeout: 25_000 });
    expect(await cards.first().getAttribute("data-alert-id")).not.toBe(shownId);
  } finally {
    await pair.ownerCtx.close();
    await pair.memberCtx.close();
    await purgeE2eUser(memberId);
    await purgeE2eUser(ownerId);
  }
});

test("홈·고객·매물·채팅·네비 전환에서도 화면 최상단 8px에 고정하고 큐를 유지한다", async ({ browser }) => {
  const pair = await createTeamPair(browser);
  let ownerId: string | undefined, memberId: string | undefined;
  try {
    ownerId = (await getAppAuth(pair.ownerPage))?.user?.id;
    memberId = (await getAppAuth(pair.memberPage))?.user?.id;
    if (!ownerId || !memberId) throw new Error("team auth missing");
    const page = pair.memberPage;
    await page.setViewportSize({ width:390, height:820 });
    await page.goto("/");
    await page.waitForFunction((uid) => {
      try {
        const s = JSON.parse(localStorage.getItem(`realty_team_alerts_v2:${uid}`) ?? "{}");
        return s.shareSeeded?.properties === true;
      } catch { return false; }
    }, memberId, { timeout:25000 });
    // 여러 경로를 전환하는 동안 표시가 지속되도록 대기 알림을 확보한다.
    await Promise.all(Array.from({ length:8 }, (_, i) => insertSharedProperty({
      ownerUserId:ownerId!, workspaceId:pair.ws.workspaceId, shared:true, marker:`fixed-${i}-${Date.now()}`,
    })));
    const overlay = page.locator("[data-alert-overlay]");
    const assertTop = async () => {
      await expect(overlay).toBeVisible({timeout:25000});
      await expect(overlay).toHaveCSS("position","fixed");
      expect(Math.abs((await overlay.boundingBox())!.y-8)).toBeLessThanOrEqual(1);
    };
    await assertTop();
    const homeBottom = await page.locator("[data-alert-anchor]").first().evaluate((el)=>el.getBoundingClientRect().bottom);
    expect(homeBottom).toBeGreaterThan(8);
    for (const [label, path] of [["고객리스트","/customers"],["매물리스트","/properties"],["채팅","/chat"],["일정","/schedules"]]) {
      await page.locator("nav").getByRole("link",{name:label,exact:true}).click();
      await expect(page).toHaveURL(new RegExp(path+"$"));
      await assertTop();
      await page.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));
      await assertTop();
    }
  } finally {
    await pair.ownerCtx.close();
    await pair.memberCtx.close();
    await purgeE2eUser(memberId);
    await purgeE2eUser(ownerId);
  }
});

for (const history of ["shown", "read", "new"] as const) {
  test(
    history === "shown" ? "서버 표시 기록이 있는 매칭은 설정이 늦게 와도 표시하지 않는다"
      : history === "read" ? "다른 기기에서 확인한 매칭은 표시 기록이 없어도 다시 띄우지 않는다"
        : "새 매칭은 서버 설정을 읽은 뒤 한 번 선점한다",
    { tag: "@mock" },
    async ({ page, baseURL }) => {
      const appOrigin = new URL(baseURL!).origin;
      const user = {
        id: "6ee77278-a98a-41d7-94ad-d16651d0214d",
        username: "alert_fixture",
        shopName: "알림 검수 부동산",
        displayName: "알림 검수",
        phone: "",
        passwordHint: "",
      };
      const token = [
        Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url"),
        Buffer.from(JSON.stringify({ sub: user.id, role: "authenticated", exp: 4102444800 })).toString("base64url"),
        "fixture",
      ].join(".");
      // 새 방식은 UUID 쌍만 다룬다
      const pair = "0b8f3c1e-5a57-4a2b-9d0e-1f2a3b4c5d6e::7c9d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e2f";
      const key = "pair:" + pair;
      const gate = Promise.withResolvers<void>();
      let reads = 0;
      let claims = 0;
      let uiPrefs: { matchBanner?: { shown?: Record<string, number> }; alerts?: object } | null = history === "shown"
        ? { matchBanner: { shown: { [key]: Date.now() } } }
        : history === "read"
          ? { alerts: { matchSeeded: true, knownMatch: [pair], unseenMatchCustomer: [], unseenMatchProperty: [] } }
          : null;

      await page.routeWebSocket("**/realtime/v1/websocket**", (socket) => socket.close());
      await page.route("**/*", async (route) => {
        const request = route.request();
        const { origin, pathname, searchParams } = new URL(request.url());
        if (origin === appOrigin) {
          if (pathname === "/api/auth/account-status") {
            return route.fulfill({ json: { status: "active", authenticated: true } });
          }
          if (pathname === "/api/workspace/status") return route.fulfill({ json: { hasTeam: false } });
          // 새 방식은 확인 기록을 받은 뒤에만 매칭 배너를 띄운다
          if (pathname === "/api/alerts/acknowledgements") return route.fulfill({ json: { ok: true, acks: [], latest: 0, hasMore: false, reset: false } });
          if (pathname.startsWith("/api/")) return route.fulfill({ json: {} });
          return route.continue();
        }
        if (pathname === "/auth/v1/user") {
          return route.fulfill({
            json: { id: user.id, user_metadata: { username: user.username, shop_name: user.shopName, display_name: user.displayName } },
          });
        }
        if (pathname === "/rest/v1/profiles") {
          if (request.method() === "PATCH") {
            const body = request.postDataJSON();
            if (body?.ui_prefs?.matchBanner?.shown?.[key] && !uiPrefs?.matchBanner?.shown?.[key]) claims += 1;
            if (body?.ui_prefs) uiPrefs = body.ui_prefs;
            return route.fulfill({ json: [{ id: user.id }] });
          }
          const row = searchParams.get("select") === "ui_prefs"
            ? { ui_prefs: uiPrefs }
            : { id: user.id, username: user.username, shop_name: user.shopName, display_name: user.displayName, phone: "", plan_tier: "free", demo_seed_version: 99 };
          if (searchParams.get("select") === "ui_prefs" && ++reads === 1) await gate.promise;
          return route.fulfill({ json: request.headers().accept?.includes("vnd.pgrst.object") ? row : [row] });
        }
        if (pathname.startsWith("/rest/v1/")) return route.fulfill({ json: [] });
        return route.abort();
      });
      await page.addInitScript(({ user, token, pair }) => {
        localStorage.setItem("realty_app_auth_v1", JSON.stringify({ access_token: token, refresh_token: "fixture", user, savedAt: Date.now() }));
        document.cookie = "realty_app_user_v1=" + encodeURIComponent(JSON.stringify(user)) + "; path=/";
        localStorage.setItem("realty_team_alerts_v2:" + user.id, JSON.stringify({
          matchSeeded: true,
          knownMatch: [pair],
          unseenMatchCustomer: [pair],
          alertSince: { ["match:pair:" + pair]: Date.now() },
        }));
      }, { user, token, pair });

      try {
        await page.goto("/about");
        await expect.poll(() => reads).toBeGreaterThan(0);
        const card = page.locator("[data-alert-stack]").getByText("새 매칭 · 고객");
        await page.waitForTimeout(700);
        expect(reads).toBe(1);
        expect(claims).toBe(0);
        await expect(card).toHaveCount(0);
        gate.resolve();

        if (D1) {
          // 새 방식: 설정을 받은 뒤 다른 기기에서 읽은 매칭만 거른다. 다른 기기의 표시 기록은 이 기기 표시를 막지 않는다(기기마다 1회).
          if (history === "read") {
            await page.waitForTimeout(900);
            await expect(card).toHaveCount(0);
          } else {
            await expect(card).toBeVisible();
            await expect(card).toHaveCount(1);
          }
        } else if (history !== "new") {
          await page.waitForTimeout(900);
          await expect(card).toHaveCount(0);
          expect(claims).toBe(0);
        } else {
          await expect(card).toBeVisible();
          expect(claims).toBe(1);
          await expect(card).toHaveCount(1);
        }
      } finally {
        gate.resolve();
      }
    }
  );
}
