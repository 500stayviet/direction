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

async function enterLandSaleUntilContact(page: Page) {
  const primary = page.getByTestId("intake-talk-primary");
  const next = page.getByTestId("intake-talk-next");
  const answers = [
    ["deal", "dealType", "매매", /매매$/],
    ["type", "roomType", "토지 대지 100평", /토지/],
    ["money", "money", "3억", /3억|30,?000/],
    ["address", "location", "강동구 성내동 111-1", /성내동 111-1/],
  ] as const;
  for (const [card, row, phrase, value] of answers) {
    await expect(page.getByTestId(`intake-talk-card-${card}`)).toBeVisible();
    await expect(primary).toHaveText("말하기");
    await primary.click();
    await expect(primary).toHaveText("정지");
    await emitTalkStep(page, phrase);
    await expect(page.getByTestId(`intake-talk-row-${row}`)).toContainText(value);
    await next.click();
  }
  await expect(page.getByTestId("intake-talk-card-contact")).toBeVisible();
}

test("매물 대화 입력: 거래종류로 시작해 다음·이전에서도 마이크는 말하기를 눌러야 켜진다", async ({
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

    // 첫 카드는 거래종류. 카드가 열려도 자동으로 듣지 않고, 말하기를 눌러야 시작한다
    await expect(page.getByTestId("intake-talk-card-deal")).toBeVisible();
    await expect(page.getByTestId("intake-talk-card-contact")).toHaveCount(0);
    const primary = page.getByTestId("intake-talk-primary");
    await expect(primary).toHaveText("말하기");
    await primary.click();
    await expect(primary).toHaveText("정지");

    await emitTalkStep(page, "매매");
    await expect(page.getByTestId("intake-talk-row-dealType")).toContainText("매매");

    // 다음으로 매물유형 카드를 열어도 마이크는 꺼져 있다(말하기)
    await page.getByTestId("intake-talk-next").click();
    await expect(page.getByTestId("intake-talk-card-type")).toBeVisible();
    await expect(primary).toHaveText("말하기");

    // 이전으로 돌아오면 입력된 값이 남고 다시 말하기로 수정한다
    await page.getByTestId("intake-talk-prev").click();
    await expect(page.getByTestId("intake-talk-card-deal")).toBeVisible();
    await expect(page.getByTestId("intake-talk-row-dealType")).toContainText("매매");
    await expect(primary).toHaveText("다시 말하기");
  } finally {
    await purgeE2eUser(userId);
  }
});

test("매물 대화 입력: 연락처는 추가내용 직전이고 비워도 넘어가며 매매는 매도인으로 표시한다", async ({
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
    const phoneRow = page.getByTestId("intake-talk-row-landlordPhone");
    // 매매: 임대인 대신 매도인 표시
    await expect(phoneRow).toContainText("매도인");
    await expect(phoneRow).not.toContainText("임대인");

    // 연락처 공란으로 추가내용까지 넘어가고, 이전으로 돌아올 수 있다
    await page.getByTestId("intake-talk-next").click();
    await expect(page.getByTestId("intake-talk-card-memo")).toBeVisible();
    await page.getByTestId("intake-talk-prev").click();
    await expect(page.getByTestId("intake-talk-card-contact")).toBeVisible();

    await primary.click();
    await expect(primary).toHaveText("정지");
    await emitTalkStep(page, "매도인 010-3333-4444");
    await expect(phoneRow).toContainText("010-3333-4444");
    await expect(phoneRow).toContainText("매도인");
  } finally {
    await purgeE2eUser(userId);
  }
});

test("매물 대화 입력: 연락처를 비운 채 확인까지 가고 확인의 연락처 행에서 수정한다", async ({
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
    // 매매는 매도인으로 표시되고 연락처가 비어 있어도 추가내용 → 확인으로 넘어간다
    await expect(page.getByTestId("intake-talk-row-landlordPhone")).toContainText("매도인");
    await page.getByTestId("intake-talk-next").click();
    await expect(page.getByTestId("intake-talk-card-memo")).toBeVisible();
    await page.getByTestId("intake-talk-apply").click();

    await expect(page.getByRole("heading", { name: "입력 내용 확인" })).toBeVisible({
      timeout: 20_000,
    });
    const contactRow = page.locator('[data-review-row="contact"]');
    await expect(contactRow).toHaveAttribute("data-review-status", "required");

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

test("매물 대화 입력: 정지하면 값이 남고 다시 말하기로 같은 칸을 다시 받는다", async ({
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

    // 말하기 → 거래종류: 인식되면 카드가 자동 정지되어 '다시 말하기'
    await primary.click();
    await expect(primary).toHaveText("정지");
    await emitTalkStep(page, "전세");
    await expect(dealRow).toContainText("전세");
    await expect(primary).toHaveText("다시 말하기");

    // 다시 말하기: 같은 칸을 새로 받는다
    await primary.click();
    await expect(primary).toHaveText("정지");
    await emitTalkStep(page, "월세");
    await expect(dealRow).toContainText("월세");
    await expect(dealRow).not.toContainText("전세");
  } finally {
    await purgeE2eUser(userId);
  }
});
