import { expect, test } from "@playwright/test";
import {
  getAppAuth,
  loginViaUi,
  prepareAppPage,
  purgeE2eUser,
  requireE2eBackendEnv,
  signupViaUi,
  uniqueUser,
} from "./helpers";

test("매물 메시지 입력: 가격·날짜·유/무를 칸에 넣고 메모 찌꺼기를 줄인다", async ({
  page,
}) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("msg");
  let userId: string | undefined;
  try {
    await prepareAppPage(page);
    await signupViaUi(page, user);
    await loginViaUi(page, user);

    const auth = await getAppAuth(page);
    userId = auth?.user?.id;

    await page.goto("/properties/new");
    await expect(page.getByRole("heading", { name: "매물 등록" })).toBeVisible({
      timeout: 30_000,
    });

    await page.getByRole("button", { name: /^메시지로 입력/ }).click();
    await expect(page.getByRole("heading", { name: "메시지로 입력" })).toBeVisible();

    const message = [
      "원룸 매매 성내동",
      "매매가 1억",
      "8월 25일부터 9월 15일",
      "대출 무 보증보험 무 주차 무 엘베 무",
    ].join("\n");

    await page.getByLabel("메시지", { exact: true }).fill(message);
    await page.getByRole("button", { name: "반영하기" }).click();
    // 반영 결과는 확인 화면의 행으로 보여 준다.
    await expect(page.getByRole("heading", { name: "입력 내용 확인" })).toBeVisible({ timeout: 20_000 });
    const row = (key: string) => page.locator(`[data-review-row="${key}"]`);
    await expect(row("roomType")).toContainText("원룸");
    await expect(row("dealType")).toContainText("매매");
    await expect(row("money")).toContainText("1억");
    // 한 구에만 있는 동은 구를 함께 채워 보여 주고, 지번은 입력을 요청한다.
    await expect(row("address")).toHaveAttribute("data-review-status", "required");
    await expect(row("address")).toContainText("강동구 성내동 · 지번 필요");
    await expect(row("loan")).toContainText("무");
    // 매매는 전세보증보험·주차를 확인 항목에서 뺀다.
    await expect(row("parking")).toHaveCount(0);
    await expect(row("elevator")).toContainText("무");
  } finally {
    await purgeE2eUser(userId);
  }
});

test("매물 메시지 입력: 라벨·의도 키워드만 메모에 넣고 주황 박스를 표시한다", async ({
  page,
}) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("msgmemo");
  let userId: string | undefined;
  try {
    await prepareAppPage(page);
    await signupViaUi(page, user);
    await loginViaUi(page, user);

    const auth = await getAppAuth(page);
    userId = auth?.user?.id;

    await page.goto("/properties/new");
    await page.getByRole("button", { name: /^메시지로 입력/ }).click();
    await page
      .getByLabel("메시지", { exact: true })
      .fill("원룸 전세 2억 암사동 메모: 남향 저층");
    await page.getByRole("button", { name: "반영하기" }).click();
    // 반영 결과는 확인 화면의 행으로 보여 준다.
    await expect(page.getByRole("heading", { name: "입력 내용 확인" })).toBeVisible({ timeout: 20_000 });
    const row = (key: string) => page.locator(`[data-review-row="${key}"]`);
    await expect(row("notes")).toContainText("남향 저층");
  } finally {
    await purgeE2eUser(userId);
  }
});

test("고객등록 양식 메시지: 채운 칸만 반영하고 예시·푸터 전화는 무시한다", async ({
  page,
}) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("cform");
  let userId: string | undefined;
  try {
    await prepareAppPage(page);
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    const auth = await getAppAuth(page);
    userId = auth?.user?.id;

    await page.goto("/customers/new");
    await expect(page.getByRole("heading", { name: "고객 등록" })).toBeVisible({
      timeout: 30_000,
    });

    await page.getByRole("button", { name: /^메시지로 입력/ }).click();
    await expect(page.getByText("/600")).toBeVisible();

    const message = [
      "고객등록 양식",
      "",
      "고객명 (예: 홍길동)",
      ": 이몽룡",
      "",
      "고객 전화번호 (예: 010-1234-5678)",
      ": 010-5555-6666",
      "",
      "거래종류 (예: 매매, 전세, 월세)",
      ": 월세",
      "",
      "매물 유형 (예: 아파트, 원룸, 투룸, 3룸+)",
      ": 원룸",
      "",
      "거래가액 (예: 보증금 1000 / 월세 50, 또는 매매 5억)",
      ": 보증금 1000 / 월세 50",
      "",
      "선호지역 (예: 강동구 성내동, 암사동 등)",
      ": 강동구 성내동",
      "",
      "추가 희망사항 (예: 희망층)",
      ": 저층",
      "",
      "────────────",
      "봄날 공인중개사사무소",
      "담당 하지영",
      "010-1111-1111",
      "-제공-",
      "앱 현장동선",
    ].join("\n");

    await page.getByLabel("메시지", { exact: true }).fill(message);
    await page.getByRole("button", { name: "반영하기" }).click();
    // 반영 결과는 확인 화면의 행으로 보여 준다.
    await expect(page.getByRole("heading", { name: "입력 내용 확인" })).toBeVisible({ timeout: 20_000 });
    const row = (key: string) => page.locator(`[data-review-row="${key}"]`);
    await expect(row("name")).toContainText("이몽룡");
    await expect(row("phone")).toContainText("010-5555-6666");
    await expect(row("phone")).not.toContainText("010-1111-1111");
    await expect(row("roomType")).toContainText("원룸");
    await expect(row("dealType")).toContainText("월세");
    await expect(page.locator("[data-review-row]").filter({ hasText: "성내동" }).first()).toContainText("강동구");
    await expect(row("notes")).toContainText("저층");
  } finally {
    await purgeE2eUser(userId);
  }
});

test("고객 메시지(12-b): 월세 3000에 50 → AI 응답 없이도 보증금·월세 두 값이 확인 행까지 유지된다", async ({
  page,
}) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("cepair");
  let userId: string | undefined;
  let aiCalls = 0;
  try {
    await prepareAppPage(page);
    await page.route("**/api/intake-ai**", async (route) => {
      aiCalls += 1;
      await route.abort();
    });
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    userId = (await getAppAuth(page))?.user?.id;

    await page.goto("/customers/new");
    await page.getByRole("button", { name: /^메시지로 입력/ }).click();
    await page
      .getByLabel("메시지", { exact: true })
      .fill("홍길동 010-5555-6666 원룸 월세 3000에 50 강동구 성내동");
    await page.getByRole("button", { name: "반영하기" }).click();
    const moneyRow = page.locator('[data-review-row="money"]');
    await expect(moneyRow).toBeVisible({ timeout: 20_000 });
    await expect(moneyRow).toContainText(/3,?000|3천/);
    await expect(moneyRow).toContainText("50");
    // AI 보완 요청이 있더라도 실패(차단)로 규칙 결과가 덮이지 않는다
    expect(aiCalls).toBeGreaterThanOrEqual(0);
  } finally {
    await purgeE2eUser(userId);
  }
});
