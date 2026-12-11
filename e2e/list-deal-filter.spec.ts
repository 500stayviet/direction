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

for (const width of [320, 430]) {
  test(`고객 목록 ${width}px: 거래종류 필터 선택·초기화·공유 필터와 URL 유지`, async ({ page }) => {
    const user = uniqueUser("dealfilter");
    let userId: string | undefined;
    try {
      await page.setViewportSize({ width, height: 800 });
      await signupViaUi(page, user);
      await loginViaUi(page, user);
      const auth = await getAppAuth(page);
      if (!auth?.user?.id) throw new Error("no user id");
      userId = auth.user.id;
      const tag = user.username;
      await insertCustomer({ ownerUserId: auth.user.id, name: `매매${tag}`, dealType: "매매" });
      await insertCustomer({ ownerUserId: auth.user.id, name: `전세${tag}`, dealType: "전세" });
      await insertCustomer({ ownerUserId: auth.user.id, name: `월세${tag}`, dealType: "월세" });

      await prepareAppPage(page);
      await page.goto("/customers");
      const all = page.getByTestId("deal-filter-all");
      await expect(all).toHaveAttribute("aria-pressed", "true", { timeout: 30_000 });
      for (const n of ["매매", "전세", "월세"]) {
        await expect(page.getByText(`${n}${tag}`)).toBeVisible();
      }

      await page.getByTestId("deal-filter-jeonse").click();
      await expect(page).toHaveURL(/dealType=jeonse/);
      await expect(page.getByText(`전세${tag}`)).toBeVisible();
      await expect(page.getByText(`매매${tag}`)).toHaveCount(0);
      await expect(page.getByText(`월세${tag}`)).toHaveCount(0);

      // 공유 필터를 바꿔도 거래종류 쿼리는 유지된다
      await page.getByRole("button", { name: /^비공유/ }).click();
      await expect(page).toHaveURL(/dealType=jeonse/);

      // 새로고침 복원
      await page.reload();
      await expect(page.getByTestId("deal-filter-jeonse")).toHaveAttribute("aria-pressed", "true", {
        timeout: 30_000,
      });

      // 초기화
      await page.getByTestId("deal-filter-all").click();
      await expect(page).not.toHaveURL(/dealType=/);
      await expect(page.getByText(`매매${tag}`)).toBeVisible();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow).toBeLessThanOrEqual(0);
    } finally {
      if (userId) await purgeE2eUser(userId);
    }
  });
}
