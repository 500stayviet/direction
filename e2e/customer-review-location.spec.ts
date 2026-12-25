import { expect, test, type Page } from "@playwright/test";
import {
  getAppAuth,
  loginViaUi,
  prepareAppPage,
  purgeE2eUser,
  requireE2eBackendEnv,
  signupViaUi,
  uniqueUser,
} from "./helpers";

// 고객 등록 최종 확인 화면의 희망 지역 행이 상세와 같은 '강동구 · 천호동' 형식인지 실제 화면에서 확인한다.
// 라벨 계산 단위 검증은 src/lib/registrationFlow.test.ts 에 있다.
const next = (page: Page) => page.getByRole("button", { name: "다음", exact: true }).last();

test("고객 등록 최종 확인: 희망 지역이 '구 · 동' 형식으로 보이고 수정 후 같은 내용으로 돌아온다", async ({ page }) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("reviewloc");
  let userId: string | undefined;
  try {
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    userId = (await getAppAuth(page))?.user?.id;
    await prepareAppPage(page);

    await page.goto("/customers/new");
    await page.getByRole("button", { name: /^직접 입력/ }).click();
    await page.getByRole("button", { name: "전세", exact: true }).click();
    await page.getByRole("button", { name: "원룸", exact: true }).click();

    // 평형
    await page.getByLabel("평형 평", { exact: true }).click();
    await page.locator('input[aria-label="평형 평"]').fill("13");
    await page.keyboard.press("Tab");
    await next(page).click();

    // 보증금(만원)
    await page.getByPlaceholder("예) 1억 → 10000").first().fill("18300");
    await page.keyboard.press("Tab");
    await next(page).click();

    // 선호 지역: 강동구 천호동
    await page.getByRole("button", { name: /선호\s*지역\s*선택/ }).click();
    await page.getByRole("button", { name: "강동구" }).first().click();
    await page.getByRole("button", { name: "천호동" }).first().click();
    await page.getByRole("button", { name: /선택\s*완료/ }).click();

    // 입주 희망일: 단일 날짜(다음 달 두 번 넘겨 17일)
    await expect(page.getByText("입주 희망일은요?")).toBeVisible();
    await page.locator("label").filter({ hasText: "단일" }).last().click();
    await page.getByText("단일 날짜 선택", { exact: false }).last().click();
    await page.getByRole("button", { name: /다음\s*달/ }).click();
    await page.getByRole("button", { name: /다음\s*달/ }).click();
    await page.getByRole("button", { name: /^17(일)?$/ }).first().click();
    await page.getByRole("button", { name: "선택하기" }).click();

    // '필요' 선택 단계는 마지막 버튼을 눌러 자동 진행
    for (let i = 0; i < 5; i += 1) {
      await page.getByRole("button", { name: /필요/ }).last().click();
    }
    await page.getByRole("button", { name: "에어컨" }).first().click();
    await page.getByRole("button", { name: "냉장고" }).first().click();
    await next(page).click();

    // 연락처
    await page.getByPlaceholder("예) 홍길동").fill("홍길동");
    await page.getByPlaceholder("예) 010-1234-5678").fill("010-1234-5678");
    await next(page).click();

    // 메모
    await page.locator("textarea").last().fill("희망 지역 확인 메모");
    await page.getByRole("button", { name: "입력 내용 확인" }).click();

    await expect(page.getByRole("heading", { name: "입력 내용 확인" })).toBeVisible({ timeout: 20_000 });
    const location = page.locator('[data-review-row="location"]');
    await expect(location).toContainText(/강동구\s*·\s*천호동/);

    // 행을 눌러 수정 단계로 갔다가 취소하면 같은 행으로 돌아오고 값이 유지된다.
    await location.click();
    await expect(page.getByRole("button", { name: "수정 완료" })).toBeVisible();
    await page.getByRole("button", { name: "취소", exact: true }).click();
    await expect(page.getByRole("heading", { name: "입력 내용 확인" })).toBeVisible();
    await expect(location).toContainText(/강동구\s*·\s*천호동/);
    await expect(page.getByText("희망 지역 확인 메모")).toBeVisible();
  } finally {
    await purgeE2eUser(userId);
  }
});

test("고객 등록 최종 확인: 희망 옵션을 무관으로 답하면 미입력이 아니라 무관으로 보인다", async ({ page }) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("reviewopt");
  let userId: string | undefined;
  try {
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    userId = (await getAppAuth(page))?.user?.id;
    await prepareAppPage(page);

    await page.goto("/customers/new");
    await page.getByRole("button", { name: /^직접 입력/ }).click();
    await page.getByRole("button", { name: "전세", exact: true }).click();
    await page.getByRole("button", { name: "원룸", exact: true }).click();

    await page.getByLabel("평형 평", { exact: true }).click();
    await page.locator('input[aria-label="평형 평"]').fill("13");
    await page.keyboard.press("Tab");
    await next(page).click();

    await page.getByPlaceholder("예) 1억 → 10000").first().fill("18300");
    await page.keyboard.press("Tab");
    await next(page).click();

    await page.getByRole("button", { name: /선호\s*지역\s*선택/ }).click();
    await page.getByRole("button", { name: "강동구" }).first().click();
    await page.getByRole("button", { name: "천호동" }).first().click();
    await page.getByRole("button", { name: /선택\s*완료/ }).click();

    await expect(page.getByText("입주 희망일은요?")).toBeVisible();
    await page.locator("label").filter({ hasText: "단일" }).last().click();
    await page.getByText("단일 날짜 선택", { exact: false }).last().click();
    await page.getByRole("button", { name: /다음\s*달/ }).click();
    await page.getByRole("button", { name: /다음\s*달/ }).click();
    await page.getByRole("button", { name: /^17(일)?$/ }).first().click();
    await page.getByRole("button", { name: "선택하기" }).click();

    // 대출·보증보험·주차·엘리베이터는 필요, 희망 옵션만 무관
    for (let i = 0; i < 4; i += 1) {
      await page.getByRole("button", { name: /필요/ }).last().click();
    }
    await page.getByRole("button", { name: "무관", exact: true }).last().click();
    // 자동으로 넘어가지 않은 경우에만 다음을 누른다(칸이 뜨기 전에 한 번 더 누르면 필수 안내가 뜬다).
    await page.getByPlaceholder("예) 홍길동").waitFor({ timeout: 3_000 }).catch(() => next(page).click());

    await page.getByPlaceholder("예) 홍길동").fill("홍길동");
    await page.getByPlaceholder("예) 010-1234-5678").fill("010-1234-5678");
    await next(page).click();

    await page.locator("textarea").last().fill("옵션 무관 확인 메모");
    await page.getByRole("button", { name: "입력 내용 확인" }).click();

    await expect(page.getByRole("heading", { name: "입력 내용 확인" })).toBeVisible({ timeout: 20_000 });
    const options = page.locator('[data-review-row="options"]');
    await expect(options).toContainText("무관");
    await expect(options).not.toContainText("미입력");
  } finally {
    await purgeE2eUser(userId);
  }
});
