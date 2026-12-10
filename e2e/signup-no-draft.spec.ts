import { expect, test } from "@playwright/test";
import { prepareAppPage } from "./helpers";

const DRAFT_KEY = "direction.signupDraft";

async function fillSome(page: import("@playwright/test").Page) {
  await page.getByPlaceholder("예: 천호동").fill("초안테스트업장");
  await page.getByPlaceholder("홍길동").fill("초안테스터");
  await page.getByPlaceholder("영문·숫자 4자 이상").fill("draftcheck1");
  await page.getByPlaceholder("6자 이상").fill("draftpass1");
  await page.getByPlaceholder("비밀번호 다시 입력").fill("draftpass1");
  await page.getByPlaceholder("본인만 알아볼 수 있는 힌트").fill("draft-hint");
  await page.getByRole("checkbox", { name: /필수.*이용약관/ }).check();
  await page.getByRole("checkbox", { name: /필수.*개인정보 수집/ }).check();
}

async function expectEmptyForm(page: import("@playwright/test").Page) {
  await expect(page.getByPlaceholder("예: 천호동")).toHaveValue("");
  await expect(page.getByPlaceholder("홍길동")).toHaveValue("");
  await expect(page.getByPlaceholder("영문·숫자 4자 이상")).toHaveValue("");
  await expect(page.getByPlaceholder("6자 이상")).toHaveValue("");
  await expect(page.getByPlaceholder("비밀번호 다시 입력")).toHaveValue("");
  await expect(page.getByPlaceholder("본인만 알아볼 수 있는 힌트")).toHaveValue("");
  await expect(page.getByRole("checkbox", { name: /필수.*이용약관/ })).not.toBeChecked();
  await expect(page.getByRole("checkbox", { name: /필수.*개인정보 수집/ })).not.toBeChecked();
  await expect(page.getByRole("checkbox", { name: /전화번호 공개/ })).not.toBeChecked();
}

const draftKeyExists = (page: import("@playwright/test").Page) =>
  page.evaluate((k) => sessionStorage.getItem(k) !== null || localStorage.getItem(k) !== null, DRAFT_KEY);

test("가입 입력은 저장되지 않고 약관 이동·새로고침·재진입 시 초기화", async ({ page }) => {
  await prepareAppPage(page);
  await page.goto("/signup");
  await fillSome(page);
  expect(await draftKeyExists(page)).toBe(false);

  for (const tab of ["service", "ads", "disclaimer", "privacy"]) {
    await page.goto(`/terms?from=signup&tab=${tab}`);
    await page.goBack();
    await expectEmptyForm(page);
    await page.goForward();
    await page.goBack();
    await expectEmptyForm(page);
    await fillSome(page);
  }

  await fillSome(page);
  await page.reload();
  await expectEmptyForm(page);

  await fillSome(page);
  await page.goto("/login");
  await page.goto("/signup");
  await expectEmptyForm(page);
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
  await expectEmptyForm(page);
  expect(await draftKeyExists(page)).toBe(false);
});

const PHONE = "010-1234-5678";

async function mockCheckUsername(page: import("@playwright/test").Page, delayMs = 0) {
  await page.route("**/api/auth/check-username", async (route) => {
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
    const { username } = JSON.parse(route.request().postData() ?? "{}");
    await route.fulfill({
      json: { available: true, username, message: "사용 가능한 아이디입니다." },
    });
  });
}

async function fillFullForm(page: import("@playwright/test").Page) {
  await fillSome(page);
  await page.getByPlaceholder("010-1234-5678").fill(PHONE);
  await page.getByRole("checkbox", { name: "전체 동의" }).check();
  await page.getByRole("button", { name: "중복확인" }).click();
  await expect(page.getByText("사용 가능한 아이디")).toBeVisible();
}

async function expectFullyReset(page: import("@playwright/test").Page) {
  await expectEmptyForm(page);
  await expect(page.getByPlaceholder("010-1234-5678")).toHaveValue("");
  await expect(page.getByRole("checkbox", { name: "전체 동의" })).not.toBeChecked();
  await expect(page.getByText("사용 가능한 아이디")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "가입하고 시작하기" })).toBeEnabled();
}

test("전화번호·전체 동의·중복확인까지 약관 복귀·재진입 시 모두 초기화", async ({ page }) => {
  await prepareAppPage(page);
  await mockCheckUsername(page);
  await page.goto("/signup");
  await fillFullForm(page);
  await page.getByRole("link", { name: "개인정보 안내 보기" }).click();
  await expect(page).toHaveURL(/\/terms\?from=signup&tab=privacy/);
  await page.goBack();
  await expectFullyReset(page);

  await fillFullForm(page);
  await page.goto("/login");
  await page.goto("/signup");
  await expectFullyReset(page);
});

test("같은 화면에서는 안내 토글·가입 실패 후 입력 유지, 성공 시 로그인 이동", async ({ page }) => {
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
  await fillFullForm(page);
  await page.getByRole("button", { name: "전화번호 공개 안내 보기" }).click();
  await expect(page.getByPlaceholder("영문·숫자 4자 이상")).toHaveValue("draftcheck1");
  await page.getByRole("button", { name: "가입하고 시작하기" }).click();
  await expect(page.getByText("모의 가입 실패")).toBeVisible();
  await expect(page.getByPlaceholder("영문·숫자 4자 이상")).toHaveValue("draftcheck1");
  await expect(page.getByPlaceholder("6자 이상")).toHaveValue("draftpass1");
  await expect(page.getByRole("checkbox", { name: "전체 동의" })).toBeChecked();
  await page.getByRole("button", { name: "가입하고 시작하기" }).click();
  await expect(page).toHaveURL(/\/login/);
});

test("필수 검증: 빈 폼 제출 시 경고 표시", async ({ page }) => {
  await prepareAppPage(page);
  await page.goto("/signup");
  await page.getByRole("button", { name: "가입하고 시작하기" }).click();
  await expect(page.getByRole("button", { name: "확인" }).first()).toBeVisible({ timeout: 5_000 });
});
