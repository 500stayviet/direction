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

test("신규 고객 대화 카드: 첫 음성은 직접 시작, 다음을 눌러야 한 장씩 넘어가고 미입력 목적지에서 자동 듣기", async ({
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
    await expect(page.getByTestId("intake-talk-card-deal")).toBeVisible();
    await expect(page.getByTestId("intake-talk-card-contact")).toHaveCount(0);
    await expect(page.getByTestId("intake-talk-row-dealType")).toContainText("매매, 전세, 월세");
    await expect(page.getByTestId("intake-talk-controls")).toBeVisible();
    await expect(page.getByText(/수정할 항목은 눌러 다시 말하고/)).toBeVisible();
    await page.waitForTimeout(800);
    await expect(primary).toHaveText(/말하기/);
    await expect(prev).toBeDisabled();
    await expect(next).toHaveCSS("background-color", "rgb(255, 255, 255)");

    // 거래종류 없이 다음 → 차단·안내
    await next.click();
    await expect(page.getByTestId("intake-talk-notice")).toBeVisible();
    await expect(page.getByTestId("intake-talk-card-deal")).toBeVisible();

    await primary.click();
    await expect(primary).toHaveText("정지");
    await emitTalkStep(page, "월세");
    await expect(primary).toHaveText("다시 말하기");
    await expect(page.getByTestId("intake-talk-complete-guide")).toContainText("수정할 내용이 없으면 ‘다음’을 누르세요.");
    await expect(page.getByTestId("intake-talk-complete-guide")).toHaveCSS("color", "rgb(37, 99, 235)");
    await expect(next).toHaveCSS("background-color", "rgb(37, 99, 235)");
    await expect(next).toHaveCSS("color", "rgb(255, 255, 255)");
    // 최종 인식 뒤 2초를 넘겨 기다려도 같은 카드에 머문다
    await page.waitForTimeout(2_500);
    await expect(page.getByTestId("intake-talk-card-deal")).toBeVisible();

    // 한 번 탭 = 한 장. 명시적 다음을 누른 미입력 카드에서는 자동으로 듣는다.
    await next.click();
    await expect(page.getByTestId("intake-talk-card-type")).toBeVisible();
    await expect(next).toHaveCSS("background-color", "rgb(255, 255, 255)");

    // 평형은 숫자만 말해도 평으로 받는다.
    await expect(primary).toHaveText("정지");
    await emitTalkStep(page, "원룸");
    await expect(page.getByTestId("intake-talk-row-roomType")).toContainText("원룸");
    await emitTalkStep(page, "이십오");
    await expect(page.getByTestId("intake-talk-row-usableArea")).toContainText("25평");
    // 이미 채운 평형 항목을 눌러 다시 인식할 수 있다.
    await page.getByTestId("intake-talk-row-usableArea").click();
    await expect(primary).toHaveText("정지");
    await emitTalkStep(page, "20");
    await expect(page.getByTestId("intake-talk-row-usableArea")).toContainText("20평");

    // 12-b: 월세 금액 ‘3000에 50’은 보증금·월세 둘 다 표시되고 수동 다음으로만 넘어간다
    await next.click();
    await expect(page.getByTestId("intake-talk-card-money")).toBeVisible();
    await expect(primary).toHaveText("정지");
    await emitTalkStep(page, "3000에 50");
    const moneyRow = page.getByTestId("intake-talk-row-money");
    await expect(moneyRow).toContainText(/3,?000|3천/);
    await expect(moneyRow).toContainText("50");
    await page.waitForTimeout(2_500);
    await expect(page.getByTestId("intake-talk-card-money")).toBeVisible();
    await next.click();
    await expect(page.getByTestId("intake-talk-card-location")).toBeVisible();
    await expect(primary).toHaveText("정지");
    await emitTalkStep(page, "강동구 성내동");
    await expect(page.getByTestId("intake-talk-row-location")).toContainText("성내동");
    await next.click();
    await expect(page.getByTestId("intake-talk-card-moveIn")).toBeVisible();
    await expect(page.getByTestId("intake-talk-row-dates")).toContainText("1월 5일부터 1월 10일까지");
    await emitTalkStep(page, "1월 5일부터 1월 10일까지");
    await next.click();
    await expect(page.getByTestId("intake-talk-card-conditions")).toBeVisible();
    await emitTalkStep(page, "대출필요 엘베필요");
    await expect(page.getByTestId("intake-talk-complete-guide")).toHaveCount(0);
    await expect(primary).toHaveText("정지");
    const flags = page.getByTestId("intake-talk-row-flags");
    await expect(flags).toContainText("대출필요");
    await expect(flags).not.toContainText("엘베필요");
    await expect(flags).toContainText("미입력:");
    await expect(page.getByTestId("intake-talk-row-elevator")).toContainText("엘리베이터 필요");
    await next.click();
    await expect(page.getByTestId("intake-talk-card-conditions")).toBeVisible();
    await expect(flags).toHaveAttribute("aria-current", "step");
    await expect(primary).toHaveText("정지");
    await emitTalkStep(page, "주차 필요 보증보험 불필요");
    await expect(flags).toContainText("주차필요");
    await expect(flags).toContainText("대출필요");
    await expect(primary).toHaveText("다시 말하기");
    await expect(page.getByTestId("intake-talk-complete-guide")).toBeVisible();
    // 조건 다음은 연락처 카드, 그 다음이 추가내용이다.
    await next.click();
    await expect(page.getByTestId("intake-talk-card-contact")).toBeVisible();
    await expect(page.getByTestId("intake-talk-card-memo")).toHaveCount(0);
    await expect(page.getByTestId("intake-talk-row-phone")).toBeVisible();

    // 연락처 공란으로도 추가내용으로 넘어간다(미입력은 확인 화면에서 안내)
    await next.click();
    await expect(page.getByTestId("intake-talk-card-memo")).toBeVisible();
    await expect(page.getByTestId("intake-talk-notice")).toHaveCount(0);
    await expect(page.getByTestId("intake-talk-row-notes")).toContainText("추가내용");
    await prev.click();
    await expect(page.getByTestId("intake-talk-card-contact")).toBeVisible();

    await primary.click();
    await expect(primary).toHaveText("정지");
    await emitTalkStep(page, "홍길동 010 1234 5678");
    await expect(page.getByTestId("intake-talk-row-phone")).toContainText("010-1234-5678");
    await expect(primary).toHaveText("다시 말하기");

    // 다음 → 이전: 연락처 값 보존, 다시 말하기 표시
    await next.click();
    await expect(page.getByTestId("intake-talk-card-memo")).toBeVisible();
    await prev.click();
    await expect(page.getByTestId("intake-talk-card-contact")).toBeVisible();
    await expect(page.getByTestId("intake-talk-row-phone")).toContainText("010-1234-5678");
    await expect(primary).toHaveText(/다시 말하기/);
    const initialViewport = page.viewportSize();
    for (const width of [320, 390, 430]) {
      await page.setViewportSize({ width, height: 844 });
      await expect.poll(() => primary.evaluate((el) => {
        const text = Array.from(el.childNodes).find((node) =>
          node.nodeType === Node.TEXT_NODE && node.textContent?.includes("다시 말하기")
        );
        if (!text) return false;
        const range = document.createRange();
        range.selectNodeContents(text);
        const rects = range.getClientRects();
        const button = el.getBoundingClientRect();
        return rects.length === 1 && rects[0].left >= button.left &&
          rects[0].right <= button.right && el.scrollWidth <= el.clientWidth + 1;
      })).toBe(true);
    }
    if (initialViewport) await page.setViewportSize(initialViewport);
    expect(aiCalls).toBe(0);
  } finally {
    await purgeE2eUser(userId);
  }
});

test("신규 고객 직접 입력: 거래종류가 첫 카드이고 연락처 입력칸은 뒤에 나온다", async ({ page }) => {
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

    // 첫 카드는 거래종류이고 연락처 입력칸은 아직 보이지 않는다
    await expect(page.getByRole("heading", { name: "어떤 거래를 찾으세요?" })).toBeVisible();
    await expect(page.getByPlaceholder("예) 010-1234-5678")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "이전", exact: true })).toBeDisabled();

    // 거래종류가 매물유형보다 먼저 나온다
    await page.getByRole("button", { name: "월세", exact: true }).click();
    await expect(page.getByRole("heading", { name: "어떤 매물을 찾으세요?" })).toBeVisible();

    await page.getByRole("button", { name: "이전", exact: true }).click();
    await expect(page.getByRole("heading", { name: "어떤 거래를 찾으세요?" })).toBeVisible();
  } finally {
    await purgeE2eUser(userId);
  }
});
