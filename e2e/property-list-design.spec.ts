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
  test(`매물 목록 ${width}px: 거래유형 블록·주소 네비·전화 버튼·하단 금액·가로 넘침 없음`, async ({ page }) => {
    const user = uniqueUser("pldesign");
    let userId: string | undefined;
    try {
      await page.setViewportSize({ width, height: 800 });
      await signupViaUi(page, user);
      await loginViaUi(page, user);
      const auth = await getAppAuth(page);
      if (!auth?.user?.id) throw new Error("no user id");
      userId = auth.user.id;
      const { id, jibun } = await insertSharedProperty({
        ownerUserId: auth.user.id,
        workspaceId: null,
        marker: `매물디자인${user.username}`,
        shared: false,
        landlordPhone: width === 430 ? "01098765432" : "",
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
      await expect(budget).toHaveText("1,000만 / 50만");
      await expect(budget).not.toContainText("원");
      expect(await budget.evaluate((el) => getComputedStyle(el).textAlign)).toBe("right");

      // 주소는 지번까지, 호실은 목록에 노출하지 않는다.
      const address = card.getByTestId("property-card-address");
      await expect(address).toHaveText(`강동구 천호동 ${jibun}`);
      await expect(address).not.toContainText("101호");
      const icon = address.getByTestId("property-address-navi-icon");
      await expect(icon).toBeVisible();
      await expect(card.getByTestId("property-card-navi")).toHaveCount(0);
      const phone = card.getByTestId("property-card-phone");
      if (width === 320) {
        await expect(phone).toHaveAttribute("href", "tel:01012345678");
      } else {
        await phone.click();
        const choices = page.getByTestId("property-phone-choices");
        await expect(choices).toBeVisible();
        await expect(page.getByText("전화할 대상의 번호를 누르면 바로 연결됩니다.")).toBeVisible();
        await expect(choices.getByText("임차인", {exact:true})).toBeVisible();
        await expect(choices.getByText("임대인", {exact:true})).toBeVisible();
        await expect(choices.getByRole("link", {name:"010-1234-5678"})).toHaveAttribute("href","tel:01012345678");
        await expect(choices.getByRole("link", {name:"010-9876-5432"})).toHaveAttribute("href","tel:01098765432");
        await choices.getByRole("button", {name:"취소"}).click();
        await expect(choices).toHaveCount(0);
      }
      const addressBox = await address.boundingBox();
      const phoneBox = await phone.boundingBox();
      const budgetBox = await budget.boundingBox();
      expect(addressBox && phoneBox && budgetBox && addressBox.y < phoneBox.y && phoneBox.y + phoneBox.height <= budgetBox.y).toBeTruthy();
      const iconBox = await icon.boundingBox();
      const addressTextBox = await address.locator("span").boundingBox();
      expect(iconBox && addressTextBox && iconBox.x < addressTextBox.x).toBeTruthy();
      expect(iconBox && iconBox.width <= 16 && iconBox.height <= 16).toBeTruthy();
      expect(phoneBox && phoneBox.height >= 44).toBeTruthy();
      // 주소는 전화 버튼에 가로 폭을 빼앗기지 않으며 독립 네비 영역을 없앴다.
      expect(addressBox && phoneBox && addressBox.x + addressBox.width >= phoneBox.x + phoneBox.width - 1).toBeTruthy();
      const article = await card.locator("article").boundingBox();
      expect(article).not.toBeNull();
      expect(article!.height).toBeLessThanOrEqual(width === 430 ? 140 : 165);
      await expect(card.getByTestId("list-condition-badges")).not.toContainText("옵션");
      await icon.click();
      await expect(page.getByText("어떤 앱으로 연결할까요?")).toBeVisible();
      await page.getByRole("button", { name: "취소", exact: true }).click();
      await address.click();
      await expect(page.getByText("어떤 앱으로 연결할까요?")).toBeVisible();
      await page.getByRole("button", { name: "취소", exact: true }).click();
      await expect(page.getByText("어떤 앱으로 연결할까요?")).toHaveCount(0);
      await expect(card).toBeVisible();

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
