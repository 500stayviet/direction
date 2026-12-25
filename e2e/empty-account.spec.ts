import { expect, test } from "@playwright/test";
import {
  dismissHomeModalsIfShown,
  expectNoListBadge,
  getAppAuth,
  loginViaUi,
  logoutViaHome,
  prepareAppPage,
  purgeE2eUser,
  requireE2eBackendEnv,
  serviceSupabase,
  signupViaUi,
  uniqueUser,
} from "./helpers";

test.beforeEach(({ page: _page }, testInfo) => {
  requireE2eBackendEnv(testInfo);
});

async function countOwnRows(userId: string) {
  const admin = serviceSupabase();
  const out: Record<string, number> = {};
  for (const table of ["customers", "listed_properties", "schedules"] as const) {
    const { count, error } = await admin
      .from(table)
      .select("*", { count: "exact", head: true })
      .eq("user_id", userId);
    if (error) throw new Error(`${table}: ${error.message}`);
    out[table] = count ?? 0;
  }
  return out;
}

test("신규 가입·로그인·새로고침·재로그인 모두 체험 데이터 0건, 시드 요청 없음", async ({
  page,
}) => {
  const user = uniqueUser("empty");
  const seedRequests: string[] = [];
  page.on("request", (req) => {
    if (req.url().includes("/api/demo/seed")) seedRequests.push(req.url());
  });

  let userId: string | null = null;
  try {
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    userId = (await getAppAuth(page))?.user?.id ?? null;
    expect(userId).toBeTruthy();
    await dismissHomeModalsIfShown(page);

    // 로그인 직후: 빈 계정
    expect(await countOwnRows(userId!)).toEqual({
      customers: 0,
      listed_properties: 0,
      schedules: 0,
    });

    // 새로고침 후에도 새로 생기지 않는다
    await prepareAppPage(page);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForTimeout(3000);
    expect(await countOwnRows(userId!)).toEqual({
      customers: 0,
      listed_properties: 0,
      schedules: 0,
    });

    // 재로그인 후에도 마찬가지
    await logoutViaHome(page);
    await loginViaUi(page, user);
    await page.waitForTimeout(3000);
    expect(await countOwnRows(userId!)).toEqual({
      customers: 0,
      listed_properties: 0,
      schedules: 0,
    });

    expect(seedRequests).toEqual([]);
  } finally {
    await purgeE2eUser(userId);
  }
});

test("빈 계정의 고객·매물 목록은 빈 상태이고 알림 배지·체험 문구가 없다", async ({
  page,
}) => {
  const user = uniqueUser("emptyui");
  let userId: string | null = null;
  try {
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    userId = (await getAppAuth(page))?.user?.id ?? null;
    await dismissHomeModalsIfShown(page);

    const empties: Array<[string, RegExp]> = [
      ["/customers", /등록된 고객이 없습니다/],
      ["/properties", /등록된 매물이 없습니다/],
      ["/schedules", /일정 추가/],
    ];
    for (const viewport of [
      { width: 320, height: 700 },
      { width: 430, height: 900 },
    ]) {
      await page.setViewportSize(viewport);
      for (const [path, emptyText] of empties) {
        await page.goto(path);
        if (path === "/schedules") {
          // 일정은 빈 날짜마다 '일정 추가' 버튼 7개가 있고 일정 행은 없어야 한다.
          await expect(page.locator("[data-agenda-add]")).toHaveCount(7, { timeout: 20_000 });
          await expect(page.locator("[id^=list-navi-]")).toHaveCount(0);
        } else {
          await expect(page.getByText(emptyText)).toBeVisible({ timeout: 20_000 });
        }
        await expect(page.getByText(/홍길동|옆나라 공인중개사사무소/)).toHaveCount(0);
        await expect(page.getByText("체험 ·")).toHaveCount(0);
        if (path === "/customers") {
          // 팀공유는 필터 이름이기도 하므로 카드와 신규 알림만 검사한다.
          await expect(page.locator("[id^=list-customer-]")).toHaveCount(0);
          await expect(page.getByTestId("customer-card-new")).toHaveCount(0);
          await expect(page.getByTestId("customer-card-match-count")).toHaveCount(0);
          await expect(page.getByText("신규 팀공유", { exact: true })).toHaveCount(0);
        } else {
          // 팀공유는 필터 이름이기도 하므로 카드가 없는지로 확인한다.
          await expect(page.locator("[id^=list-property-]")).toHaveCount(0);
          for (const badge of ["매칭", "사이트내"]) {
            await expectNoListBadge(page, badge, 2_000);
          }
        }
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth + 1
        );
        expect(overflow).toBe(false);
      }
    }
  } finally {
    await purgeE2eUser(userId);
  }
});
