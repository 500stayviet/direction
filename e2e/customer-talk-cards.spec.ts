import { expect, test } from "@playwright/test";
import {
  allowDeviceConsentIfShown,
  emitTalkStep,
  emitTalkSttResults,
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

test("신규 고객 대화: 첫 말하기만 직접 시작하고 최종 인식마다 질문이 누적되며 계속 듣는다", async ({
  page,
}) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("custcard");
  let userId: string | undefined;
  let aiCalls = 0;
  try {
    await prepareIntakeE2ePage(page, true);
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
    const card = (id: string) => page.getByTestId(`intake-talk-card-${id}`);
    const row = (key: string) => page.getByTestId(`intake-talk-row-${key}`);
    await expect(page.getByRole("heading", { name: "고객 - 대화로 입력" })).toBeVisible();

    // 권한이 허용돼도 자동으로 듣지 않는다 — 처음에는 거래종류 질문만 보인다
    await expect(card("deal")).toBeVisible();
    await expect(card("contact")).toHaveCount(0);
    await expect(row("dealType")).toContainText("매매, 전세, 월세");
    await expect.poll(() => row("dealType").evaluate((question) => {
      const body = question.closest('[data-testid="intake-talk-cards"]')?.parentElement;
      if (!body) return Infinity;
      const content = body.getBoundingClientRect();
      const current = question.getBoundingClientRect();
      return Math.abs(current.top + current.height / 2 - content.top - content.height / 2);
    })).toBeLessThan(4);
    await expect(page.getByTestId("intake-talk-controls")).toBeVisible();
    await expect(page.getByText(/값이 완성되면 자동으로 다음 질문을 듣습니다/)).toBeVisible();
    await page.waitForTimeout(800);
    await expect(primary).toHaveText(/말하기/);
    await expect(prev).toBeDisabled();
    await expect(next).toHaveCSS("background-color", "rgb(255, 255, 255)");

    // 필수 질문이 비어 있어도 수동 다음은 이동하고, 지나간 질문에 입력 필요를 표시한다
    await next.click();
    await expect(card("type")).toBeVisible();
    await expect(card("deal")).toBeVisible();
    await expect(page.getByTestId("intake-talk-notice")).toHaveCount(0);
    await expect(page.getByTestId("intake-talk-card-state-deal")).toHaveText("입력 필요");
    await expect(primary).toHaveText("말하기");
    await prev.click();
    await expect(card("deal")).toHaveAttribute("data-active", "true");

    // 첫 말하기는 사용자 탭. 정상 최종 인식이면 다음 질문이 아래에 열리고 계속 듣는다.
    await primary.click();
    await expect(primary).toHaveText("정지");
    await emitTalkStep(page, "월세");
    await expect(row("dealType")).toContainText("월세");
    await expect(card("type")).toHaveAttribute("data-active", "true");
    await expect(card("deal")).toBeVisible();
    await expect(primary).toHaveText("정지");

    // 평형은 숫자만 말해도 평으로 받고, 같은 유형 카드에서 이어 듣다가 완성되면 금액이 열린다.
    await emitTalkStep(page, "원룸");
    await expect(row("roomType")).toContainText("원룸");
    await expect(card("money")).toHaveCount(0);
    await emitTalkStep(page, "25");
    await expect(row("usableArea")).toContainText("25평");
    await expect(card("money")).toHaveAttribute("data-active", "true");
    await expect(primary).toHaveText("정지");

    // 이미 채운 평형 항목을 누르면 즉시 정지하고 값은 그대로다. 다시 말하기만 그 값을 비운다.
    await row("usableArea").click();
    await expect(primary).toHaveText("다시 말하기");
    await expect(row("usableArea")).toContainText("25평");
    await expect(row("roomType")).toContainText("원룸");
    await primary.click();
    await expect(primary).toHaveText("정지");
    // 비워진 칸은 예시 문구(예) 25 또는 25평)로 돌아가며 "25평"만 단독으로 남지 않는다
    await expect(row("usableArea")).toContainText("예)");
    await expect(row("roomType")).toContainText("원룸");
    await emitTalkStep(page, "20");
    await expect(row("usableArea")).toContainText("20평");
    await expect(card("money")).toHaveAttribute("data-active", "true");

    // 미완성 금액(보증금만)은 값을 보이되 넘어가지 않는다. 월세까지 말해야 위치로 넘어간다.
    await emitTalkStep(page, "보증금 3000");
    await expect(row("money")).toContainText(/3,?000|3천/);
    await expect(card("location")).toHaveCount(0);
    await expect(primary).toHaveText("정지");
    await emitTalkStep(page, "월세 50");
    await expect(row("money")).toContainText("50");
    await expect(card("location")).toHaveAttribute("data-active", "true");

    // 지역·단일 날짜처럼 이어 말할 수 있는 응답은 기존 보류 시간 뒤에 넘어가며 침묵 때문에 멈추지 않는다.
    await emitTalkStep(page, "강동구 성내동");
    await expect(row("location")).toContainText("성내동");
    await expect(card("moveIn")).toBeVisible({ timeout: 8_000 });
    await expect(row("dates")).toContainText("단일 1월 5일");
    await expect(row("dates")).toContainText("1월 5일부터 1월 10일까지");
    await expect(primary).toHaveText("정지");
    await emitTalkStep(page, "1월 5일부터 1월 10일까지");
    await expect(card("conditions")).toBeVisible();
    await expect(row("dates")).toContainText(/\d{4}년 1월 5일 ~ \d{4}년 1월 10일/);

    // 조건은 한 항목을 확정할 때마다 다음 질문이 열린다.
    await expect(row("parking")).toHaveCount(0);
    await expect(row("loan")).toContainText("대출 필요 또는 무관");
    await expect(row("loan").getByRole("button", { name: "필요", exact: true })).toHaveCount(0);
    await emitTalkStep(page, "필요.");
    await expect(page.getByTestId("intake-talk-complete-guide")).toHaveCount(0);
    await expect(primary).toHaveText("정지");
    await expect(row("loan")).toContainText("대출 필요");
    await expect(row("insurance")).toHaveAttribute("aria-current", "step");
    await expect(row("insurance")).toContainText("보증보험 필요 또는 무관");
    await emitTalkStep(page, "무관");
    await expect(row("insurance")).toContainText("보증보험 무관");
    await expect(row("parking")).toHaveAttribute("aria-current", "step");
    await expect(primary).toHaveText("정지");
    await emitTalkStep(page, "필요해요.");
    await expect(row("elevator")).toHaveAttribute("aria-current", "step");
    await emitTalkStep(page, "무관");
    await expect(row("options")).toHaveAttribute("aria-current", "step");
    await expect(row("options")).toContainText("예)");
    await expect(row("options").getByRole("button", { name: "무관", exact: true })).toHaveCount(0);
    await emitTalkSttResults(page, [
      { isFinal: true, transcript: "에어컨 세탁기" },
      { isFinal: false, transcript: "무관" },
    ]);
    await expect(row("options")).toContainText("에어컨");

    // 이름과 번호를 함께 열고 이름부터 듣는다.
    await expect(card("contact")).toHaveAttribute("data-active", "true");
    await expect(row("name")).toHaveAttribute("aria-current", "step");
    await expect(row("name")).not.toContainText("무관");
    await expect(row("phone")).toBeVisible();
    await emitTalkStep(page, "홍길동");
    await expect(row("name")).toContainText("홍길동");
    await expect(row("phone")).toHaveAttribute("aria-current", "step");
    await expect(card("memo")).toHaveCount(0);
    await expect(primary).toHaveText("정지");
    await next.click();
    await expect(card("contact")).toHaveAttribute("data-active", "true");
    await expect(page.getByTestId("intake-talk-notice")).toContainText("고객 전화번호");
    await primary.click();
    await emitTalkStep(page, "010 1234");
    await expect(row("phone")).toContainText("예)");
    await expect(card("memo")).toHaveCount(0);
    await emitTalkStep(page, "5678");
    await expect(row("phone")).toContainText("010-1234-5678");
    await expect(card("memo")).toHaveAttribute("data-active", "true");
    await expect(primary).toHaveText("정지");

    // 수동 이전은 즉시 정지한다. 이미 끝난 인식의 늦은 이벤트는 다른 행에 값을 쓰지 않는다.
    await prev.click();
    await expect(card("contact")).toHaveAttribute("data-active", "true");
    await expect(primary).toHaveText("말하기");
    await emitTalkStep(page, "김철수");
    await page.waitForTimeout(300);
    await expect(row("name")).not.toContainText("김철수");
    await expect(row("phone")).toContainText("010-1234-5678");
    await expect(primary).toHaveText("말하기");

    // 연락처 행 선택도 정지·보존. 다시 말하기는 선택한 번호만 비우고 새 최종 번호로 바꾼다.
    await row("phone").click();
    await expect(primary).toHaveText("다시 말하기");
    await expect(row("phone")).toContainText("010-1234-5678");
    await primary.click();
    await expect(primary).toHaveText("정지");
    // 비워진 칸은 예시 문구로 돌아가고(예) 010-1234-5678) 다른 칸 값은 그대로다
    await expect(row("phone")).toContainText("예)");
    await expect(row("roomType")).toContainText("원룸");
    await emitTalkStep(page, "010 9999 8888");
    await expect(row("phone")).toContainText("010-9999-8888");
    await expect(card("memo")).toHaveAttribute("data-active", "true");

    // 추가내용: 최종 인식 뒤에도 계속 듣다가 입력 내용 확인 버튼에서만 화면을 넘긴다.
    await emitTalkStep(page, "남향");
    await expect(row("notes")).toContainText("남향");
    await expect(row("notes")).not.toContainText(/홍길동|010[-\s]?9999|무관/);
    await page.waitForTimeout(2_500);
    await expect(primary).toHaveText("정지");
    await expect(page.getByTestId("intake-talk-apply")).toBeVisible();

    // 정지 뒤 이전 질문으로 돌아오면 입력된 값이 보존되고 다시 말하기가 표시된다.
    await primary.click();
    await expect(primary).toHaveText(/말하기/);
    await prev.click();
    await row("phone").click();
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
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      );
      expect(overflow).toBe(false);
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
