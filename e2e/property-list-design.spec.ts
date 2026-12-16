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
import { expectCardInfoLayout } from "./cardSpacingAsserts";

test.beforeEach(({ page: _page }, testInfo) => {
  requireE2eBackendEnv(testInfo);
});

for (const width of [320, 360, 390, 430]) {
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
        landlordPhone: width > 320 ? "01098765432" : "",
      });
      await prepareAppPage(page);
      await page.goto("/properties?shareTab=private");
      const header = page.locator("header[data-list-header]");
      await expect(header.getByRole("heading", { name: "매물리스트" })).toBeVisible();
      await expect(header.getByRole("link", { name: "+ 매물 등록" })).toHaveAttribute("href", "/properties/new");
      await expect(header.getByRole("link", { name: "뒤로", exact: true })).toHaveCount(0);
      const headerBox = await header.boundingBox();
      const registerBox = await header.getByRole("link", { name: "+ 매물 등록" }).boundingBox();
      const searchBox = await page.getByRole("textbox", { name: "매물 검색" }).boundingBox();
      expect(headerBox && registerBox && searchBox).toBeTruthy();
      expect(Math.abs(registerBox!.y - headerBox!.y - 12)).toBeLessThanOrEqual(1);
      expect(Math.abs(searchBox!.y - headerBox!.y - headerBox!.height - 4)).toBeLessThanOrEqual(1);
      expect(registerBox!.height).toBeGreaterThanOrEqual(44);

      await expect(page.locator('a[href="/properties/new"]')).toHaveCount(1);
      const share = page.getByRole("group", { name: "매물 공유 필터" });
      await expect(share.getByRole("button", { name: /^비공유/ })).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByTestId("deal-filter-button")).toBeVisible();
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
      expect(addressBox && iconBox && addressBox.x + addressBox.width <= iconBox.x &&
        Math.abs(addressBox.y - iconBox.y) <= 1).toBeTruthy();
      // 주소·호실·평형 묶음이 두 버튼(44px)보다 길면 입주일은 그 바로 아래 1px, 버튼 아래에 붙는다(V2).
      const placement = await expectCardInfoLayout(card);
      const textBox = await card.getByTestId("list-card-text").boundingBox();
      if (textBox && iconBox && textBox.y + textBox.height + 1 >= iconBox.y + iconBox.height) expect(placement).toBe("after-text");
      else expect(placement).not.toBeNull();
      const dateRow = await card.getByTestId("card-move-in-row").boundingBox();
      const facts = await card.getByTestId("property-card-facts").boundingBox();
      if (placement !== "beside") expect(dateRow && iconBox && dateRow.y >= iconBox.y + iconBox.height - 0.6).toBeTruthy();
      if (placement !== "below") expect(facts && dateRow && Math.abs(dateRow.y - facts.y - facts.height - 1) < 0.1).toBeTruthy();
      expect(await address.evaluate((n) => getComputedStyle(n).fontSize)).toBe("17px");
      const article = await card.locator("article").boundingBox();
      expect(article).not.toBeNull();
      expect(article!.height).toBeLessThanOrEqual(width === 430 ? 155 : 180);
      await expect(card.getByTestId("list-condition-badges")).not.toContainText("옵션");
      // 금융과 시설 조건은 같은 줄, 가격은 그 아래에 둔다.
      const chips = card.getByTestId("list-condition-badges").locator("span:not(.sr-only)");
      const rects = await chips.evaluateAll((els) => els.map(el => el.getBoundingClientRect().toJSON()));
      expect(rects.length).toBeGreaterThanOrEqual(4);
      expect(new Set(rects.map(r => r.y)).size).toBe(1);
      expect((await budget.boundingBox())!.y).toBeGreaterThanOrEqual(rects[0].bottom - 1);
      // 조건은 본문 전체 폭을 채우지 않고 글자와 기존 패딩에 맞춘다.
      const snug = await card.getByTestId("list-condition-badges").locator("span:not(.sr-only)").evaluateAll((els) =>
        els.length > 0 && els.every((el) => {
          const css = getComputedStyle(el);
          const text = document.createRange();
          // 뒤의 sr-only 상태 문구는 실제 배지 폭을 차지하지 않는다.
          text.selectNodeContents(el.firstChild!);
          const expected = text.getBoundingClientRect().width + parseFloat(css.paddingLeft) + parseFloat(css.paddingRight);
          return css.fontSize === "12px" && el.getBoundingClientRect().height === 18 && css.flexGrow === "0" && Math.abs(el.getBoundingClientRect().width - expected) <= 2;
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
      // 마지막 연결 시도 앱을 기기·계정별 저장값으로 넣어도 자동 실행되지 않는다.
      await page.evaluate((uid) => localStorage.setItem(`realty_u_${uid}_navi_last_app_v1`, "kakaomap"), userId);
      await icon.click();
      const picker = page.getByTestId("navi-app-picker");
      await expect(picker.getByRole("heading", { name:"네비 앱 선택" })).toBeVisible();
      await expect(picker.getByText("미설치 앱은 다운로드 후 이용해 주세요.")).toBeVisible();
      await expect(picker.getByRole("button", {name:"카카오맵"})).toHaveAttribute("aria-pressed", "true");
      await expect(picker.getByText("항상 이 앱으로 열기")).toHaveCount(0);
      for (const app of ["tmap","navermap","kakaomap"]) await expect(picker.getByTestId(`navi-icon-${app}`)).toBeVisible();
      await picker.getByRole("button", {name:"네이버 지도"}).click();
      await expect(picker.getByRole("button", {name:"네이버 지도"})).toHaveAttribute("aria-pressed", "true");
      // 선택만 하고 취소하면 마지막 시도 앱은 바뀌지 않는다.
      await picker.getByRole("button", {name:"취소",exact:true}).click();
      await icon.click();
      await expect(picker.getByRole("button", {name:"카카오맵"})).toHaveAttribute("aria-pressed", "true");
      await picker.getByRole("button", {name:"취소",exact:true}).click();
      await expect(picker).toHaveCount(0);
      await expect(card).toBeVisible();

      // 입주 줄에 연도가 없다(있다면)
      const moveIn = card.getByTestId("property-card-move-in");
      if ((await moveIn.count()) > 0) await expect(moveIn).not.toContainText("년");

      // 새 매칭과 확정 총수는 동시에 보이지 않는다
      await expect(
        card.getByTestId("property-card-match-count").or(card.getByTestId("property-card-new"))
      ).toHaveText(/^(새 )?매칭 \d+건?$/, { timeout: 30_000 });

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow).toBeLessThanOrEqual(0);

      await expect(card.locator("p[data-testid='property-card-address']")).toBeVisible();
      await address.click();
      await expect(page).toHaveURL(new RegExp(`/properties/${id}(?:[?#]|$)`));
      await expect(picker).toHaveCount(0);
    } finally {
      await purgeE2eUser(userId);
    }
  });
}

test("매물 목록: 기본 전체·거래/공유 조합·검색·계약완료·구 링크·가려진 알림 대상", async ({ page }) => {
  const user = uniqueUser("plfilter");
  let userId: string | undefined;
  try {
    await prepareAppPage(page);
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    userId = (await getAppAuth(page))?.user?.id;
    if (!userId) throw new Error("no user id");
    const common = { ownerUserId: userId, workspaceId: null, shared: false };
    const month = await insertSharedProperty({ ...common, marker: "월세", dealType: "월세" });
    const jeonse = await insertSharedProperty({ ...common, marker: "전세", dealType: "전세" });
    const done = await insertSharedProperty({ ...common, marker: "완료", dealType: "매매", contractCompleted: true });
    const monthCard = page.locator(`#list-property-${month.id}`);
    const jeonseCard = page.locator(`#list-property-${jeonse.id}`);
    const doneCard = page.locator(`#list-property-${done.id}`);
    const group = page.getByRole("group", { name: "매물 공유 필터" });
    await page.goto("/properties");
    await expect(group.getByRole("button", { name: /^전체/ })).toHaveAttribute("aria-pressed", "true");
    await expect(monthCard).toBeVisible();
    await expect(jeonseCard).toBeVisible();
    await expect(doneCard).toBeVisible();
    await expect(page.getByText(/^계약완료 \(/)).toBeVisible();
    await group.getByRole("button", { name: /^비공유/ }).click();
    await expect(page).toHaveURL(/shareTab=private/);
    await page.getByTestId("deal-filter-button").click();
    await page.getByTestId("deal-filter-monthly").click();
    await expect(page).toHaveURL(/dealType=monthly/);
    await expect(monthCard).toBeVisible();
    await expect(jeonseCard).toHaveCount(0);
    await expect(doneCard).toHaveCount(0);
    await page.getByRole("textbox", { name: "매물 검색" }).fill("존재하지않는주소");
    await expect(page.getByText("검색 결과가 없습니다.")).toBeVisible();
    await page.getByRole("textbox", { name: "매물 검색" }).clear();
    await group.getByRole("button", { name: /^협업공유/ }).click();
    await expect(page).toHaveURL(/shareDetail=network/);
    await expect(monthCard).toHaveCount(0);
    await expect(page.getByTestId("deal-filter-reset")).toBeVisible();
    // 기존 공유 링크 및 알림 URL이 서로 다른 공유·거래 조건을 한 번에 해제한다.
    await page.goto(`/properties?shareTab=shared&shareDetail=network&dealType=monthly&scrollShare=${jeonse.id}`);
    await expect(jeonseCard).toBeVisible();
    await expect(group.getByRole("button", { name: /^전체/ })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("deal-filter-button")).toHaveAttribute("aria-label", "거래종류 필터: 전체 거래");
    await expect(page).not.toHaveURL(/dealType=|shareDetail=/);
    await page.goto("/properties?shareFilter=completed");
    await expect(group.getByRole("button", { name: /^비공유/ })).toHaveAttribute("aria-pressed", "true");
    await expect(doneCard).toBeVisible();
    await page.goto("/properties?shareTab=shared&shareDetail=both");
    await expect(group.getByRole("button", { name: /^전체/ })).toHaveAttribute("aria-pressed", "true");
  } finally {
    await purgeE2eUser(userId);
  }
});
