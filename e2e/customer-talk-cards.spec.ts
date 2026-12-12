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

test("신규 고객 대화 카드(12-a): 권한이 있어도 직접 시작하고, 인식 뒤 자동 이동 없이 다음을 눌러야 한 장씩 넘어간다", async ({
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
    const primary = page.getByTestId("intake-talk-primary");
    const next = page.getByTestId("intake-talk-next");
    const prev = page.getByTestId("intake-talk-prev");

    // 권한이 허용돼도 자동으로 듣지 않는다 — 조작부는 카드 바로 아래
    await expect(page.getByTestId("intake-talk-card-contact")).toBeVisible();
    await expect(page.getByTestId("intake-talk-controls")).toBeVisible();
    await page.waitForTimeout(800);
    await expect(primary).toHaveText(/말하기/);
    await expect(prev).toBeDisabled();

    // 전화번호 없이 다음 → 차단·안내
    await next.click();
    await expect(page.getByTestId("intake-talk-notice")).toBeVisible();
    await expect(page.getByTestId("intake-talk-card-contact")).toBeVisible();

    await primary.click();
    await expect(primary).toHaveText("정지");
    await emitTalkStep(page, "홍길동 010 1234 5678");
    // 최종 인식 뒤 2초를 넘겨 기다려도 같은 카드에 머문다
    await page.waitForTimeout(2_500);
    await expect(page.getByTestId("intake-talk-card-contact")).toBeVisible();

    // 한 번 탭 = 한 장
    await next.click();
    await expect(page.getByTestId("intake-talk-card-deal")).toBeVisible();
    // 카드가 바뀌어도 자동으로 듣지 않는다
    await expect(primary).toHaveText(/말하기/);
    await primary.click();
    await emitTalkStep(page, "월세");
    await page.waitForTimeout(2_500);
    await expect(page.getByTestId("intake-talk-card-deal")).toBeVisible();

    // 이전 → 연락처 값 보존, 다시 말하기 표시
    await prev.click();
    await expect(page.getByTestId("intake-talk-card-contact")).toBeVisible();
    await expect(page.getByTestId("intake-talk-row-phone")).toContainText("010-1234-5678");
    await expect(primary).toHaveText(/다시 말하기/);
    await next.click();
    await next.click();
    await expect(page.getByTestId("intake-talk-card-type")).toBeVisible();

    // 12-b: 평형은 숫자만 말해도 평으로 받는다
    await primary.click();
    await emitTalkStep(page, "원룸");
    await expect(page.getByTestId("intake-talk-row-roomType")).toContainText("원룸");
    await emitTalkStep(page, "20");
    await expect(page.getByTestId("intake-talk-row-usableArea")).toContainText("20평");

    // 12-b: 월세 금액 ‘3000에 50’은 보증금·월세 둘 다 표시되고 수동 다음으로만 넘어간다
    await next.click();
    await expect(page.getByTestId("intake-talk-card-money")).toBeVisible();
    await primary.click();
    await emitTalkStep(page, "3000에 50");
    const moneyRow = page.getByTestId("intake-talk-row-money");
    await expect(moneyRow).toContainText(/3,?000|3천/);
    await expect(moneyRow).toContainText("50");
    await page.waitForTimeout(2_500);
    await expect(page.getByTestId("intake-talk-card-money")).toBeVisible();
    await next.click();
    await expect(page.getByTestId("intake-talk-card-location")).toBeVisible();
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
