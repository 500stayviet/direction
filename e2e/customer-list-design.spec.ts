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
    // 전화 버튼 바로 아래·같은 오른쪽 열(우측 정렬)
    expect(
      metaBox && phoneBox && metaBox.y - (phoneBox.y + phoneBox.height) < 12
    ).toBeTruthy();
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

for (const width of [320, 430]) {
  test(`고객 목록 ${width}px: 전화 44px·메타 바로 아래·가로 overflow 없음`, async ({ page }) => {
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
      });
      await prepareAppPage(page);
      await page.goto("/customers");
      const card = page.locator(`#list-customer-${id}`);
      await expect(card).toBeVisible({ timeout: 30_000 });

      const phone = await card.getByRole("link", { name: /^전화 걸기/ }).boundingBox();
      const meta = await card.getByTestId("customer-card-meta").boundingBox();
      expect(phone && phone.width >= 44 && phone.height >= 44).toBeTruthy();
      expect(phone && meta && meta.y - (phone.y + phone.height) < 12).toBeTruthy();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow).toBeLessThanOrEqual(0);
    } finally {
      await purgeE2eUser(userId);
    }
  });
}
