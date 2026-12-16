import { expect, test } from "@playwright/test";
import { getAppAuth, insertSharedProperty, requireE2eBackendEnv, purgeE2eUser } from "./helpers";
import { createTeamPair } from "./teamHelpers";

test.beforeEach(({ page: _page }, testInfo) => {
  requireE2eBackendEnv(testInfo);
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
    // 배너만 제거했으므로 신규 팀공유 읽음 및 공유 자체는 그대로.
    const swipedId = items.find(p => second?.includes(`:${p.id}@`))?.id;
    expect(swipedId).toBeTruthy();
    await expect(page.locator(`#list-property-${swipedId}`).getByText("신규 팀공유",{exact:true})).toBeVisible();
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
