import { expect, test, type Page } from "@playwright/test";

async function mockVersion(page: Page, version: () => string | null) {
  const calls = { count: 0 };
  await page.route("**/api/app-version", async (route) => {
    calls.count += 1;
    const buildId = version();
    await route.fulfill({
      status: buildId ? 200 : 503,
      json: buildId ? { buildId } : {},
    });
  });
  return calls;
}

async function resume(page: Page) {
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

function countDocuments(page: Page) {
  const result = { count: 0 };
  page.on("request", (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) result.count += 1;
  });
  return result;
}

test("버전 응답은 공개 식별값만 no-store로 돌려준다", async ({ request }) => {
  const response = await request.get("/api/app-version");
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toContain("no-store");
  expect(Object.keys(await response.json())).toEqual(["buildId"]);
});

test("복귀할 때 이전 버전은 안내 없이 한 번만 자동 갱신한다", async ({ page }) => {
  const { buildId } = await (await page.request.get("/api/app-version")).json();
  let available = buildId;
  const calls = await mockVersion(page, () => available);
  const documents = countDocuments(page);

  await page.goto("/about");
  await expect.poll(() => calls.count).toBeGreaterThan(0);
  expect(documents.count).toBe(1);
  const previous = calls.count;
  available = "new-build";
  await resume(page);
  await expect.poll(() => calls.count).toBeGreaterThan(previous);
  await expect.poll(() => documents.count).toBe(2);
  await page.waitForLoadState("domcontentloaded");
  await expect(page.getByText("새 버전이 있어요")).toHaveCount(0);

  await resume(page);
  await expect.poll(() => calls.count).toBeGreaterThan(previous + 1);
  expect(documents.count).toBe(2);
});

test("작성 중인 입력이 닫힌 뒤 자동 갱신한다", async ({ page }) => {
  const { buildId } = await (await page.request.get("/api/app-version")).json();
  let available = buildId;
  const calls = await mockVersion(page, () => available);
  const documents = countDocuments(page);
  await page.goto("/about");
  await expect.poll(() => calls.count).toBeGreaterThan(0);
  await page.evaluate(() => {
    const input = document.createElement("input");
    input.setAttribute("aria-label", "작성 중인 초안");
    document.body.prepend(input);
  });
  const draft = page.getByRole("textbox", { name: "작성 중인 초안" });
  await draft.fill("유지할 값");
  await draft.blur();
  const previous = calls.count;
  available = "new-build";
  await resume(page);
  await expect.poll(() => calls.count).toBeGreaterThan(previous);
  await expect(draft).toHaveValue("유지할 값");
  expect(documents.count).toBe(1);
  await draft.evaluate((node) => node.remove());
  await expect.poll(() => documents.count).toBe(2);
});

for (const [title, path, version] of [
  ["로그인 중에는 갱신을 보류한다", "/login", "new-build"],
  ["알림 이동 중에는 갱신을 보류한다", "/about?scrollMatch=1", "new-build"],
  ["버전 요청 실패 시 열어 둔 화면을 유지한다", "/about", null],
] as const) {
  test(title, async ({ page }) => {
    const calls = await mockVersion(page, () => version);
    const documents = countDocuments(page);
    await page.goto(path);
    await expect.poll(() => calls.count).toBeGreaterThan(0);
    await expect(page.getByText("새 버전이 있어요")).toHaveCount(0);
    expect(documents.count).toBe(1);
  });
}
