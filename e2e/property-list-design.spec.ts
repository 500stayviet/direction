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

      // 주소 지번과 호실은 별도 줄에 표시하고 네비 목적지는 기존 주소를 쓴다.
      const address = card.getByTestId("property-card-address");
      await expect(address).toHaveText(`강동구 천호동 ${jibun}`);
      await expect(address).not.toContainText("101호");
      await expect(card.getByTestId("property-card-place")).toHaveText("101호");
      const icon = card.getByTestId("property-card-navi");
      await expect(icon).toBeVisible();
      await expect(address.getByTestId("property-address-navi-icon")).toHaveCount(0);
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
      const iconBox = await icon.boundingBox();
      expect(addressBox && phoneBox && budgetBox && iconBox && Math.abs(iconBox.y - phoneBox.y) <= 1 && iconBox.x < phoneBox.x && phoneBox.y + phoneBox.height <= budgetBox.y).toBeTruthy();
      expect(phoneBox && phoneBox.height >= 44 && iconBox && iconBox.height >= 44).toBeTruthy();
      const actionsTop = await card.getByTestId("property-card-address-layout").getAttribute("data-actions-top");
      expect(addressBox && iconBox && (actionsTop === "true"
        ? addressBox.x + addressBox.width <= iconBox.x + 1 && Math.abs(addressBox.y - iconBox.y) <= 3
        : addressBox.x + addressBox.width >= iconBox.x + iconBox.width && addressBox.y + addressBox.height <= iconBox.y + 1)).toBeTruthy();
      const article = await card.locator("article").boundingBox();
      expect(article).not.toBeNull();
      expect(article!.height).toBeLessThanOrEqual(width === 430 ? 155 : 180);
      await expect(card.getByTestId("list-condition-badges")).not.toContainText("옵션");
      // 조건은 본문 전체 폭을 채우지 않고 글자와 기존 패딩에 맞춘다.
      const snug = await card.getByTestId("list-condition-badges").locator("span").evaluateAll((els) =>
        els.length > 0 && els.every((el) => {
          const css = getComputedStyle(el);
          const text = document.createRange();
          text.selectNodeContents(el);
          const expected = text.getBoundingClientRect().width + parseFloat(css.paddingLeft) + parseFloat(css.paddingRight);
          return css.flexGrow === "0" && Math.abs(el.getBoundingClientRect().width - expected) <= 2;
        })
      );
      expect(snug).toBeTruthy();
      const priceFits = await card.locator("article").evaluate((el) => {
        const value = el.querySelector("[data-testid=property-card-budget]");
        if (!value) return false;
        const boundary = el.getBoundingClientRect();
        const price = document.createRange();
        price.selectNodeContents(value);
        const chips = [...el.querySelectorAll("[data-testid=list-condition-badges] span")].map((chip) => chip.getBoundingClientRect());
        return [...price.getClientRects()].every((r) => r.left >= boundary.left - 1 && r.right <= boundary.right + 1 &&
          !chips.some((b) => r.left < b.right - 1 && r.right > b.left + 1 && r.top < b.bottom - 1 && r.bottom > b.top + 1));
      });
      expect(priceFits).toBeTruthy();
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
