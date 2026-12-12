import { expect, test } from "@playwright/test";
import {
  customerListCard,
  getAppAuth,
  insertOwnMatchingPair,
  loginViaUi,
  requireE2eBackendEnv,
  signupViaUi,
  uniqueUser,
} from "./helpers";

test.beforeEach(({ page: _page }, testInfo) => {
  requireE2eBackendEnv(testInfo);
});

test("매칭 뱃지는 미리보기 열람 시에만 해제", async ({ page }) => {
  const user = uniqueUser("mdis");
  await signupViaUi(page, user);
  await loginViaUi(page, user);

  const auth = await getAppAuth(page);
  if (!auth?.user?.id) throw new Error("auth missing");

  const { customerId, propertyId } = await insertOwnMatchingPair({
    userId: auth.user.id,
    propertyCreatedAt: "2026-01-01T00:00:00.000Z",
    customerCreatedAt: "2026-01-02T00:00:00.000Z",
  });

  await page.goto("/customers");
  const card = customerListCard(page, customerId);
  await expect(card.getByTestId("customer-card-new")).toHaveText("새 매칭 1건", { timeout: 30_000 });

  await page.goto(`/customers/${customerId}`);
  await expect(page.getByText("조건에 맞는 매물")).toBeVisible({
    timeout: 25_000,
  });
  await page.goto("/customers");
  await expect(card.getByTestId("customer-card-new")).toHaveText("새 매칭 1건", { timeout: 30_000 });

  await page.goto(`/customers/${customerId}`);
  const match = page.locator(`#match-property-${propertyId}`);
  await expect(match.getByTestId("property-card-conditions")).toBeVisible({ timeout: 30_000 });
  await expect(match.getByTestId("property-card-new")).toBeVisible();
  await expect(match.getByTestId("list-condition-badges")).toBeVisible();
  await expect(match.getByTestId("property-card-navi")).toBeVisible();
  await expect(match.getByTestId("property-card-phone")).toHaveCount(0); // fixture에는 연락처가 없다.
  await match.getByTestId("property-card-navi").click();
  await expect(page.getByText("어떤 앱으로 연결할까요?")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "취소", exact: true }).click();
  await expect(match.getByTestId("property-card-new")).toBeVisible();
  await match.getByTestId("property-card-budget").click();
  await expect(page.getByRole("heading", { name: "조건 매칭 · 매물" })).toBeVisible({
    timeout: 15_000,
  });
  await page.getByRole("button", { name: "닫기", exact: true }).first().click();

  await page.goto("/customers");
  await expect(card.getByTestId("customer-card-match-count")).toHaveText("매칭 1", { timeout: 30_000 });
  await expect(card.getByTestId("customer-card-new")).toHaveCount(0);
});
