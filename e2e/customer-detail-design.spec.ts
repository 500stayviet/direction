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
  test(`고객 상세 ${width}px: 번호 tel 링크·금액 우측 정렬·가로 overflow 없음`, async ({ page }) => {
    const user = uniqueUser("cddesign");
    let userId: string | undefined;
    try {
      await page.setViewportSize({ width, height: 800 });
      await signupViaUi(page, user);
      await loginViaUi(page, user);
      const auth = await getAppAuth(page);
      if (!auth?.user?.id) throw new Error("no user id");
      userId = auth.user.id;
      const { id } = await insertCustomer({
        ownerUserId: auth.user.id,
        name: `상세${user.username}`,
        roomType: "원룸",
      });
      await prepareAppPage(page);
      await page.goto(`/customers/${id}`);

      await expect(page.getByTestId("customer-detail-name")).toBeVisible({ timeout: 30_000 });
      const tel = page.getByRole("link", { name: /010/ }).first();
      await expect(tel).toHaveAttribute("href", /^tel:\d+$/);
      const telBox = await tel.boundingBox();
      expect(telBox && telBox.height >= 44).toBeTruthy();

      const amount = page.getByTestId("customer-brief-amount");
      await expect(amount).toBeVisible();
      const row = await amount.boundingBox();
      const value = await amount.locator("p").nth(1).boundingBox();
      // 금액 값은 행의 오른쪽 끝에 맞춰져 있다
      expect(row && value && row.x + row.width - (value.x + value.width) < 16).toBeTruthy();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow).toBeLessThanOrEqual(0);
    } finally {
      await purgeE2eUser(userId);
    }
  });
}
