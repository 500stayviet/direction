import { expect, test } from "@playwright/test";
import {
  getAppAuth,
  insertSharedProperty,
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
  test(`매물 목록 ${width}px: 거래유형 블록·금액 오른쪽 정렬·전화 없음·가로 넘침 없음`, async ({ page }) => {
    const user = uniqueUser("pldesign");
    let userId: string | undefined;
    try {
      await page.setViewportSize({ width, height: 800 });
      await signupViaUi(page, user);
      await loginViaUi(page, user);
      const auth = await getAppAuth(page);
      if (!auth?.user?.id) throw new Error("no user id");
      userId = auth.user.id;
      const { id } = await insertSharedProperty({
        ownerUserId: auth.user.id,
        workspaceId: null,
        marker: `매물디자인${user.username}`,
        shared: false,
      });
      await prepareAppPage(page);
      await page.goto("/properties?shareTab=private");
      const card = page.locator(`#list-property-${id}`);
      await expect(card).toBeVisible({ timeout: 30_000 });

      // 왼쪽 68px 거래유형 블록에 거래종류·방 종류가 글자로 있다
      const block = card.getByTestId("property-card-conditions");
      await expect(block).toContainText("월세");
      await expect(card.getByTestId("property-card-room-type")).toHaveText("원룸");
      const blockBox = await block.boundingBox();
      expect(blockBox && Math.round(blockBox.width) === 68).toBeTruthy();

      // 금액은 오른쪽 정렬, 숫자에 '원'이 붙지 않는다
      const budget = card.getByTestId("property-card-budget");
      await expect(budget).toContainText("보증금");
      await expect(budget).not.toContainText("원");
      expect(await budget.evaluate((el) => getComputedStyle(el).textAlign)).toBe("right");

      // 주소는 천호동, 매물 카드에는 전화 링크가 없다
      await expect(card.getByTestId("property-card-address")).toContainText("천호동");
      await expect(card.getByRole("link", { name: /^전화 걸기/ })).toHaveCount(0);

      // 입주 줄에 연도가 없다(있다면)
      const moveIn = card.getByTestId("property-card-move-in");
      if ((await moveIn.count()) > 0) await expect(moveIn).not.toContainText("년");

      // 총수는 확정되면 '매칭 N'(새 매칭이 있으면 '새 매칭 N건' 하나만)으로 보인다
      await expect(
        card.getByTestId("property-card-match-count").or(card.getByTestId("property-card-new"))
      ).toHaveText(/^(새 )?매칭 \d+건?$/, { timeout: 30_000 });

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow).toBeLessThanOrEqual(0);
    } finally {
      await purgeE2eUser(userId);
    }
  });
}
