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
  test(`고객 상세 ${width}px: 시안1 이름+전체폭 번호 버튼·금액 우측 정렬·가로 overflow 없음`, async ({ page }) => {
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
        moveInFrom: "2026-12-29",
        moveInTo: "2026-12-31",
      });
      await prepareAppPage(page);
      await page.goto(`/customers/${id}`);

      await expect(page.getByTestId("customer-detail-name")).toBeVisible({ timeout: 30_000 });
      const tel = page.getByRole("link", { name: /010/ }).first();
      await expect(tel).toHaveAttribute("href", /^tel:\d+$/);
      const telBox = await tel.boundingBox();
      expect(telBox && telBox.height >= 44).toBeTruthy();
      // 시안 1: 번호는 전체 폭 버튼이고 이름 옆 [고객] 뱃지·바로 전화 안내가 있다
      const nameBox = await page.getByTestId("customer-detail-name").boundingBox();
      expect(telBox && nameBox && telBox.y > nameBox.y + nameBox.height - 1).toBeTruthy();
      expect(telBox && telBox.width >= width - 80).toBeTruthy();
      await expect(page.getByText("번호를 누르면 바로 전화")).toBeVisible();
      await expect(page.getByText("고객", { exact: true }).first()).toBeVisible();
      await expect(page.getByTestId("customer-detail-match-count")).toContainText("매칭", { timeout: 30_000 });

      // 금액은 칩 아래 별도 박스: 보증금·월세 그룹은 박스 가운데 정렬, 각 그룹 라벨/값 하단 정렬
      const amount = page.getByTestId("customer-brief-amount");
      await expect(amount).toBeVisible();
      const groups = amount.getByTestId("customer-brief-amount-group");
      await expect(groups).toHaveCount(2);
      await expect(groups.nth(0)).toContainText("보증금");
      await expect(groups.nth(1)).toContainText("월세");
      const box = await amount.boundingBox();
      const g0 = await groups.nth(0).boundingBox();
      const g1 = await groups.nth(1).boundingBox();
      // 두 그룹 전체의 좌우 여백이 같다(가운데 정렬, 같은 줄일 때)
      if (box && g0 && g1 && g0.y === g1.y) {
        expect(Math.abs(g0.x - box.x - (box.x + box.width - (g1.x + g1.width))) <= 3).toBeTruthy();
      }
      expect(g0 && g1 && (g0.x + g0.width <= g1.x + 1 || g0.y + g0.height <= g1.y + 1)).toBeTruthy();
      for (const g of [groups.nth(0), groups.nth(1)]) {
        const label = await g.locator("span").nth(0).boundingBox();
        const value = await g.locator("span").nth(1).boundingBox();
        expect(label && value && Math.abs(label.y + label.height - (value.y + value.height)) <= 8).toBeTruthy();
      }

      // 입주희망 날짜는 한 줄로 전체 표시된다
      const moveIn = page.getByTestId("customer-brief-movein").locator("p").nth(1);
      await expect(moveIn).toHaveText("2026년 12월 29일 ~ 2026년 12월 31일");
      const lines = await moveIn.evaluate((el) => {
        const r = document.createRange();
        r.selectNodeContents(el);
        return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size;
      });
      expect(lines).toBe(1);
      expect(await moveIn.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow).toBeLessThanOrEqual(0);
    } finally {
      await purgeE2eUser(userId);
    }
  });
}
