import { expect, test, type Page } from "@playwright/test";
import { prepareAppPage } from "./helpers";

// 파일 단위(worker) 옵션: Playwright 기본 인자의 BFCache 비활성화를 해제한다
test.use({ launchOptions: { ignoreDefaultArgs: ["--disable-back-forward-cache"] } });

const PHONE = "010-1234-5678";

async function fillSome(page: Page) {
  await page.getByPlaceholder("예: 천호동").fill("초안테스트업장");
  await page.getByPlaceholder("홍길동").fill("초안테스터");
  await page.getByPlaceholder("영문·숫자 4자 이상").fill("draftcheck1");
  await page.getByPlaceholder("6자 이상").fill("draftpass1");
  await page.getByPlaceholder("비밀번호 다시 입력").fill("draftpass1");
  await page.getByPlaceholder("본인만 알아볼 수 있는 힌트").fill("draft-hint");
  await page.getByRole("checkbox", { name: /필수.*이용약관/ }).check();
  await page.getByRole("checkbox", { name: /필수.*개인정보 수집/ }).check();
}

async function mockCheckUsername(page: Page, delayMs = 0) {
  await page.route("**/api/auth/check-username", async (route) => {
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
    const { username } = JSON.parse(route.request().postData() ?? "{}");
    await route.fulfill({
      json: { available: true, username, message: "사용 가능한 아이디입니다." },
    });
  });
}

async function expectFullyReset(page: Page) {
  for (const ph of ["예: 천호동", "홍길동", "영문·숫자 4자 이상", "6자 이상", "비밀번호 다시 입력", "본인만 알아볼 수 있는 힌트", "010-1234-5678"]) {
    await expect(page.getByPlaceholder(ph)).toHaveValue("");
  }
  await expect(page.getByRole("checkbox", { name: "전체 동의" })).not.toBeChecked();
  await expect(page.getByRole("checkbox", { name: /필수.*이용약관/ })).not.toBeChecked();
  await expect(page.getByText("사용 가능한 아이디")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "가입하고 시작하기" })).toBeEnabled();
}

test("persisted 복귀 시 입력·동의·진행 중 중복확인 응답이 초기화 유지", async ({ page }) => {
  await prepareAppPage(page);
  await mockCheckUsername(page, 1500);
  await page.addInitScript(() => {
    window.addEventListener("pageshow", (e) => {
      if (e.persisted) sessionStorage.setItem("__persisted", "1");
    });
  });
  await page.goto("/signup");
  await fillSome(page);
  await page.getByPlaceholder("010-1234-5678").fill(PHONE);
  await page.getByRole("button", { name: "중복확인" }).click(); // 응답 지연 중
  await page.goto("/terms?from=signup&tab=privacy");
  await page.goBack();
  await page.waitForTimeout(2500);
  const persisted = await page.evaluate(() => sessionStorage.getItem("__persisted") === "1");
  test.info().annotations.push({ type: "bfcache-persisted", description: String(persisted) });
  await expectFullyReset(page);
});
