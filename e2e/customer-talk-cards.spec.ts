import { expect, test } from "@playwright/test";
import {
  allowDeviceConsentIfShown,
  emitTalkStep,
  getAppAuth,
  loginViaUi,
  prepareIntakeE2ePage,
  purgeE2eUser,
  requireE2eBackendEnv,
  signupViaUi,
  uniqueUser,
} from "./helpers";

test("신규 고객: 입력 방식은 직접 → 대화 → 메시지 → 사진 순이다", async ({ page }) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("custorder");
  let userId: string | undefined;
  try {
    await prepareIntakeE2ePage(page);
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    userId = (await getAppAuth(page))?.user?.id;

    await page.goto("/customers/new");
    await expect(page.getByRole("button", { name: /^대화로 입력/ })).toBeVisible();
    const methods = page.getByRole("button", {
      name: /^(직접 입력|대화로 입력|메시지로 입력|사진으로 입력)/,
    });
    await expect(methods).toHaveCount(4);
    await expect(methods).toHaveText([
      /^직접 입력/,
      /^대화로 입력/,
      /^메시지로 입력/,
      /^사진으로 입력/,
    ]);
  } finally {
    await purgeE2eUser(userId);
  }
});

test("신규 고객 대화 카드: 연락처 → 거래종류 → 유형 카드로 자동 이동하고 AI 요청은 없다", async ({
  page,
}) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("custcard");
  let userId: string | undefined;
  let aiCalls = 0;
  try {
    await prepareIntakeE2ePage(page);
    await page.context().grantPermissions(["microphone"]);
    await page.route("**/api/intake-ai**", async (route) => {
      aiCalls += 1;
      await route.abort();
    });
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    userId = (await getAppAuth(page))?.user?.id;

    await page.goto("/customers/new");
    await page.getByRole("button", { name: /^대화로 입력/ }).click();
    await allowDeviceConsentIfShown(page);
    // 마이크 권한이 허용된 환경에서는 자동 시작, 아니면 `말하기`로 시작한다
    const primary = page.getByTestId("intake-talk-primary");
    if ((await primary.textContent())?.includes("말하기")) await primary.click();
    await expect(primary).toHaveText("정지");

    await expect(page.getByTestId("intake-talk-card-contact")).toBeVisible();
    await expect(page.getByTestId("intake-talk-progress")).toContainText("/");
    await emitTalkStep(page, "홍길동 010 1234 5678");
    // 연락처 다음은 거래종류, 거래종류를 말하면 매물유형 카드로 넘어간다
    await expect(page.getByTestId("intake-talk-card-deal")).toBeVisible({
      timeout: 5_000,
    });
    await emitTalkStep(page, "월세");
    await expect(page.getByTestId("intake-talk-card-type")).toBeVisible({
      timeout: 5_000,
    });
    expect(aiCalls).toBe(0);
  } finally {
    await purgeE2eUser(userId);
  }
});

test("신규 고객 직접 입력: 거래종류 → 매물유형 → 금액 순서로 진행한다", async ({ page }) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("custdirect");
  let userId: string | undefined;
  try {
    await prepareIntakeE2ePage(page);
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    userId = (await getAppAuth(page))?.user?.id;

    await page.goto("/customers/new");
    await page.getByRole("button", { name: /^직접 입력/ }).click();
    await page.getByPlaceholder("예) 010-1234-5678").fill("01012345678");
    await page.getByRole("button", { name: "다음", exact: true }).click();

    // 거래종류가 매물유형보다 먼저 나온다
    await expect(page.getByRole("heading", { name: "어떤 거래를 찾으세요?" })).toBeVisible();
    await page.getByRole("button", { name: "월세", exact: true }).click();
    await expect(page.getByRole("heading", { name: "어떤 매물을 찾으세요?" })).toBeVisible();

    await page.getByRole("button", { name: "이전", exact: true }).click();
    await expect(page.getByRole("heading", { name: "어떤 거래를 찾으세요?" })).toBeVisible();
  } finally {
    await purgeE2eUser(userId);
  }
});
