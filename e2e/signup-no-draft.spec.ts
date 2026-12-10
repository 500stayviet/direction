import { expect, test, type Page } from "@playwright/test";
import { prepareAppPage, proceedSignupConsent } from "./helpers";

const terms = (p: Page) => p.getByRole("checkbox", { name: /필수.*이용약관/ });
const DRAFT_KEY = "direction.signupDraft";
const PHONE = "010-1234-5678";

async function fillInputs(page: Page) {
  await page.getByPlaceholder("예: 천호동").fill("초안테스트업장");
  await page.getByPlaceholder("홍길동").fill("초안테스터");
  await page.getByPlaceholder("영문·숫자 4자 이상").fill("draftcheck1");
  await page.getByPlaceholder("6자 이상").fill("draftpass1");
  await page.getByPlaceholder("비밀번호 다시 입력").fill("draftpass1");
  await page.getByPlaceholder("본인만 알아볼 수 있는 힌트").fill("draft-hint");
  await page.getByPlaceholder(PHONE).fill(PHONE);
}

async function expectConsentStepReset(page: Page) {
  await expect(page).toHaveURL(/\/signup$/);
  await expect(page.getByPlaceholder("영문·숫자 4자 이상")).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: "전체 동의" })).not.toBeChecked();
  await expect(page.getByRole("checkbox", { name: /필수.*이용약관/ })).not.toBeChecked();
  await expect(page.getByRole("checkbox", { name: /필수.*개인정보 수집/ })).not.toBeChecked();
  await expect(page.getByRole("checkbox", { name: /선택.*전화번호 공개/ })).not.toBeChecked();
}

async function expectEmptyInputs(page: Page) {
  for (const ph of ["예: 천호동", "홍길동", "영문·숫자 4자 이상", "6자 이상", "비밀번호 다시 입력", "본인만 알아볼 수 있는 힌트", PHONE]) {
    await expect(page.getByPlaceholder(ph)).toHaveValue("");
  }
  await expect(page.getByRole("checkbox", { name: /선택.*전화번호 공개/ })).toHaveCount(0);
  await expect(page.getByText("사용 가능한 아이디")).toHaveCount(0);
}

const draftKeyExists = (page: Page) =>
  page.evaluate(
    (k) => sessionStorage.getItem(k) !== null || localStorage.getItem(k) !== null,
    DRAFT_KEY
  );

async function mockCheckUsername(page: Page) {
  await page.route("**/api/auth/check-username", async (route) => {
    const { username } = JSON.parse(route.request().postData() ?? "{}");
    await route.fulfill({
      json: { available: true, username, message: "사용 가능한 아이디입니다." },
    });
  });
}

test("입력은 저장되지 않고 이탈·새로고침·재진입 시 동의부터 다시 시작", async ({ page }) => {
  await prepareAppPage(page);
  await page.goto("/signup");
  await proceedSignupConsent(page);
  await fillInputs(page);
  expect(await draftKeyExists(page)).toBe(false);

  // 입력 단계에서 뒤로 → 동의 모두 OFF
  await page.goBack();
  await expectConsentStepReset(page);
  // 앞으로 → 인계가 없으므로 입력 폼 없이 동의 단계
  await page.goForward();
  await expectConsentStepReset(page);

  // 새로고침
  await proceedSignupConsent(page);
  await fillInputs(page);
  await page.reload();
  await expectConsentStepReset(page);

  // 다른 페이지 경유 재진입
  await proceedSignupConsent(page);
  await fillInputs(page);
  await page.goto("/login");
  await page.goto("/signup");
  await proceedSignupConsent(page);
  await expectEmptyInputs(page);
});

test("이전 버전이 남긴 초안 키는 진입 시 삭제되고 복원되지 않음", async ({ page }) => {
  await prepareAppPage(page);
  await page.addInitScript((k) => {
    if (!sessionStorage.getItem("__seeded")) {
      sessionStorage.setItem("__seeded", "1");
      sessionStorage.setItem(k, JSON.stringify({ username: "olduser", password: "oldpass12", termsAgreed: true }));
    }
  }, DRAFT_KEY);
  await page.goto("/signup");
  await expectConsentStepReset(page);
  expect(await draftKeyExists(page)).toBe(false);
  await proceedSignupConsent(page);
  await expectEmptyInputs(page);
});

test("같은 화면에서는 가입 실패 후 입력 유지, 재시도 성공 시 로그인 이동", async ({ page }) => {
  await prepareAppPage(page);
  await mockCheckUsername(page);
  let calls = 0;
  await page.route("**/api/auth/register", async (route) => {
    calls += 1;
    if (calls === 1) {
      await route.fulfill({ status: 400, json: { ok: false, message: "모의 가입 실패" } });
    } else {
      await route.fulfill({
        json: { ok: true, user: { id: "mock", username: "draftcheck1", name: "초안테스터" } },
      });
    }
  });
  await page.goto("/signup");
  await proceedSignupConsent(page);
  await fillInputs(page);
  await page.getByRole("button", { name: "중복확인" }).click();
  await expect(page.getByText("사용 가능한 아이디")).toBeVisible();
  await page.getByRole("button", { name: "가입하고 시작하기" }).click();
  await expect(page.getByText("모의 가입 실패")).toBeVisible();
  await expect(page.getByPlaceholder("영문·숫자 4자 이상")).toHaveValue("draftcheck1");
  await expect(page.getByPlaceholder("6자 이상")).toHaveValue("draftpass1");
  await page.getByRole("button", { name: "가입하고 시작하기" }).click();
  await expect(page).toHaveURL(/\/login/);
});

test("필수 검증: 입력 없이 제출하면 경고 표시", async ({ page }) => {
  await prepareAppPage(page);
  await page.goto("/signup");
  await proceedSignupConsent(page);
  await page.getByRole("button", { name: "가입하고 시작하기" }).click();
  await expect(page.getByText("필수 입력").first()).toBeVisible({ timeout: 5_000 });
});

test("입력 화면을 떠난 뒤 늦게 도착한 가입 성공 응답은 화면을 이동시키지 않음", async ({ page }) => {
  await prepareAppPage(page);
  await mockCheckUsername(page);
  await page.route("**/api/auth/register", async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route
      .fulfill({ json: { ok: true, user: { id: "mock", username: "draftcheck1", name: "초안테스터" } } })
      .catch(() => {});
  });
  await page.goto("/signup");
  await proceedSignupConsent(page);
  await fillInputs(page);
  await page.getByRole("button", { name: "중복확인" }).click();
  await expect(page.getByText("사용 가능한 아이디")).toBeVisible();
  await page.getByRole("button", { name: "가입하고 시작하기" }).click();
  await page.goBack(); // 응답 전에 입력 화면 이탈
  await expectConsentStepReset(page);
  await page.waitForTimeout(2500);
  await expect(page).toHaveURL(/\/signup$/);
  await expect(terms(page)).not.toBeChecked();
});

test("입력 단계에는 공개 동의 체크가 없고 1단계 선택은 이탈 시 폐기", async ({ page }) => {
  await prepareAppPage(page);
  await page.goto("/signup");
  await page.getByRole("checkbox", { name: "전체 동의" }).check();
  await page.getByRole("button", { name: "다음", exact: true }).click();
  await expect(page.getByPlaceholder(PHONE)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await page.goBack();
  await expectConsentStepReset(page);
});

test("입력 단계 320/430px: 가로 넘침 없음, 가입 버튼 노출", async ({ page }) => {
  for (const width of [320, 430]) {
    await page.setViewportSize({ width, height: 800 });
    await prepareAppPage(page);
    await page.goto("/signup");
    await proceedSignupConsent(page);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflow).toBe(false);
    await expect(page.getByRole("button", { name: "가입하고 시작하기" })).toBeVisible();
  }
});

test("공개 저장 실패 시 contact=off 안내로 이동", async ({ page }) => {
  await prepareAppPage(page);
  await mockCheckUsername(page);
  await page.route("**/api/auth/register", (route) =>
    route.fulfill({
      json: { ok: true, publicContactConsent: false, user: { id: "m", username: "draftcheck1", name: "n" } },
    })
  );
  await page.goto("/signup");
  await page.getByRole("checkbox", { name: /필수.*이용약관/ }).check();
  await page.getByRole("checkbox", { name: /필수.*개인정보 수집/ }).check();
  await page.getByRole("checkbox", { name: /선택.*전화번호 공개/ }).check();
  await page.getByRole("button", { name: "다음", exact: true }).click();
  await expect(page.getByPlaceholder("영문·숫자 4자 이상")).toBeVisible({ timeout: 30_000 });
  await fillInputs(page);
  await page.getByRole("button", { name: "중복확인" }).click();
  await expect(page.getByText("사용 가능한 아이디")).toBeVisible();
  await page.getByRole("button", { name: "가입하고 시작하기" }).click();
  await expect(page).toHaveURL(/\/login\?.*contact=off/);
});
