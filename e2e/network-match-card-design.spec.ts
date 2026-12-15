import { expect, test } from "@playwright/test";
import {
  getAppAuth,
  insertCustomer,
  loginViaUi,
  prepareAppPage,
  purgeE2eUser,
  requireE2eBackendEnv,
  signupViaUi,
  uniqueUser,
} from "./helpers";

test.beforeEach(({ page: _page }, testInfo) => {
  requireE2eBackendEnv(testInfo);
});

// 외부 매칭 응답은 모의한다(타 업체 데이터를 만들지 않음)
const MATCH = {
  publicId: "nm_e2e_design",
  roomType: "원룸",
  buildingKind: null,
  dealType: "월세",
  deposit: 1000,
  monthlyRent: 50,
  maintenanceFee: null,
  areaBand: null,
  roomCount: null,
  bathroomCount: null,
  moveInLabel: "공실",
  region: "서울 강동구 천호동",
  options: [],
  maintenanceIncludes: [],
  parking: null,
  elevator: null,
  petAllowed: null,
  agency: { name: "모의부동산", phone: null },
  registeredDate: null,
};

test("협업 매칭 변경 확인: 변경 없음은 카드를 유지하고 버전이 바뀌면 반영한다", async ({ page }) => {
  const user = uniqueUser("nmversion");
  let userId: string | undefined;
  try {
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    userId = (await getAppAuth(page))?.user?.id;
    if (!userId) throw new Error("no user id");
    const { id } = await insertCustomer({ ownerUserId: userId, name: "김민수" });

    const server = { version: "v1", matches: [MATCH] as (typeof MATCH)[] };
    const seen: (string | null)[] = [];
    await page.route("**/api/network-matches?**", async (route) => {
      const known = new URL(route.request().url()).searchParams.get("version");
      seen.push(known);
      await route.fulfill({
        json: known === server.version
          ? { ok: true, unchanged: true, version: server.version }
          : { ok: true, matches: server.matches, version: server.version },
      });
    });
    await prepareAppPage(page);
    await page.goto(`/customers/${id}`);

    const card = page.locator(`#ext-match-${MATCH.publicId}`).getByTestId("network-compact-card");
    await expect(card).toBeVisible({ timeout: 30_000 });

    // 연결 복구 신호는 주기를 기다리지 않고 한 번 확인한다
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect.poll(() => seen.includes("v1")).toBe(true);
    await expect(card).toBeVisible();

    server.version = "v2";
    server.matches = [];
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(card).toHaveCount(0);
  } finally {
    await purgeE2eUser(userId);
  }
});

for (const width of [320, 430]) {
  test(`협업 매칭 카드 ${width}px: 제외 배경은 가로로 밀 때만 카드 본문 높이 안에서 보인다`, async ({ page }) => {
    const user = uniqueUser("nmdesign");
    let userId: string | undefined;
    try {
      await page.setViewportSize({ width, height: 800 });
      await signupViaUi(page, user);
      await loginViaUi(page, user);
      userId = (await getAppAuth(page))?.user?.id;
      if (!userId) throw new Error("no user id");
      const { id } = await insertCustomer({ ownerUserId: userId, name: "김민수" });

      const refresh = { gate: undefined as Promise<void> | undefined };
      await page.route("**/api/network-matches?**", async (route) => {
        const gate = refresh.gate;
        if (gate) await gate;
        await route.fulfill({ json: { ok: true, matches: gate ? [] : [MATCH] } });
      });
      await prepareAppPage(page);
      await page.goto(`/customers/${id}`);

      const row = page.locator(`#ext-match-${MATCH.publicId}`);
      const card = row.getByTestId("network-compact-card");
      const left = row.getByTestId("swipe-action-left");
      const right = row.getByTestId("swipe-action-right");
      await expect(card).toBeVisible({ timeout: 30_000 });
      await card.evaluate((el) => el.scrollIntoView({ block: "center" }));
      await expect(left).toBeHidden();
      await expect(right).toBeHidden();

      const start = await card.getByText("공실").boundingBox();
      if (!start) throw new Error("no drag start");
      const x = start.x + start.width / 2;
      const y = start.y + start.height / 2;

      // 세로 끌기 중에는 배경이 드러나지 않는다
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y - 60, { steps: 6 });
      await expect(left).toBeHidden();
      await expect(right).toBeHidden();
      await page.mouse.up();

      for (const [dx, shown, hidden] of [
        [-80, left, right],
        [80, right, left],
      ] as const) {
        await card.evaluate((el) => el.scrollIntoView({ block: "center" }));
        const from = await card.getByText("공실").boundingBox();
        if (!from) throw new Error("no drag start");
        const fx = from.x + from.width / 2;
        const fy = from.y + from.height / 2;
        await page.mouse.move(fx, fy);
        await page.mouse.down();
        await page.mouse.move(fx + dx, fy, { steps: 8 });
        await expect(shown).toBeVisible();
        await expect(hidden).toBeHidden();
        const bg = await shown.boundingBox();
        const body = await card.boundingBox();
        expect(bg && body && Math.abs(bg.y - body.y) <= 1 && Math.abs(bg.height - body.height) <= 1).toBeTruthy();
        await page.mouse.up();

        await expect(page.getByText("이 매칭을 제외할까요?")).toBeVisible();
        await page.getByRole("button", { name: "취소", exact: true }).click();
        await expect(page.getByText("이 매칭을 제외할까요?")).toBeHidden();
        await expect(shown).toBeHidden();
        await expect(card).toBeVisible();
      }

      const gate = Promise.withResolvers<void>();
      refresh.gate = gate.promise;
      const refreshRequest = page.waitForRequest((request) => request.url().includes("/api/network-matches?"));
      try {
        await page.reload({ waitUntil: "domcontentloaded" });
        await refreshRequest;
        await expect(card).toBeVisible();
      } finally {
        gate.resolve();
      }
      await expect(card).toHaveCount(0);
    } finally {
      await purgeE2eUser(userId);
    }
  });
}
