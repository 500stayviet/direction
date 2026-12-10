import { expect, test, type Page } from "@playwright/test";
import { prepareAppPage, proceedSignupConsent } from "./helpers";

const PHONE = "010-1234-5678";
const TERMS_TABS = ["service", "ads", "disclaimer", "privacy"] as const;

const all = (p: Page) => p.getByRole("checkbox", { name: "전체 동의" });
const terms = (p: Page) => p.getByRole("checkbox", { name: /필수.*이용약관/ });
const privacy = (p: Page) => p.getByRole("checkbox", { name: /필수.*개인정보 수집/ });
const contact = (p: Page) => p.getByRole("checkbox", { name: /선택.*전화번호 공개/ });

async function openTermsLink(page: Page, tab: (typeof TERMS_TABS)[number]) {
  if (tab === "privacy") {
    await page.getByRole("link", { name: "개인정보 안내 보기" }).click();
  } else {
    const expanded = await page
      .getByRole("button", { name: "이용약관 · 광고 · 면책 안내 보기" })
      .getAttribute("aria-expanded");
    if (expanded !== "true") {
      await page.getByRole("button", { name: "이용약관 · 광고 · 면책 안내 보기" }).click();
    }
    const label = { service: "이용약관 보기", ads: "광고 안내 보기", disclaimer: "면책 안내 보기" }[tab];
    await page.getByRole("link", { name: label }).click();
  }
  await expect(page).toHaveURL(new RegExp(`/terms\\?from=signup&tab=${tab}`));
}

async function mockCheckUsername(page: Page) {
  await page.route("**/api/auth/check-username", async (route) => {
    const { username } = JSON.parse(route.request().postData() ?? "{}");
    await route.fulfill({
      json: { available: true, username, message: "사용 가능한 아이디입니다." },
    });
  });
}

test("홈의 가입 링크 → 첫 화면에는 입력 필드가 없고 필수 미동의는 차단", async ({ page }) => {
  await prepareAppPage(page);
  await page.goto("/");
  await page.getByRole("button", { name: "확인", exact: true }).click();
  await page.getByRole("link", { name: "회원가입" }).first().click();
  await expect(page).toHaveURL(/\/signup$/);
  await expect(all(page)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByPlaceholder("영문·숫자 4자 이상")).toHaveCount(0);
  await expect(page.getByPlaceholder("6자 이상")).toHaveCount(0);
  await page.getByRole("button", { name: "다음", exact: true }).click();
  await expect(page.getByText(/필수 약관.*동의해 주세요/)).toBeVisible();
  await expect(page).toHaveURL(/\/signup$/);
});

test("선택 동의를 거부해도 필수만으로 가입 입력 단계로 진행", async ({ page }) => {
  await prepareAppPage(page);
  await page.goto("/signup");
  await proceedSignupConsent(page);
  await expect(contact(page)).toHaveCount(0);
});

for (const tab of TERMS_TABS) {
  test(`약관(${tab}) 보기 → 헤더 복귀 시 체크 유지, 이후 소비`, async ({ page }) => {
    await prepareAppPage(page);
    await page.goto("/signup");
    await all(page).check();
    await openTermsLink(page, tab);
    await page.getByRole("link", { name: "뒤로", exact: true }).click();
    await expect(page).toHaveURL(/\/signup$/);
    await expect(terms(page)).toBeChecked();
    await expect(privacy(page)).toBeChecked();
    await expect(contact(page)).toBeChecked();
    // 복원은 1회 — 새로고침하면 초기화
    await page.reload();
    await expect(terms(page)).not.toBeChecked();
  });

  test(`약관(${tab}) 보기 → 브라우저 뒤로가기 시 체크 유지`, async ({ page }) => {
    await prepareAppPage(page);
    await page.goto("/signup");
    await terms(page).check();
    await openTermsLink(page, tab);
    await page.goBack();
    await expect(page).toHaveURL(/\/signup$/);
    await expect(terms(page)).toBeChecked();
    await expect(privacy(page)).not.toBeChecked();
  });
}

test("약관 직접 진입·다른 경로 경유·새로고침 후에는 동의가 OFF", async ({ page }) => {
  await prepareAppPage(page);
  await page.goto("/signup");
  await all(page).check();
  await openTermsLink(page, "privacy");
  await page.goto("/login");
  await page.goto("/signup");
  await expect(all(page)).not.toBeChecked();
  await expect(terms(page)).not.toBeChecked();

  await page.goto("/terms?from=signup&tab=privacy");
  await page.goto("/signup");
  await expect(terms(page)).not.toBeChecked();
});

test("/signup/input 직접 진입·새로고침·뒤로/앞으로는 동의 단계로 복귀", async ({ page }) => {
  await prepareAppPage(page);
  await page.goto("/signup/input");
  await expect(page).toHaveURL(/\/signup$/);
  await expect(page.getByPlaceholder("영문·숫자 4자 이상")).toHaveCount(0);

  await proceedSignupConsent(page);
  await page.reload();
  await expect(page).toHaveURL(/\/signup$/);
  await expect(terms(page)).not.toBeChecked();

  await proceedSignupConsent(page);
  await page.goBack();
  await expect(page).toHaveURL(/\/signup$/);
  await expect(terms(page)).not.toBeChecked();
  await page.goForward();
  await expect(page).toHaveURL(/\/signup$/);
  await expect(page.getByPlaceholder("영문·숫자 4자 이상")).toHaveCount(0);
});

test("공개 동의 payload: 1단계 한 번만 선택, 최종 번호가 유효할 때만 true", async ({ page }) => {
  await prepareAppPage(page);
  await mockCheckUsername(page);
  const bodies: Record<string, unknown>[] = [];
  await page.route("**/api/auth/register", async (route) => {
    bodies.push(JSON.parse(route.request().postData() ?? "{}"));
    await route.fulfill({
      json: { ok: true, publicContactConsent: false, user: { id: "m", username: "u", name: "n" } },
    });
  });

  const run = async (opts: { intent: boolean; phone?: string; finalPhone?: string }) => {
    await page.goto("/signup");
    await terms(page).check();
    await privacy(page).check();
    if (opts.intent) await contact(page).check();
    await page.getByRole("button", { name: "다음", exact: true }).click();
    // 입력 단계에는 공개 동의 체크가 없다
    await expect(page.getByRole("checkbox", { name: /전화번호 공개/ })).toHaveCount(0);
    await page.getByPlaceholder("영문·숫자 4자 이상").fill("consentuser1");
    await page.getByRole("button", { name: "중복확인" }).click();
    await expect(page.getByText("사용 가능한 아이디")).toBeVisible();
    await page.getByPlaceholder("6자 이상").fill("consentpass1");
    await page.getByPlaceholder("비밀번호 다시 입력").fill("consentpass1");
    await page.getByPlaceholder("본인만 알아볼 수 있는 힌트").fill("hint");
    if (opts.phone) await page.getByPlaceholder(PHONE).fill(opts.phone);
    if (opts.finalPhone !== undefined) await page.getByPlaceholder(PHONE).fill(opts.finalPhone);
    await page.getByRole("button", { name: "가입하고 시작하기" }).click();
    await expect(page).toHaveURL(/\/login/);
  };

  await run({ intent: true, phone: "01000000000" }); // 선택+정상 번호 → true
  await run({ intent: false, phone: "01000000000" }); // 미선택+번호 → false
  await run({ intent: true }); // 선택+번호 없음 → false
  await run({ intent: true, phone: "0100" }); // 선택+미달 번호 → false
  await run({ intent: true, phone: "01000000000", finalPhone: "01099998888" }); // 번호 수정 → 최종 번호
  await run({ intent: true, phone: "01000000000", finalPhone: "" }); // 번호 삭제 → false
  expect(bodies).toHaveLength(6);
  expect(bodies.map((b) => b.publicContactConsent === true)).toEqual([true, false, false, false, true, false]);
  expect(bodies[0].phone).toBe("010-0000-0000");
  expect(String(bodies[4].phone).replace(/\D/g, "")).toBe("01099998888");
});

test("동의 화면 보기: 목적·대상·항목·기간·거부·회수 불가 안내", async ({ page }) => {
  await prepareAppPage(page);
  await page.goto("/signup");
  await expect(all(page)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/다음 화면에서 입력하는 가입 전화번호에 적용돼요/)).toBeVisible();
  await page.getByRole("button", { name: "전화번호 공개 안내 보기" }).click();
  for (const re of [/목적·대상/, /제공 항목/, /기간·철회/, /동의하지 않아도 가입·채팅/, /회수하는 것은 보장할 수 없어요/]) {
    await expect(page.getByText(re)).toBeVisible();
  }
});

for (const width of [320, 430]) {
  test(`${width}px: 동의 화면 가로 넘침 없음, 다음 버튼 노출`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await prepareAppPage(page);
    await page.goto("/signup");
    await expect(all(page)).toBeVisible({ timeout: 30_000 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflow).toBe(false);
    await expect(page.getByRole("button", { name: "다음", exact: true })).toBeInViewport();
  });
}

test("약관 하단 회원가입은 새 시작, 제3자 안내 링크 왕복 유지, 로그인 링크", async ({ page }) => {
  await prepareAppPage(page);
  await page.goto("/signup");
  await all(page).check();
  await page.getByRole("button", { name: "전화번호 공개 안내 보기" }).click();
  await page.getByRole("link", { name: "제3자 제공 안내 보기" }).click();
  await expect(page).toHaveURL(/\/terms\?from=signup&tab=privacy/);
  await page.getByRole("link", { name: "뒤로", exact: true }).click();
  await expect(terms(page)).toBeChecked();

  await openTermsLink(page, "privacy");
  await page.getByRole("link", { name: "회원가입", exact: true }).click();
  await expect(page).toHaveURL(/\/signup$/);
  await expect(terms(page)).not.toBeChecked();

  await page.goto("/login");
  await page.getByRole("link", { name: /회원가입/ }).first().click();
  await expect(page).toHaveURL(/\/signup$/);
  await expect(terms(page)).not.toBeChecked();
});

test("새 탭에서 입력 URL 직접 접근은 동의 단계로 이동", async ({ page, context }) => {
  await prepareAppPage(page);
  await page.goto("/signup");
  await proceedSignupConsent(page);
  const tab = await context.newPage();
  await prepareAppPage(tab);
  await tab.goto("/signup/input");
  await expect(tab).toHaveURL(/\/signup$/);
  await expect(tab.getByPlaceholder("영문·숫자 4자 이상")).toHaveCount(0);
});

test("비로그인 홈 안내: 확인 버튼 하나, 같은 세션 재방문·새로고침 미표시, 새 세션 재표시, 영구 숨김 키 무영향", async ({ page, browser }) => {
  await prepareAppPage(page);
  // 예전 영구 숨김 키가 있어도 더 이상 영향을 주지 않는다
  await page.addInitScript(() => {
    try {
      localStorage.setItem("realty_home_free_notice_hide", "1");
    } catch {
      /* ignore */
    }
  });
  await page.goto("/");
  const notice = page.getByText("서비스를 이용할 수 있습니다.");
  await expect(notice).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "다시 보이지 않기" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "확인", exact: true })).toHaveCount(1);
  await page.getByRole("button", { name: "확인", exact: true }).click();
  await expect(notice).toBeHidden();
  await page.reload();
  await page.waitForTimeout(1500);
  await expect(notice).toBeHidden();
  await page.goto("/login");
  await page.goto("/");
  await page.waitForTimeout(1500);
  await expect(notice).toBeHidden();

  const ctx = await browser.newContext();
  const fresh = await ctx.newPage();
  await prepareAppPage(fresh);
  await fresh.goto("/");
  await expect(fresh.getByText("서비스를 이용할 수 있습니다.")).toBeVisible({ timeout: 30_000 });
  await ctx.close();
});

for (const width of [320, 430]) {
  test(`${width}px: 다음 버튼은 동의 카드 바로 아래(고정 아님)이며 펼침에 따라 이동`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await prepareAppPage(page);
    await page.goto("/signup");
    await expect(all(page)).toBeVisible({ timeout: 30_000 });
    const next = page.getByRole("button", { name: "다음", exact: true });
    const pos = await next.evaluate((el) => getComputedStyle(el.parentElement as HTMLElement).position);
    expect(pos).not.toBe("fixed");
    const before = (await next.boundingBox())!;
    const cardBottom = (await page.getByRole("checkbox", { name: /선택.*전화번호 공개/ }).boundingBox())!;
    expect(before.y).toBeGreaterThan(cardBottom.y);
    await page.getByRole("button", { name: "전화번호 공개 안내 보기" }).click();
    const after = (await next.boundingBox())!;
    expect(after.y).toBeGreaterThan(before.y);
    await page.getByRole("button", { name: "전화번호 공개 안내 보기" }).click();
    const back = (await next.boundingBox())!;
    expect(Math.abs(back.y - before.y)).toBeLessThan(2);
    await terms(page).check();
    await privacy(page).check();
    await next.click();
    await expect(page).toHaveURL(/\/signup\/input/);
  });
}
