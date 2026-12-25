import { expect, test } from "@playwright/test";
import {
  getAppAuth,
  insertCustomer,
  loginViaUi,
  prepareAppPage,
  purgeE2eUser,
  signupViaUi,
  uniqueUser,
} from "./helpers";

async function assertPreferredOnDetail(page: import("@playwright/test").Page) {
  const preferred = page.getByTestId("customer-brief-preferred");
  await expect(preferred).toBeVisible();
  await expect(preferred).toContainText("선호지역");
  await expect(preferred).toContainText("강동구");
  await expect(preferred).toContainText("성내동");

  const meta = page.getByTestId("customer-brief-meta");
  await expect(page.getByTestId("customer-brief-amount")).toBeVisible();
  await expect(page.getByTestId("customer-brief-movein")).toBeVisible();

  const order = await meta.evaluate((el) =>
    Array.from(el.children).map((child) =>
      ((child.matches("[data-testid]") ? child : child.querySelector("[data-testid]")) as HTMLElement | null)?.dataset.testid ?? ""
    )
  );
  const amountIdx = order.indexOf("customer-brief-amount");
  const preferredIdx = order.indexOf("customer-brief-preferred");
  const moveInIdx = order.indexOf("customer-brief-movein");
  expect(amountIdx).toBeGreaterThanOrEqual(0);
  expect(preferredIdx).toBeGreaterThan(amountIdx);
  expect(moveInIdx).toBeGreaterThan(preferredIdx);
}

async function assertPreferredOnCard(
  page: import("@playwright/test").Page,
  customerId: string
) {
  await page.goto("/customers");
  const preferred = page
    .locator(`#list-customer-${customerId}`)
    .getByTestId("customer-card-preferred");
  await expect(preferred).toBeVisible({ timeout: 30_000 });
  await expect(preferred).toHaveText(/강동구\s*·\s*성내동/);
}

test("원룸 고객: 강동구·성내동이 상세·리스트 카드에 표시", async ({ page }) => {
  const user = uniqueUser("pref");
  let userId: string | undefined;
  try {
    await signupViaUi(page, user);
    await loginViaUi(page, user);

    const auth = await getAppAuth(page);
    if (!auth?.user?.id) throw new Error("no user id");
    userId = auth.user.id;

    const name = `원룸선호${user.username}`;
    const { id } = await insertCustomer({
      ownerUserId: auth.user.id,
      name,
      roomType: "원룸",
      preferredGus: ["강동구"],
      preferredDongs: ["강동구|성내동"],
    });

    await prepareAppPage(page);
    await page.goto(`/customers/${id}`);
    await expect(page.getByText(name)).toBeVisible({ timeout: 30_000 });
    await assertPreferredOnDetail(page);
    await assertPreferredOnCard(page, id);
  } finally {
    await purgeE2eUser(userId);
  }
});

test("강동구 동을 모두 고르면 리스트·상세 모두 '강동구 · 전체'로 표시", async ({ page }) => {
  const { SEOUL_DONG_BY_GU } = await import("../src/lib/seoulRegions");
  const user = uniqueUser("prefall");
  let userId: string | undefined;
  try {
    await signupViaUi(page, user);
    await loginViaUi(page, user);

    const auth = await getAppAuth(page);
    if (!auth?.user?.id) throw new Error("no user id");
    userId = auth.user.id;

    const { id } = await insertCustomer({
      ownerUserId: auth.user.id,
      name: `전체선호${user.username}`,
      roomType: "원룸",
      preferredGus: ["강동구"],
      preferredDongs: SEOUL_DONG_BY_GU["강동구"].map((d) => `강동구|${d}`),
    });

    await prepareAppPage(page);
    await page.goto("/customers");
    const preferred = page
      .locator(`#list-customer-${id}`)
      .getByTestId("customer-card-preferred");
    await expect(preferred).toBeVisible({ timeout: 30_000 });
    await expect(preferred).toHaveText(/강동구\s*·\s*전체/);
    await expect(preferred).not.toContainText("성내동");

    await page.goto(`/customers/${id}`);
    const detail = page.getByTestId("customer-brief-preferred");
    await expect(detail).toBeVisible({ timeout: 30_000 });
    await expect(detail).toContainText("전체");
    await expect(detail).not.toContainText("성내동");
  } finally {
    await purgeE2eUser(userId);
  }
});
