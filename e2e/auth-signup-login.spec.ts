import { expect, test } from "@playwright/test";
import {
  dismissDeadlineModalIfShown,
  fillLoginForm,
  loginViaUi,
  prepareAppPage,
  signupViaUi,
  uniqueUser,
} from "./helpers";

test("회원가입 → 로그인 → 홈", async ({ page }) => {
  const user = uniqueUser("auth");
  await signupViaUi(page, user);
  await loginViaUi(page, user);
  await expect(
    page.getByRole("heading", { name: new RegExp(`${user.name}님`) })
  ).toBeVisible();
  await expect(page.getByText(/공인중개사사무소/)).toBeVisible();
});

test("로그인 후 기능 소개 모달 · 닫기/일주일간 보지 않기", async ({ page }) => {
  const user = uniqueUser("intro");
  await signupViaUi(page, user);
  await prepareAppPage(page);
  await page.goto("/login");
  await expect(page.getByPlaceholder("아이디를 입력하세요")).toBeVisible({
    timeout: 30_000,
  });
  await fillLoginForm(page, user);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(page).toHaveURL(/\/(\?|$)/);

  const introHeading = page.getByRole("heading", {
    name: "이런 기능을 쓸 수 있어요",
  });
  await expect(introHeading).toBeVisible({ timeout: 10_000 });

  await page.locator("button").filter({ hasText: /^닫기$/ }).click();
  await expect(introHeading).toBeHidden({ timeout: 5_000 });
  // 기능 소개를 닫은 뒤 계약 데드라인 모달이 있으면 닫는다
  await dismissDeadlineModalIfShown(page, 5000);

  await page.locator("nav a[href='/customers']").click();
  await expect(page).toHaveURL(/\/customers/);
  await page.getByRole("link", { name: "홈", exact: true }).click();
  await expect(introHeading).toBeVisible({ timeout: 10_000 });

  await page
    .locator("button")
    .filter({ hasText: /^일주일간 보지 않기$/ })
    .click();
  await expect(introHeading).toBeHidden({ timeout: 5_000 });

  await page.goto("/customers");
  await page.goto("/");
  await expect(introHeading).toBeHidden({ timeout: 3_000 });
});

test("회원가입 약관 미동의 시 안내 모달", async ({ page }) => {
  await prepareAppPage(page);
  await page.goto("/signup");
  await expect(page.getByPlaceholder("영문·숫자 4자 이상")).toBeVisible({
    timeout: 30_000,
  });
  await page.getByPlaceholder("영문·숫자 4자 이상").fill("testconsent");
  await page.getByPlaceholder("6자 이상").fill("test1234");
  await page.getByPlaceholder("비밀번호 다시 입력").fill("test1234");
  await page.getByPlaceholder("본인만 알아볼 수 있는 힌트").fill("test hint");
  await page.getByRole("button", { name: "가입하고 시작하기" }).click();
  await expect(page.getByText("약관 동의는 필수입니다.")).toBeVisible({
    timeout: 5_000,
  });
  await page.getByRole("button", { name: "확인", exact: true }).click();
});

test("회원가입 필수칸 미입력 시 라벨 옆 필수 입력", async ({ page }) => {
  await prepareAppPage(page);
  await page.goto("/signup");
  await expect(page.getByPlaceholder("영문·숫자 4자 이상")).toBeVisible({
    timeout: 30_000,
  });
  await page.getByRole("checkbox", { name: /필수.*이용약관/ }).check();
  await page.getByRole("checkbox", { name: /필수.*개인정보 수집/ }).check();
  await page.getByRole("button", { name: "가입하고 시작하기" }).click();
  await expect(page.getByText("필수 입력").first()).toBeVisible({
    timeout: 5_000,
  });
  await expect(page.getByText("미입력")).toHaveCount(0);
});

test("회원가입 하단 개별 동의 및 전체 동의", async ({ page }) => {
  await prepareAppPage(page);
  await page.goto("/signup");
  const all = page.getByRole("checkbox", { name: "전체 동의" });
  const terms = page.getByRole("checkbox", { name: /필수.*이용약관/ });
  const privacy = page.getByRole("checkbox", { name: /필수.*개인정보 수집/ });
  const contact = page.getByRole("checkbox", { name: /선택.*전화번호 공개/ });
  await expect(all).not.toBeChecked();
  await expect(contact).toBeEnabled();
  const contactDetails = page.getByRole("button", { name: "전화번호 공개 안내 보기" });
  await expect(contactDetails).toHaveAttribute("aria-expanded", "false");
  await contactDetails.click();
  await expect(page.getByText(/공개하지 않아도 채팅은 쓸 수 있어요/)).toBeVisible();
  await expect(contact).not.toBeChecked();
  await contactDetails.click();
  await expect(page.getByText(/공개하지 않아도 채팅은 쓸 수 있어요/)).toHaveCount(0);
  await all.check();
  await expect(terms).toBeChecked();
  await expect(privacy).toBeChecked();
  await expect(contact).toBeChecked();
  await expect(page.getByText("공개할 전화번호를 입력하거나 동의를 해제해 주세요.")).toBeVisible();
  await privacy.uncheck();
  await expect(all).not.toBeChecked();
  await expect(terms).toBeChecked();
  const phone = page.getByPlaceholder("010-1234-5678");
  await phone.fill("01000000000");
  await expect(contact).toBeEnabled();
  await expect(contact).toBeChecked();
  await all.check();
  await expect(contact).toBeChecked();
  await phone.fill("01000000001");
  await expect(contact).not.toBeChecked();
  await expect(all).not.toBeChecked();
  await expect(privacy).toBeChecked();
});
