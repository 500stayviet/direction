import { expect, test, type Page } from "@playwright/test";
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

/** 첫 말하기만 직접 누르고, 최종 인식마다 다음 질문이 열리며 계속 듣는 흐름으로 연락처까지 간다 */
async function enterLandSaleUntilContact(page: Page) {
  const primary = page.getByTestId("intake-talk-primary");
  const answers = [
    ["deal", "dealType", "매매", /매매$/],
    // 토지는 유형 → 지목 → 면적을 각각 열린 질문에서 말한다
    ["type", "roomType", "토지", /토지/],
    ["type", "landCategory", "대", /대/],
    ["type", "landArea", "100평", /100/],
    ["money", "money", "3억", /3억|30,?000/],
    ["address", "location", "강동구 성내동 111-1", /성내동 111-1/],
  ] as const;
  await expect(page.getByTestId("intake-talk-card-deal")).toBeVisible();
  await expect(primary).toHaveText("말하기");
  await primary.click();
  await expect(primary).toHaveText("정지");
  for (const [card, row, phrase, value] of answers) {
    await expect(page.getByTestId(`intake-talk-card-${card}`)).toHaveAttribute(
      "data-active",
      "true"
    );
    await expect(page.getByTestId(`intake-talk-row-${row}`)).toHaveAttribute(
      "aria-current",
      "step"
    );
    await emitTalkStep(page, phrase);
    await expect(page.getByTestId(`intake-talk-row-${row}`)).toContainText(value);
  }
  await expect(page.getByTestId("intake-talk-card-contact")).toHaveAttribute(
    "data-active",
    "true"
  );
  await expect(primary).toHaveText("정지");
}

test("매물 대화 입력: 최종 인식마다 다음 질문이 열리고 답은 위에 작게 모이며 수동 이동은 마이크를 즉시 끈다", async ({
  page,
}) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("talkdel");
  let userId: string | undefined;
  try {
    await prepareIntakeE2ePage(page);
    await signupViaUi(page, user);
    await loginViaUi(page, user);

    const auth = await getAppAuth(page);
    userId = auth?.user?.id;

    await page.goto("/properties/new");
    await page.getByRole("button", { name: "대화로 입력" }).click();
    await allowDeviceConsentIfShown(page);

    // 첫 질문은 거래종류. 열려도 자동으로 듣지 않고, 말하기를 눌러야 시작한다
    await expect(page.getByTestId("intake-talk-card-deal")).toBeVisible();
    await expect(page.getByTestId("intake-talk-card-contact")).toHaveCount(0);
    const primary = page.getByTestId("intake-talk-primary");
    await expect(primary).toHaveText("말하기");
    await primary.click();
    await expect(primary).toHaveText("정지");

    // 최종 인식으로 거래종류가 완성되면 다음 질문으로 바뀌고 답은 위에 작게 남으며 계속 듣는다
    await emitTalkStep(page, "매매");
    await expect(page.getByTestId("intake-talk-row-dealType")).toContainText("매매");
    await expect(page.getByTestId("intake-talk-card-type")).toHaveAttribute("data-active", "true");
    await expect(page.getByTestId("intake-talk-card-deal")).toHaveCount(0);
    await expect(page.getByTestId("intake-talk-answers")).toContainText("매매");
    await expect(primary).toHaveText("정지");

    // 수동 다음은 듣기를 즉시 끄고 질문을 한 번만 더 연다
    await page.getByTestId("intake-talk-next").click();
    await expect(page.getByTestId("intake-talk-card-money")).toHaveAttribute("data-active", "true");
    await expect(primary).toHaveText("말하기");
    await expect(page.getByTestId("intake-talk-card-state-type")).toHaveText("입력 필요");

    // 이전으로 돌아오면 입력된 값이 남고, 늦은 인식 이벤트는 다른 행에 값을 쓰지 않는다
    await page.getByTestId("intake-talk-prev").click();
    await page.getByTestId("intake-talk-prev").click();
    await expect(page.getByTestId("intake-talk-card-deal")).toHaveAttribute("data-active", "true");
    await expect(page.getByTestId("intake-talk-row-dealType")).toContainText("매매");
    await expect(primary).toHaveText("다시 말하기");
    await emitTalkStep(page, "월세");
    await page.waitForTimeout(300);
    await expect(page.getByTestId("intake-talk-row-dealType")).toContainText("매매");
    await expect(page.getByTestId("intake-talk-row-dealType")).not.toContainText("월세");
    await expect(primary).toHaveText("다시 말하기");
  } finally {
    await purgeE2eUser(userId);
  }
});

test("매물 대화 입력: 연락처는 역할부터 고르고 첫 번호 뒤 나머지 역할은 건너뛸 수 있다(매매는 임차인 선택)", async ({
  page,
}) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("talkcontact");
  let userId: string | undefined;
  try {
    await prepareIntakeE2ePage(page);
    await signupViaUi(page, user);
    await loginViaUi(page, user);

    const auth = await getAppAuth(page);
    userId = auth?.user?.id;

    await page.goto("/properties/new");
    await page.getByRole("button", { name: "대화로 입력" }).click();
    await allowDeviceConsentIfShown(page);

    await enterLandSaleUntilContact(page);

    const primary = page.getByTestId("intake-talk-primary");
    const sellerRow = page.getByTestId("intake-talk-row-landlordPhone");
    const tenantRow = page.getByTestId("intake-talk-row-tenantPhone");
    const next = page.getByTestId("intake-talk-next");
    const roleQuestion = page.getByTestId("intake-talk-contact-role");
    await expect(roleQuestion.getByRole("button", { name: "매도인", exact: true })).toBeVisible();
    await expect(roleQuestion.getByRole("button", { name: "임차인", exact: true })).toBeVisible();
    await expect(sellerRow).toHaveCount(0);
    await expect(tenantRow).toHaveCount(0);

    // 숫자만으로는 최초 역할을 추정하지 않는다
    await emitTalkStep(page, "010-3333-4444");
    await expect(page.getByTestId("intake-talk-notice")).toBeVisible();
    await expect(sellerRow).toHaveCount(0);
    await expect(tenantRow).toHaveCount(0);

    // 역할을 선택하면 그 역할의 번호 질문만 열리고 계속 듣는다.
    await roleQuestion.getByRole("button", { name: "매도인", exact: true }).click();
    await expect(sellerRow).toHaveAttribute("aria-current", "step");
    await expect(sellerRow).toContainText("예)");
    await expect(tenantRow).toHaveCount(0);
    await expect(primary).toHaveText("정지");
    await emitTalkStep(page, "010-3333-4444");
    await expect(sellerRow).toContainText("010-3333-4444");

    // 첫 번호가 끝나면 나머지 역할이 열리고 수동 이동은 듣기를 멈춘다.
    await expect(tenantRow).toBeVisible();
    await expect(tenantRow).toHaveAttribute("aria-current", "step");
    await expect(primary).toHaveText("정지");

    await expect(next).toHaveText(/다음/);
    await next.click();
    await expect(page.getByTestId("intake-talk-card-memo")).toHaveAttribute("data-active", "true");
    await expect(primary).toHaveText("말하기");
    // 받은 번호만 위에 남고, 비워 둔 두 번째 역할은 이전으로 돌아가면 다시 물어본다
    await expect(sellerRow).toContainText("010-3333-4444");
    await expect(tenantRow).toHaveCount(0);
    await page.getByTestId("intake-talk-prev").click();
    await expect(tenantRow).toHaveAttribute("aria-current", "step");
    await expect(sellerRow).toContainText("010-3333-4444");
    await page.getByTestId("intake-talk-prev").click();
    await expect(sellerRow).toHaveAttribute("aria-current", "step");
    await expect(sellerRow).toContainText("010-3333-4444");
  } finally {
    await purgeE2eUser(userId);
  }
});

test("매물 대화 입력: 역할 이름만 말하면 그 번호 질문이 열리고 듣기를 유지하며, 다른 역할은 번호 완성 뒤에 열린다", async ({
  page,
}) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("talkrolename");
  let userId: string | undefined;
  try {
    await prepareIntakeE2ePage(page);
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    userId = (await getAppAuth(page))?.user?.id;

    await page.goto("/properties/new");
    await page.getByRole("button", { name: "대화로 입력" }).click();
    await allowDeviceConsentIfShown(page);

    await enterLandSaleUntilContact(page);
    const primary = page.getByTestId("intake-talk-primary");
    const sellerRow = page.getByTestId("intake-talk-row-landlordPhone");
    const tenantRow = page.getByTestId("intake-talk-row-tenantPhone");

    await emitTalkStep(page, "매도인");
    await expect(sellerRow).toHaveAttribute("aria-current", "step");
    await expect(sellerRow).toContainText("예)");
    await expect(tenantRow).toHaveCount(0);
    await expect(primary).toHaveText("정지");

    await emitTalkStep(page, "010-3333-4444");
    await expect(sellerRow).toContainText("010-3333-4444");
    await expect(tenantRow).toBeVisible();
    await expect(tenantRow).toHaveAttribute("aria-current", "step");
    await expect(primary).toHaveText("정지");
    await emitTalkStep(page, "없음");
    await expect(page.getByTestId("intake-talk-card-memo")).toHaveAttribute("data-active", "true");
    await expect(primary).toHaveText("정지");
  } finally {
    await purgeE2eUser(userId);
  }
});

test("매물 대화 입력: 말한 역할의 번호 뒤 나머지 역할은 번호만 말해도 받는다", async ({ page }) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("talkrole");
  let userId: string | undefined;
  try {
    await prepareIntakeE2ePage(page);
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    userId = (await getAppAuth(page))?.user?.id;

    await page.goto("/properties/new");
    await page.getByRole("button", { name: "대화로 입력" }).click();
    await allowDeviceConsentIfShown(page);

    await enterLandSaleUntilContact(page);
    const sellerRow = page.getByTestId("intake-talk-row-landlordPhone");
    const tenantRow = page.getByTestId("intake-talk-row-tenantPhone");

    await emitTalkStep(page, "임차인 010-5555-6666");
    await expect(tenantRow).toContainText("010-5555-6666");
    await expect(sellerRow).toHaveAttribute("aria-current", "step");
    await emitTalkStep(page, "010-3333-4444");
    await expect(sellerRow).toContainText("010-3333-4444");
    await expect(tenantRow).toContainText("010-5555-6666");
    await expect(page.getByTestId("intake-talk-card-memo")).toHaveAttribute("data-active", "true");
  } finally {
    await purgeE2eUser(userId);
  }
});

test("매물 대화 입력: 유효한 번호 한 개가 있어야 확인으로 가고 연락처 행을 수정할 수 있다", async ({
  page,
}) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("talkreview");
  let userId: string | undefined;
  try {
    await prepareIntakeE2ePage(page);
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    userId = (await getAppAuth(page))?.user?.id;

    await page.goto("/properties/new");
    await page.getByRole("button", { name: "대화로 입력" }).click();
    await allowDeviceConsentIfShown(page);

    await enterLandSaleUntilContact(page);
    // 역할을 고르기 전에는 번호 질문을 열지 않는다.
    await expect(page.getByTestId("intake-talk-role-landlordPhone")).toHaveText("매도인");
    await page.getByTestId("intake-talk-next").click();
    await expect(page.getByTestId("intake-talk-card-contact")).toHaveAttribute("data-active", "true");
    await expect(page.getByTestId("intake-talk-notice")).toContainText("역할을 먼저 선택");
    await page.getByTestId("intake-talk-primary").click();
    await emitTalkStep(page, "임차인");
    await expect(page.getByTestId("intake-talk-row-tenantPhone")).toHaveAttribute("aria-current", "step");
    await emitTalkStep(page, "없음");
    await expect(page.getByTestId("intake-talk-row-landlordPhone")).toHaveAttribute("aria-current", "step");
    await emitTalkStep(page, "없음");
    await expect(page.getByTestId("intake-talk-notice")).toContainText("최소 한 명의 전화번호");
    await emitTalkStep(page, "010 9876 5432");
    await expect(page.getByTestId("intake-talk-card-memo")).toHaveAttribute("data-active", "true");
    await expect(page.getByTestId("intake-talk-next")).toBeDisabled();
    await page.getByTestId("intake-talk-primary").click();
    await page.getByTestId("intake-talk-memo-empty-review").click();

    await expect(page.getByRole("heading", { name: "입력 내용 확인" })).toBeVisible({
      timeout: 20_000,
    });
    const contactRow = page.locator('[data-review-row="contact"]');
    await expect(contactRow).toHaveAttribute("data-review-status", "filled");

    // 연락처 행을 눌러 수정 화면을 열고, 수정 완료로 같은 행에 돌아온다
    await contactRow.click();
    await expect(page.getByRole("button", { name: "수정 완료" })).toBeVisible();
    await page.getByRole("button", { name: "수정 완료" }).click();
    await expect(page.getByRole("heading", { name: "입력 내용 확인" })).toBeVisible();
    await expect(contactRow).toBeFocused();
  } finally {
    await purgeE2eUser(userId);
  }
});

test("매물 대화 입력: 앞 질문을 다시 선택하면 대상 값만 비우고 새로 받는다", async ({
  page,
}) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("talkstop");
  let userId: string | undefined;
  try {
    await prepareIntakeE2ePage(page);
    await signupViaUi(page, user);
    await loginViaUi(page, user);

    const auth = await getAppAuth(page);
    userId = auth?.user?.id;

    await page.goto("/properties/new");
    await page.getByRole("button", { name: "대화로 입력" }).click();
    await allowDeviceConsentIfShown(page);

    const primary = page.getByTestId("intake-talk-primary");
    const dealRow = page.getByTestId("intake-talk-row-dealType");

    // 첫 듣기에서 발화 없이 정지하면 '말하기'로 돌아간다
    await primary.click();
    await expect(primary).toHaveText("정지");
    await primary.click();
    await expect(primary).toHaveText("말하기");

    // 말하기 → 거래종류: 최종 인식되면 다음 질문이 열리고 계속 듣는다
    await primary.click();
    await expect(primary).toHaveText("정지");
    await emitTalkStep(page, "전세");
    await expect(dealRow).toContainText("전세");
    await expect(page.getByTestId("intake-talk-card-type")).toHaveAttribute("data-active", "true");
    await expect(primary).toHaveText("정지");

    // 거래종류 행을 다시 누르면 즉시 정지하고 해당 답을 비운다
    await dealRow.click();
    await expect(primary).toHaveText("다시 말하기");
    await expect(dealRow).toContainText("예)");

    // 다시 말하기: 선택한 질문의 새 답을 받는다
    await primary.click();
    await expect(primary).toHaveText("정지");
    // 비워진 칸은 예시 문구로 돌아간다
    await expect(dealRow).toContainText("예)");
    await emitTalkStep(page, "월세");
    await expect(dealRow).toContainText("월세");
    await expect(dealRow).not.toContainText("전세");
  } finally {
    await purgeE2eUser(userId);
  }
});

test("매물 대화 입력: 전세·월세는 금액 다음에 관리비를 묻고, 첫 번호를 받는 동안 다른 역할로 바꿀 수 있다", async ({
  page,
}) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("talkfee");
  let userId: string | undefined;
  try {
    await prepareIntakeE2ePage(page, true);
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    userId = (await getAppAuth(page))?.user?.id;

    await page.goto("/properties/new");
    await page.getByRole("button", { name: "대화로 입력" }).click();
    await allowDeviceConsentIfShown(page);
    const next = page.getByTestId("intake-talk-next");
    const row = (key: string) => page.getByTestId(`intake-talk-row-${key}`);
    const say = async (key: string, text: string) => {
      await expect(row(key)).toHaveAttribute("aria-current", "step");
      await emitTalkStep(page, text);
    };
    await page.getByTestId("intake-talk-primary").click();
    await say("dealType", "전세");
    await say("roomType", "아파트");
    await say("roomBath", "방 3개 화장실 2개");
    await say("usableArea", "32평");
    await say("money", "보증금 4억");
    await expect(page.getByRole("heading", { name: "관리비는 얼마인가요?" })).toBeVisible();
    await say("maintenance", "15만원");
    await expect(row("maintenance")).toHaveText("관리비 15만원");
    await expect(row("location")).toHaveAttribute("aria-current", "step");
    await expect(page.getByTestId("intake-talk-card-state-money")).toHaveCount(0);

    // 답을 눌러 그 답만 다시 말한다
    await row("maintenance").click();
    await expect(row("maintenance")).toContainText("예)");
    await expect(row("money")).toContainText("4억");
    await page.getByTestId("intake-talk-primary").click();
    await say("maintenance", "없음");
    await expect(row("maintenance")).toHaveText("관리비 없음");

    await say("location", "강동구 둔촌동 123-4");
    await say("restAddress", "103동 802호");
    await say("dates", "1월 12일부터 1월 19일까지");
    await say("loan", "가능");
    await say("insurance", "가능");
    await say("parking", "가능");
    await say("options", "에어컨 세탁기");

    await page.getByTestId("intake-talk-role-tenantPhone").click();
    await expect(row("tenantPhone")).toHaveAttribute("aria-current", "step");
    const change = page.getByTestId("intake-talk-role-switch");
    await expect(change).toHaveText("임대인으로 변경");
    await change.click();
    await expect(row("landlordPhone")).toHaveAttribute("aria-current", "step");
    await expect(change).toHaveText("임차인으로 변경");
    // 바꾸기는 건너뛰기가 아니라서 임차인 번호도 이어서 물어본다
    await next.click();
    await expect(row("tenantPhone")).toHaveAttribute("aria-current", "step");
    await next.click();
    await expect(page.getByTestId("intake-talk-notice")).toContainText("임차인과 임대인 중 최소 한 명의 전화번호는 입력해야 합니다.");
    await change.click();
    await expect(page.getByTestId("intake-talk-notice")).toBeVisible();
    await page.getByTestId("intake-talk-primary").click();
    await emitTalkStep(page, "010 0000 1234");
    await expect(row("landlordPhone")).toContainText("010-0000-1234");
    await expect(page.getByTestId("intake-talk-notice")).toHaveCount(0);
    // 첫 번호를 받으면 나머지 역할을 한 번 물어보고, 다음으로 건너뛴다
    await expect(row("tenantPhone")).toHaveAttribute("aria-current", "step");
    await next.click();
    await expect(page.getByTestId("intake-talk-card-memo")).toHaveAttribute("data-active", "true");
    await page.getByTestId("intake-talk-primary").click();
    await emitTalkStep(page, "남향이고 조용합니다");
    await page.getByTestId("intake-talk-apply").click();
    await expect(page.getByRole("heading", { name: "입력 내용 확인" })).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('[data-review-row="maintenance"]')).toContainText("없음");
    await expect(page.locator('[data-review-status="missing"]')).toHaveCount(0);
  } finally {
    await purgeE2eUser(userId);
  }
});
