import { expect, test, type Page } from "@playwright/test";

/** 로그인 없이 공개 경로에서 /api/app-version 응답을 모의해 복귀 감지·보류·갱신을 확인한다. */

async function mockVersion(page: Page, getId: () => string | null) {
  const hits = { count: 0 };
  await page.route("**/api/app-version", async (route) => {
    hits.count += 1;
    const id = getId();
    if (!id) {
      await route.fulfill({ status: 503, body: "{}", headers: { "cache-control": "no-store" } });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "cache-control": "no-store" },
      body: JSON.stringify({ buildId: id }),
    });
  });
  return hits;
}

async function hideThenShow(page: Page) {
  await page.evaluate(() => {
    const set = (v: string) => Object.defineProperty(document, "visibilityState", { configurable: true, get: () => v });
    set("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    set("visible");
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

test("실제 라우트: buildId만 담고 no-store", async ({ request }) => {
  const res = await request.get("/api/app-version");
  expect(res.status()).toBe(200);
  expect(res.headers()["cache-control"]).toContain("no-store");
  const body = await res.json();
  expect(Object.keys(body)).toEqual(["buildId"]);
  expect(typeof body.buildId).toBe("string");
});

test("같은 버전이면 안내가 없다", async ({ page }) => {
  const real = await (await page.request.get("/api/app-version")).json();
  await mockVersion(page, () => real.buildId);
  await page.goto("/about");
  await page.waitForTimeout(500);
  await expect(page.locator("[data-app-freshness-notice]")).toHaveCount(0);
});

test("다른 버전: 안내 표시 후 새로고침 버튼을 눌러야만 문서를 다시 연다", async ({ page }) => {
  await mockVersion(page, () => "next-build");
  await page.goto("/about");
  const notice = page.locator("[data-app-freshness-notice]");
  await expect(notice).toBeVisible({ timeout: 10_000 });
  await expect(notice.getByRole("button", { name: "새로고침" })).toBeVisible();

  await page.evaluate(() => {
    (window as unknown as { __marker: string }).__marker = "old-document";
  });
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as unknown as { __marker?: string }).__marker)).toBe("old-document");

  await Promise.all([page.waitForNavigation(), notice.getByRole("button", { name: "새로고침" }).click()]);
  expect(await page.evaluate(() => (window as unknown as { __marker?: string }).__marker)).toBeUndefined();
});

test("서버가 현재 버전으로 돌아오면 안내를 지우고, 조회 실패에서는 유지한다", async ({ page }) => {
  const real = await (await page.request.get("/api/app-version")).json();
  let id: string | null = "next-build";
  const hits = await mockVersion(page, () => id);
  await page.clock.install();
  await page.goto("/about");
  const notice = page.locator("[data-app-freshness-notice]");
  await expect(notice).toBeVisible({ timeout: 10_000 });
  const initialHits = hits.count;

  id = null;
  await page.clock.fastForward(31_000);
  await hideThenShow(page);
  await expect.poll(() => hits.count).toBe(initialHits + 1);
  await expect(notice).toBeVisible();

  id = real.buildId;
  await page.clock.fastForward(31_000);
  await hideThenShow(page);
  await expect.poll(() => hits.count).toBe(initialHits + 2);
  await expect(notice).toHaveCount(0, { timeout: 10_000 });
});

test("편집 입력이 사라지면 같은 페이지에서도 갱신 안내가 돌아온다", async ({ page }) => {
  await mockVersion(page, () => "next-build");
  await page.goto("/about");
  const notice = page.locator("[data-app-freshness-notice]");
  await expect(notice).toBeVisible();

  await page.evaluate(() => {
    const input = document.createElement("input");
    input.setAttribute("aria-label", "검수용 편집 입력");
    document.body.prepend(input);
  });
  const input = page.getByRole("textbox", { name: "검수용 편집 입력" });
  await input.fill("편집 중");
  await input.blur();
  await expect(notice).toHaveCount(0);
  await input.evaluate((node) => node.remove());
  await expect(notice).toBeVisible();
});

test("보호 경로(로그인 화면)에서는 안내를 보류한다", async ({ page }) => {
  await mockVersion(page, () => "next-build");
  await page.goto("/login");
  await hideThenShow(page);
  await page.waitForTimeout(800);
  await expect(page.locator("[data-app-freshness-notice]")).toHaveCount(0);
});

test("알림 쿼리가 남은 경로에서는 보류하고 입력하면 숨긴다", async ({ page }) => {
  await mockVersion(page, () => "next-build");
  await page.goto("/about?scrollMatch=1");
  await page.waitForTimeout(800);
  await expect(page.locator("[data-app-freshness-notice]")).toHaveCount(0);
});

test("오프라인·비정상 응답이면 화면을 유지하고 안내하지 않는다", async ({ page }) => {
  await mockVersion(page, () => null);
  await page.goto("/about");
  await page.waitForTimeout(800);
  await expect(page.locator("[data-app-freshness-notice]")).toHaveCount(0);
});
