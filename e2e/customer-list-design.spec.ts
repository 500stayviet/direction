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
import { expectCardInfoLayout } from "./cardSpacingAsserts";

test.beforeEach(({ page: _page }, testInfo) => {
  requireE2eBackendEnv(testInfo);
});

test("고객 목록: 단일 필터 기본 전체, 방 유형·전화 링크·매칭 수 표시", async ({ page }) => {
  const user = uniqueUser("cldesign");
  let userId: string | undefined;
  try {
    await signupViaUi(page, user);
    await loginViaUi(page, user);

    const auth = await getAppAuth(page);
    if (!auth?.user?.id) throw new Error("no user id");
    userId = auth.user.id;

    const { id } = await insertCustomer({
      ownerUserId: auth.user.id,
      name: `디자인${user.username}`,
      roomType: "원룸",
      preferredGus: ["강동구"],
      preferredDongs: ["강동구|성내동"],
    });

    await prepareAppPage(page);
    await page.goto("/customers");

    // 고객 등록 버튼은 헤더 오른쪽 위에 있다
    await expect(page.getByRole("link", { name: "+ 고객 등록" })).toHaveAttribute(
      "href",
      "/customers/new"
    );

    // 기본은 전체, 기존 공유중/비공유 두 탭·드롭다운은 없다
    const group = page.getByRole("group", { name: "고객 공유 필터" });
    await expect(group.getByRole("button", { name: /^전체/ })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await expect(group.getByRole("button", { name: /^협업공유/ })).toBeVisible();
    await expect(group.getByRole("button", { name: /^팀공유/ })).toBeVisible();
    await expect(group.getByRole("button", { name: /^비공유/ })).toBeVisible();

    const card = page.locator(`#list-customer-${id}`);
    await expect(card).toBeVisible({ timeout: 30_000 });
    // 거래종류 옆 작은 방 유형
    await expect(card.getByTestId("customer-card-room-type")).toHaveText("원룸");
    // 전화는 아이콘 링크(tel:)
    await expect(card.getByRole("link", { name: /^전화 걸기/ })).toHaveAttribute(
      "href",
      /^tel:\d+$/
    );

    await expect(card.getByTestId("customer-card-meta")).toContainText("나");
    // 등록일·등록자는 입주희망/선호지역 아래 별도 줄 — 전화 버튼 열과 겹치지 않는다
    const metaBox = await card.getByTestId("customer-card-meta").boundingBox();
    const phoneBox = await card.getByRole("link", { name: /^전화 걸기/ }).boundingBox();
    expect(metaBox && phoneBox && metaBox.y >= phoneBox.y + phoneBox.height - 1).toBeTruthy();
    // 금액 직후 등록일: 불필요한 빈 행을 두지 않는다.
    const budgetBox = await card.getByTestId("customer-card-budget").boundingBox();
    expect(metaBox && budgetBox && metaBox.y - (budgetBox.y + budgetBox.height) <= 2).toBeTruthy();
    expect(
      metaBox && phoneBox && Math.abs(metaBox.x + metaBox.width - (phoneBox.x + phoneBox.width)) < 16
    ).toBeTruthy();
    await expect(card.getByText(`디자인${user.username}`, { exact: true })).toHaveCount(0);
    await expect(card.getByTestId("customer-card-match-count")).toHaveText("매칭 0", { timeout: 30_000 });
    await expect(card.getByTestId("customer-card-new")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "+ 고객 등록", exact: true })).toHaveCount(1);

    // 비공유 필터로 바꾸면 URL 이 갱신되고 같은 카드가 남는다
    await group.getByRole("button", { name: /^비공유/ }).click();
    await expect(page).toHaveURL(/shareTab=private/);
    await expect(card).toBeVisible();
    await group.getByRole("button", { name: /^협업공유/ }).click();
    await expect(page).toHaveURL(/shareDetail=network/);
    await expect(card).toHaveCount(0);
  } finally {
    await purgeE2eUser(userId);
  }
});

for (const width of [320, 360, 390, 430]) {
  test(`고객 목록 ${width}px: 긴 입주기간 비잘림·조건 뱃지와 전화·하단 금액`, async ({ page }) => {
    const user = uniqueUser("clwidth");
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
        name: `폭${user.username}`,
        roomType: "원룸",
        moveInFrom: "2026-12-29",
        moveInTo: "2026-12-31",
      });
      await prepareAppPage(page);
      await page.goto("/customers");
      const header = page.locator("header[data-list-header]");
      await expect(header.getByRole("heading", { name: "고객리스트" })).toBeVisible();
      await expect(header.getByRole("link", { name: "+ 고객 등록" })).toHaveAttribute("href", "/customers/new");
      await expect(header.getByRole("link", { name: "뒤로", exact: true })).toHaveCount(0);
      const headerBox = await header.boundingBox();
      const registerBox = await header.getByRole("link", { name: "+ 고객 등록" }).boundingBox();
      const searchBox = await page.getByRole("textbox", { name: "고객 검색" }).boundingBox();
      expect(headerBox && registerBox && searchBox).toBeTruthy();
      expect(Math.abs(registerBox!.y - headerBox!.y - 12)).toBeLessThanOrEqual(1);
      expect(Math.abs(searchBox!.y - headerBox!.y - headerBox!.height - 4)).toBeLessThanOrEqual(1);
      expect(registerBox!.height).toBeGreaterThanOrEqual(44);


      const card = page.locator(`#list-customer-${id}`);
      await expect(card).toBeVisible({ timeout: 30_000 });

      const moveIn = card.getByTestId("customer-card-move-in");
      await expect(moveIn).toHaveText("입주 12월 29일 ~ 12월 31일");
      const moveInBox = await moveIn.boundingBox();
      // 전화는 선호지역 옆 상단에 둔다
      const preferredBox = await card.getByTestId("customer-card-preferred").boundingBox();
      const phone = await card.getByRole("link", { name: /^전화 걸기/ }).boundingBox();
      const meta = await card.getByTestId("customer-card-meta").boundingBox();
      const article = await card.locator("article").boundingBox();
      expect(phone && phone.width >= 44 && phone.height >= 44).toBeTruthy();
      expect(article).not.toBeNull();
      expect(article!.height).toBeLessThanOrEqual(width === 430 ? 140 : 170);
      // 희망지역은 상단, 입주·조건 행은 전화와 겹치지 않고 금액은 하단.
      const budget = await card.getByTestId("customer-card-budget").boundingBox();
      const badges = await card.getByTestId("list-condition-badges").boundingBox();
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
      expect(preferredBox && moveInBox && preferredBox.y < moveInBox.y).toBeTruthy();
      expect(preferredBox && phone && preferredBox.x + preferredBox.width <= phone.x &&
        Math.abs(preferredBox.y - phone.y) <= 1).toBeTruthy();
      // 입주일은 한 번만 렌더링되고 버튼과 겹치지 않는다. 버튼 옆에 통째로 들어가면 직전 정보 1px 아래,
      // 아니면 버튼 아래 전체 폭(V2). 글자 크기·버튼 크기와 기준점은 그대로다.
      const placement = await expectCardInfoLayout(card);
      expect(placement).not.toBeNull();
      // 넓은 화면: 날짜와 D-day가 전화 버튼 왼쪽 남는 폭에 붙는다
      if (width === 430) expect(placement).toBe("beside");
      // 좁은 화면: 긴 기간과 D-day가 버튼 옆에 다 들어가지 않으면 버튼 아래 전체 폭으로 내려간다
      if (width === 320 && (await card.getByTestId("card-move-in-countdown").count()) > 0) expect(placement).toBe("below");
      for (const [id, size] of [["customer-card-preferred", "17px"], ["customer-card-facts", "12.5px"]] as const) {
        const el = card.getByTestId(id);
        if ((await el.count()) > 0) expect(await el.evaluate((n) => getComputedStyle(n).fontSize)).toBe(size);
      }
      expect(badges && budget && badges.y + badges.height <= budget.y + 1).toBeTruthy();
      expect(phone && budget && phone.y + phone.height <= budget.y + 1).toBeTruthy();
      expect(budget && meta && meta.y >= budget.y + budget.height - 1).toBeTruthy();
      // 메타는 하단 전체 폭 행(카드 콘텐츠 폭과 같다)
      // 메타는 본문(68px 거래유형 블록 오른쪽) 전체 폭 행이고 카드 밖으로 나가지 않는다
      expect(meta && article && meta.x >= article.x + 68 && meta.x + meta.width <= article.x + article.width).toBeTruthy();
      // 430px에서는 날짜가 한 줄(13px 글자 한 줄 높이)
      if (width === 430) expect(moveInBox && moveInBox.height < 24).toBeTruthy();
      // 날짜에 연도가 없다
      await expect(moveIn).not.toContainText("년");
      // 줄 수: 430px 한 줄, 320px는 한 줄 우선·불가하면 자연 줄바꿈(잘림 없이 전체 표시)
      const lines = await moveIn.evaluate((el) => {
        const r = document.createRange();
        r.selectNodeContents(el);
        return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size;
      });
      expect(lines).toBeGreaterThanOrEqual(1);
      if (width === 430) expect(lines).toBe(1);
      // 날짜가 잘리지 않는다
      const clipped = await moveIn.evaluate((el) => el.scrollWidth > el.clientWidth);
      expect(clipped).toBeFalsy();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow).toBeLessThanOrEqual(0);
    } finally {
      await purgeE2eUser(userId);
    }
  });
}
